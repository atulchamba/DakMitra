'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// 1. Syntax check every JS and GS file
const jsFiles = ['site-config.js', 'strings.js', 'demo-data.js', 'app.js', 'sw.js'];
const gsFiles = fs.readdirSync(path.join(ROOT, 'apps-script'))
  .filter((f) => f.endsWith('.gs'))
  .map((f) => path.join('apps-script', f));

for (const rel of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'inherit' });
}
for (const rel of gsFiles) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new vm.Script(code, { filename: rel });
}
console.log(`PASS: Syntax valid for ${jsFiles.length} JS + ${gsFiles.length} GS files.`);

// 2. Validate manifest.webmanifest & appsscript.json
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
assert.strictEqual(manifest.name.includes('DakMitra'), true);
manifest.icons.forEach((icon) => {
  assert.strictEqual(fs.existsSync(path.join(ROOT, icon.src)), true, `Missing icon: ${icon.src}`);
});
const appsManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps-script', 'appsscript.json'), 'utf8'));
assert.strictEqual(appsManifest.timeZone, 'Asia/Kolkata');
assert.strictEqual(appsManifest.runtimeVersion, 'V8');
console.log('PASS: Manifests and all icon assets exist.');

// 3. Validate Apps Script Config & Schema + Seed Offices
const sandbox = {
  console,
  Date,
  Math,
  String,
  Number,
  Object,
  Array,
  RegExp,
  JSON,
  Utilities: {
    formatDate: (d) => d.toISOString().slice(0, 10)
  }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), sandbox);

const schemaKeys = Object.keys(vm.runInContext('SCHEMA', sandbox));
assert.strictEqual(schemaKeys.length, 13, `Expected 13 normalized tabs, got ${schemaKeys.length}`);
const formats = vm.runInContext('ENUMS.MANUAL_FORMATS', sandbox);
assert.deepStrictEqual(
  Array.from(formats),
  ['Letter', 'Office Memorandum', 'Office Order', 'D.O. Letter', 'U.O. Note', 'Endorsement']
);

const seedOffices = Array.from(vm.runInContext('getSeedOffices_()', sandbox));
assert.strictEqual(seedOffices.length, 32, 'Expected DPO + DIET + 15 BPO + 15 BEEO = 32 pilot offices');
const uniqueOfficeIds = new Set(seedOffices.map((o) => o.OfficeId));
assert.strictEqual(uniqueOfficeIds.size, 32, 'Duplicate OfficeId detected');
console.log('PASS: 13 normalized sheet tabs, 6 HP manual formats, and 32 unique pilot offices verified.');

// 4. Validate Core security & helper utilities
assert.strictEqual(sandbox.escapeHtml_('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
assert.strictEqual(sandbox.safeHttpsUrl_('javascript:alert(1)'), '');
assert.strictEqual(sandbox.safeHttpsUrl_('https://user:pass@evil.test'), '');
assert.strictEqual(sandbox.safeDriveUrl_('https://drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
assert.strictEqual(sandbox.safeDriveUrl_('https://evil.example/file'), '');
assert.strictEqual(sandbox.safeHexColor_('#132a2e'), '#132a2e');
assert.strictEqual(sandbox.safeHexColor_('red;background:url(x)', '#132a2e'), '#132a2e');
assert.strictEqual(sandbox.constantTimeEquals_('abc123', 'abc123'), true);
assert.strictEqual(sandbox.constantTimeEquals_('abc123', 'abc124'), false);
assert.strictEqual(sandbox.isOverdue_('2020-01-01', 'Sent', ['Accepted']), true);
assert.strictEqual(sandbox.isOverdue_('2020-01-01', 'Accepted', ['Accepted']), false);
assert.strictEqual(sandbox.normalizeRegNo_('  d-2026-  01 '), 'D-2026- 01');
console.log('PASS: Core escaping, URL guards, color sanitization, timing-safe compare, and overdue checks verified.');

// 5. Verify Devanagari/Hindi UTF-8 chunk safety (25,000 chars * max 3 bytes = 75 KB < 100 KB limit)
const chunkChars = vm.runInContext('APP_CONFIG.CACHE.CHUNK_CHARS', sandbox);
assert.ok(Buffer.byteLength('नि'.repeat(chunkChars / 2), 'utf8') < 100 * 1024, 'Chunk exceeds CacheService 100 KB limit');
console.log(`PASS: CacheService chunk size (${chunkChars} chars) is safely under 100 KB even for Devanagari UTF-8.`);

// 6. Verify Demo Data integrity
const demoSandbox = { window: {} };
vm.createContext(demoSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'demo-data.js'), 'utf8'), demoSandbox);
const demo = demoSandbox.window.DAKMITRA_DEMO;
assert.strictEqual(demo.offices.length, 32);
assert.ok(demo.inward.some((r) => r.ExtractedText.includes('निपुण')), 'Expected Hindi OCR demo record');
assert.ok(demo.outward.some((o) => (o.recipients || []).some((r) => r.Status === 'Returned')));
assert.ok(demo.people.some((p) => p.OfficeIds.length >= 2), 'Expected multi-office demo person');

const expectedBlocks = [
  'Banikhet', 'Bharmour', 'Chamba', 'Chowari', 'Garola',
  'Gehra', 'Hardaspura', 'Kalhel', 'Kiani', 'Mehla',
  'Pangi', 'Salooni', 'Sihunta', 'Sundla', 'Tissa'
];
const configBlockNames = new Set(seedOffices.map((o) => o.BlockName));
const demoBlockNames = new Set(demo.offices.map((o) => o.BlockName));
for (const blk of expectedBlocks) {
  assert.strictEqual(configBlockNames.has(blk), true, `Missing block in Config.gs: ${blk}`);
  assert.strictEqual(demoBlockNames.has(blk), true, `Missing block in demo-data.js: ${blk}`);
}
assert.strictEqual(seedOffices.some((o) => /rename/i.test(o.OfficeName + o.BlockName)), false, 'Unexpected Rename placeholder in Config.gs');
assert.strictEqual(demo.offices.some((o) => /rename/i.test(o.OfficeName + o.BlockName)), false, 'Unexpected Rename placeholder in demo-data.js');

const demoOfficeById = new Map(demo.offices.map((o) => [o.OfficeId, o]));
for (const out of demo.outward) {
  for (const rcp of out.recipients || []) {
    const target = demoOfficeById.get(rcp.RecipientOfficeId);
    assert.ok(target, `Unknown RecipientOfficeId: ${rcp.RecipientOfficeId}`);
    assert.strictEqual(target.ShortName, rcp.RecipientName, `Recipient name mismatch for ${rcp.RecipientOfficeId}: ${rcp.RecipientName} vs ${target.ShortName}`);
  }
}
console.log('PASS: All 15 Chamba educational blocks and demo recipient office IDs verified.');
console.log('PASS: Demo dataset integrity verified (32 offices, Hindi/English OCR text, multi-office user, returned status).');

// 7. Frontend <-> Backend API contract check
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const apiSrc = fs.readFileSync(path.join(ROOT, 'apps-script', 'Api.gs'), 'utf8');
const calledActions = Array.from(new Set(
  Array.from(appSrc.matchAll(/apiCall\(\s*['"]([a-zA-Z0-9_.]+)['"]/g)).map((m) => m[1])
));
const definedRoutes = new Set([
  ...Array.from(apiSrc.matchAll(/action\s*===\s*['"]([a-zA-Z0-9_.]+)['"]/g)).map((m) => m[1]),
  ...Array.from(apiSrc.matchAll(/['"]([a-zA-Z0-9_.]+)['"]\s*:\s*function/g)).map((m) => m[1])
]);
assert.strictEqual(calledActions.length >= 12, true, `Expected >=12 wired API actions, found ${calledActions.length}`);
for (const action of calledActions) {
  assert.strictEqual(definedRoutes.has(action), true, `Frontend calls unknown backend action: ${action}`);
}
console.log(`PASS: API contract verified (${calledActions.length} frontend actions match Api.gs routes): ${calledActions.join(', ')}`);

// 8. Verify Outward picker renders all offices (no slice cutoff) & CSV formula guard exists
assert.strictEqual(appSrc.includes('otherOffices.slice('), false, 'Outward picker must not truncate offices list');
assert.strictEqual(appSrc.includes('data-pick-group="BPO"'), true, 'Expected 1-tap All BPOs selector');
assert.strictEqual(appSrc.includes('data-pick-group="BEEO"'), true, 'Expected 1-tap All BEEOs selector');
assert.strictEqual(appSrc.includes("/^[=+\\-@\\t\\r]/"), true, 'Expected CSV formula-injection guard');
console.log('PASS: Outward picker shows all 31 recipient offices with 1-tap group selectors and formula-safe CSV export.');

// 9. Verify all internal *_ helper calls in apps-script/*.gs exist
const gsDefined = new Set();
const gsSources = gsFiles.map((rel) => ({ rel, src: fs.readFileSync(path.join(ROOT, rel), 'utf8') }));
for (const { src } of gsSources) {
  for (const m of src.matchAll(/^function\s+([A-Za-z0-9_]+)\s*\(/gm)) gsDefined.add(m[1]);
}
for (const { rel, src } of gsSources) {
  for (const m of src.matchAll(/\b([A-Za-z0-9]+_)\s*\(/g)) {
    assert.strictEqual(gsDefined.has(m[1]), true, `Undefined helper ${m[1]}() called in ${rel}`);
  }
}
console.log(`PASS: All internal Apps Script helper calls resolve (${gsDefined.size} functions defined).`);

// 10. Phase 1 checks: strings.js, canonical role mapping, clerk/owner detection, safeguards, SW v17
const strSandbox = { window: {} };
vm.createContext(strSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'strings.js'), 'utf8'), strSandbox);
assert.ok(strSandbox.window.DAKMITRA_STRINGS.NAV.SAVED, 'Expected strings.js NAV.SAVED');
assert.strictEqual(strSandbox.window.DAKMITRA_STRINGS.LABELS.WHATSAPP_NO, 'WhatsApp number');

const mockState = {
  interventions: [
    { Active: 'TRUE', Name: 'Diary', CoordinatorEmail: 'diary@test.in', AssistantEmail: '' },
    { Active: 'TRUE', Name: 'Dispatch', CoordinatorEmail: '', AssistantEmail: 'desp@test.in' }
  ],
  memberships: [
    { Active: 'TRUE', OfficeId: 'off-dpo-chamba', Role: 'Admin', Email: 'admin1@test.in' }
  ],
  props: { OWNER_EMAIL: 'owner@test.in' }
};
const authSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => mockState.props[k] || '' }) },
  readRecords_: (name) => (name === 'Interventions' ? mockState.interventions : name === 'Memberships' ? mockState.memberships : [])
};
vm.createContext(authSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), authSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), authSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Auth.gs'), 'utf8'), authSandbox);

assert.strictEqual(authSandbox.normalizeAppRole_('Admin'), 'Administrator');
assert.strictEqual(authSandbox.normalizeAppRole_('Officer'), 'Publisher');
assert.strictEqual(authSandbox.normalizeAppRole_('Clerk'), 'Uploader');
assert.strictEqual(authSandbox.normalizeAppRole_('Coordinator'), 'Uploader');
assert.strictEqual(authSandbox.isDiaryClerkFor_({ Email: 'diary@test.in', Designation: 'Clerk' }, {}), true);
assert.strictEqual(authSandbox.isDespatchClerkFor_({ Email: 'desp@test.in', Designation: 'Clerk' }, {}), true);
assert.strictEqual(authSandbox.isDespatchClerkFor_({ Email: 'other@test.in', Designation: 'Despatch Assistant' }, {}), true);
assert.strictEqual(authSandbox.isWebsiteOwner_('owner@test.in'), true);
assert.strictEqual(authSandbox.isWebsiteOwner_('other@test.in'), false);
assert.throws(() => authSandbox.assertNotSelfRemoval_({ email: 'a@test.in' }, 'A@TEST.IN'), /cannot remove your own/);
assert.throws(() => authSandbox.assertNotLastAdmin_('admin1@test.in', 'off-dpo-chamba'), /At least one active Administrator/);
mockState.memberships.push({ Active: 'TRUE', OfficeId: 'off-dpo-chamba', Role: 'Administrator', Email: 'admin2@test.in' });
assert.doesNotThrow(() => authSandbox.assertNotLastAdmin_('admin1@test.in', 'off-dpo-chamba'));

const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
assert.ok(htmlSrc.includes('strings.js?v=17'), 'Expected strings.js?v=17 in index.html');
assert.ok(htmlSrc.includes('#0E5A4F'), 'Expected evergreen #0E5A4F theme-color');
assert.ok(swSrc.includes('dakmitra-shell-v17') && swSrc.includes('SKIP_WAITING'), 'Expected SW v17 with SKIP_WAITING');
console.log('PASS: Phase 1 strings, canonical role mapping, clerk/owner detection, safeguards, and SW v17 verified.');
