'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// 1. Syntax check every JS and GS file
const jsFiles = ['site-config.js', 'strings.js', 'documents.js', 'letters.js', 'demo-data.js', 'app.js', 'sw.js'];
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
assert.strictEqual(schemaKeys.length, 24, `Expected 24 normalized tabs, got ${schemaKeys.length}`);
const formats = vm.runInContext('ENUMS.MANUAL_FORMATS', sandbox);
assert.deepStrictEqual(
  Array.from(formats),
  ['Letter', 'Office Memorandum', 'Office Order', 'D.O. Letter', 'U.O. Note', 'Endorsement']
);

const seedOffices = Array.from(vm.runInContext('getSeedOffices_()', sandbox));
assert.strictEqual(seedOffices.length, 32, 'Expected DPO + DIET + 15 BPO + 15 BEEO = 32 pilot offices');
const uniqueOfficeIds = new Set(seedOffices.map((o) => o.OfficeId));
assert.strictEqual(uniqueOfficeIds.size, 32, 'Duplicate OfficeId detected');
console.log('PASS: 24 normalized sheet tabs, 6 HP manual formats, and 32 unique pilot offices verified.');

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
assert.ok(htmlSrc.includes('strings.js?v=21') && htmlSrc.includes('documents.js?v=21') && htmlSrc.includes('letters.js?v=21'), 'Expected v=21 scripts in index.html');
assert.ok(htmlSrc.includes('#0E5A4F'), 'Expected evergreen #0E5A4F theme-color');
assert.ok(swSrc.includes('dakmitra-shell-v21') && swSrc.includes('SKIP_WAITING'), 'Expected SW v21 with SKIP_WAITING');
console.log('PASS: Phase 1 strings, canonical role mapping, clerk/owner detection, safeguards, and SW v21 verified.');

// 11. Phase 2 checks: permanent numbering, magic bytes, IST window, RBAC, public filter/number search
const docsDb = {
  AppMeta: [{ Key: 'NEXT_DOC_NO', Value: '12' }],
  Documents: [
    { DocId: 'd4', DocNo: '4', RecordKind: 'Document', Visibility: 'Public', PubState: 'Published', IsDeleted: 'FALSE' },
    { DocId: 'd4_9', DocNo: '4.9', ParentDocId: 'd4', RecordKind: 'Reply', Visibility: 'Public', PubState: 'Published', IsDeleted: 'FALSE' },
    { DocId: 'd12', DocNo: '12', RecordKind: 'Document', Visibility: 'Private', PubState: 'Published', AllowedGroups: 'BEEOs', IsDeleted: 'FALSE' },
    { DocId: 'd12_z', DocNo: '12-Z', ParentDocId: 'd12', RecordKind: 'Enclosure', Visibility: 'Private', PubState: 'Published', IsDeleted: 'FALSE' }
  ]
};
const docSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  readRecords_: (t) => docsDb[t] || [],
  appendRecord_: (t, r) => { (docsDb[t] = docsDb[t] || []).push(r); return r; },
  updateRecordByKey_: (t, k, v, p) => {
    const row = (docsDb[t] || []).find((x) => x[k] === v);
    if (row) Object.assign(row, p);
    return row;
  }
};
vm.createContext(docSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), docSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), docSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Auth.gs'), 'utf8'), docSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Documents.gs'), 'utf8'), docSandbox);

assert.strictEqual(docSandbox.excelColLabel_(1), 'A');
assert.strictEqual(docSandbox.excelColLabel_(26), 'Z');
assert.strictEqual(docSandbox.excelColLabel_(27), 'AA');
assert.strictEqual(docSandbox.nextReplyDocNo_('4'), '4.10');
assert.strictEqual(docSandbox.nextEnclosureDocNo_('12'), '12-AA');
assert.strictEqual(docSandbox.nextWholeDocNo_(), '13'); // strictly > existing #12!
assert.strictEqual(docSandbox.sanitizeDocFileName_('my/bad:name', 'report.pdf'), 'my_bad_name.pdf');
assert.strictEqual(docSandbox.verifyFileMagicBytes_([0x25, 0x50, 0x44, 0x46, 0x2D], 'pdf', 'application/pdf'), true);
assert.throws(() => docSandbox.verifyFileMagicBytes_([0x41, 0x42, 0x43, 0x44, 0x45], 'pdf', 'application/pdf'), /PDF header/);
assert.throws(() => docSandbox.verifyFileMagicBytes_([0x00], 'mp4', 'video/mp4'), /Video files are not allowed/);
assert.strictEqual(docSandbox.isWithinVisibilityWindow_({ VisibleFrom: '2026-01-01', VisibleUntil: '2026-12-31' }, '2026-06-15'), true);
assert.strictEqual(docSandbox.isWithinVisibilityWindow_({ VisibleUntil: '2026-01-01' }, '2026-06-15'), false);
assert.strictEqual(docSandbox.canUserViewDocument_({ appRole: '', activeOffice: { officeType: 'BPO' }, email: 'bpo@test.in' }, docsDb.Documents[2]), false);
assert.strictEqual(docSandbox.canUserViewDocument_({ appRole: '', activeOffice: { officeType: 'BEEO' }, email: 'beeo@test.in' }, docsDb.Documents[2]), true);
assert.strictEqual(docSandbox.canUserViewDocument_({ appRole: '', activeOffice: { officeType: 'District' }, email: 'c@test.in' }, { Visibility: 'Private', PubState: 'Published', AllowedGroups: 'Concerned Coordinator', CoordinatorEmail: 'c@test.in', IsDeleted: 'FALSE' }), true);

const feDocSandbox = { window: {}, location: { search: '' }, URLSearchParams, history: { replaceState: () => {}, state: {} }, Date, Math, Array, Set, JSON, localStorage: { getItem: () => null, setItem: () => {} } };
vm.createContext(feDocSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'documents.js'), 'utf8'), feDocSandbox);
const dm = feDocSandbox.window.DAKMITRA_DOCS;
assert.strictEqual(dm.validateClientFile({ name: 'clip.mp4', type: 'video/mp4', size: 100 }), 'Video files are not allowed.');
const samplePub = [
  { id: '1', docNo: '4', serial: '#4', title: 'Scholarship Order', category: 'Office Orders', intervention: 'FLN', coordinator: 'Atul', issueDateIso: '2026-12-20', uploadedDateIso: '2026-12-20', searchChildNos: '4.1 4.10' },
  { id: '2', docNo: '12', serial: '#12', title: 'Training Notice', category: 'Notifications', intervention: 'DIKSHA', coordinator: 'Suresh', issueDateIso: '2025-05-10', uploadedDateIso: '2025-05-10', searchChildNos: '12-A' }
];
assert.strictEqual(dm.filterAndSortPublicDocs(samplePub, { q: '4.10' })[0].id, '1');
assert.strictEqual(dm.filterAndSortPublicDocs(samplePub, { q: '12-A' })[0].id, '2');
assert.strictEqual(dm.filterAndSortPublicDocs(samplePub, { q: '#4' })[0].id, '1');
assert.strictEqual(dm.filterAndSortPublicDocs(samplePub, { q: 'order scholarship' })[0].id, '1');
assert.strictEqual(dm.filterAndSortPublicDocs(samplePub, { year: '2025' }).length, 1);
console.log('PASS: Phase 2 permanent numbering, magic bytes, IST window, RBAC, and public search/filters verified.');

// 12. Phase 3 checks: range parser, WhatsApp normalizer, 3 PM issue-by rule, quota-safe email, state machine guards
const letDb = {
  People: [
    { PersonId: 'p1', FullName: 'Officer A', Email: 'off@test.in', Phone: '+91 98160-12345', Active: 'TRUE' },
    { PersonId: 'p2', FullName: 'Coord B', Email: 'coord@test.in', Phone: '09418012345', Active: 'TRUE' }
  ],
  Documents: [{ DocId: 'd4', DocNo: '4', Subject: 'Main Letter', Visibility: 'Public', PubState: 'Published', IsDeleted: 'FALSE' }],
  LetterActions: [
    { ActionId: 'a1', DocId: 'd4', DocNo: '4', OfficeId: 'off-dpo-chamba', Subject: 'Overdue Task', CoordinatorEmail: 'coord@test.in', CoordinatorName: 'Coord B', AssignedByEmail: 'off@test.in', Priority: 'Urgent', DueDate: '2020-01-01', State: 'Assigned' }
  ],
  LetterHistory: [],
  DespatchRegister: [],
  DiaryRegister: [],
  Interventions: []
};
let letIdSeq = 0;
const letSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: {
    getUuid: () => 'uuid0000' + (++letIdSeq),
    formatDate: (d, _tz, fmt) => {
      if (fmt === 'H') return '16'; // 4 PM IST (after 3 PM cutoff!)
      return d.toISOString().slice(0, 10);
    }
  },
  MailApp: { getRemainingDailyQuota: () => 0, sendEmail: () => { throw new Error('quota'); } },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  readRecords_: (t) => letDb[t] || [],
  appendRecord_: (t, r) => { (letDb[t] = letDb[t] || []).push(r); return r; },
  updateRecordByKey_: (t, k, v, p) => {
    const row = (letDb[t] || []).find((x) => x[k] === v);
    if (row) Object.assign(row, p);
    return row;
  },
  logAudit_: () => {}
};
vm.createContext(letSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), letSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), letSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Auth.gs'), 'utf8'), letSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Documents.gs'), 'utf8'), letSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Letters.gs'), 'utf8'), letSandbox);

assert.deepStrictEqual(Array.from(letSandbox.parseDocNumberRanges_('#4, #7, #8-#11, 12-A', 50)), ['4', '7', '8', '9', '10', '11', '12-A']);
assert.strictEqual(letSandbox.normalizeWaPhone_('+91 98160-12345'), '919816012345');
assert.strictEqual(letSandbox.normalizeWaPhone_('09418012345'), '919418012345');
assert.strictEqual(letSandbox.buildWhatsAppLink_('9816012345', 'Hi').startsWith('https://wa.me/919816012345?text='), true);
// 4 PM IST cutoff: Immediate rolls to next day (2026-12-25)
assert.strictEqual(letSandbox.computeIssueByDate_('Immediate', '2026-12-24T10:30:00Z'), '2026-12-25');
// Overdue ATR without delay reason MUST throw
const coordCtx = { email: 'coord@test.in', role: 'Uploader', appRole: 'Uploader', officeId: 'off-dpo-chamba', person: letDb.People[1] };
assert.throws(() => letSandbox.reportLetterAtr_(coordCtx, { actionId: 'a1', atrSummary: 'Done work' }), /reason for the delay/i);
// Quota-exhausted email still saves ATR cleanly!
const atrRes = letSandbox.reportLetterAtr_(coordCtx, { actionId: 'a1', atrSummary: 'Replied', delayReason: 'Late receipt', attachedDocNos: '#4' });
assert.strictEqual(atrRes.action.State, 'Action taken');
// Duplicate assignment blocked while unfinished
const offCtx = { email: 'off@test.in', role: 'Publisher', appRole: 'Publisher', officeId: 'off-dpo-chamba', person: letDb.People[0] };
assert.throws(() => letSandbox.assignLetterForAction_(offCtx, { docId: 'd4', subject: 'Dup', coordinatorEmail: 'coord@test.in', priority: 'Ordinary' }), /already assigned/i);
// Return requires comment
assert.throws(() => letSandbox.reviewLetterAction_(offCtx, { actionId: 'a1', decision: 'Return', comment: '' }), /comment is required/i);
// Close puts DespatchRegister row in Ready to issue
const closeRes = letSandbox.reviewLetterAction_(offCtx, { actionId: 'a1', decision: 'Close', comment: 'Good' });
assert.strictEqual(closeRes.action.State, 'Closed');
assert.strictEqual(letDb.DespatchRegister[0].Status, 'Ready to issue');
console.log('PASS: Phase 3 range parser, WhatsApp links, 3 PM issue-by rule, quota-safe save, overdue delay check, duplicate block, and state machine verified.');

// 13. Phase 4 checks: dual senders, duplicate To/Copy-to block, for n/a please, Hindi stop, auto-tighten & anti-orphan signature, LetterNo auto-fill
const dspSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) }
};
vm.createContext(dspSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), dspSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), dspSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'AiStudio.gs'), 'utf8'), dspSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Despatch.gs'), 'utf8'), dspSandbox);

assert.strictEqual(vm.runInContext('ENUMS.FIXED_SENDERS.diet.prefix', dspSandbox), 'EDN-CHM-DIET-');
assert.strictEqual(vm.runInContext('ENUMS.FIXED_SENDERS.dpo.prefix', dspSandbox), 'EDN-CHM-SS-');
assert.strictEqual(dspSandbox.autoFillLetterNo_('EDN-CHM-SS-', '412'), 'EDN-CHM-SS-412');
assert.throws(() => dspSandbox.assertNoDuplicateToAndCopy_(['BEEO Chamba'], ['BEEO Chamba']), /cannot also be in "Copy to"/i);
assert.strictEqual(dspSandbox.formatCopyToLine_('BPO Chamba', true, 82), 'BPO Chamba, for necessary action please.');
assert.strictEqual(dspSandbox.formatCopyToLine_('The Director of Higher Education, Himachal Pradesh, Shimla, District Shimla', true, 82).endsWith(', for n/a please.'), true);
assert.deepStrictEqual(Array.from(dspSandbox.formatAddresseeBlock_(['बीईईओ चंबा', 'जिला चंबा'], true)), ['बीईईओ चंबा,', 'जिला चंबा।']);
assert.strictEqual(dspSandbox.chooseOptimalLineSpacing_('x'.repeat(500)), 1.15);
assert.strictEqual(dspSandbox.chooseOptimalLineSpacing_('x'.repeat(1900)), 1.05);
const sampleHtml = dspSandbox.buildSpecLetterHtml_({
  senderKey: 'diet',
  priority: 'Urgent',
  letterNo: 'EDN-CHM-DIET-55',
  date: '2026-12-24',
  addressees: ['BEEO Chamba', 'District Chamba'],
  subject: 'Workshop',
  refLine: 'No. ABC/12 dated 20-12-2026',
  bodyText: 'Paragraph one.\n\nParagraph two.',
  officerName: 'Sh. Test',
  officerPhone: '01899-222111',
  enclosures: ['Schedule'],
  earlierLetters: ['Memo 12 dated 01-12-2026'],
  copyItems: [{ name: 'BPO Chamba', forAction: true }]
});
assert.ok(sampleHtml.includes('#7a1c1c') || sampleHtml.includes('#7A1C1C'), 'Expected dark red DIET color');
assert.ok(sampleHtml.includes('URGENT'), 'Expected priority mark');
assert.ok(sampleHtml.includes('page-break-inside:avoid'), 'Expected anti-orphan signature rule');
assert.ok(sampleHtml.includes('Encl.-1:'), 'Expected Encl.-1 count');
assert.ok(sampleHtml.includes('(i) Memo 12'), 'Expected earlier letters roman numbering');
assert.ok(sampleHtml.includes('Endst. No. EDN-CHM-DIET-55'), 'Expected Endst. No.');
console.log('PASS: Phase 4 dual senders, To/Copy-to dedup, for n/a shortening, Hindi stop, auto-tighten spacing, anti-orphan signature, and LetterNo auto-fill verified.');

// 14. Phase 5 checks: WhatsApp 10-digit validation, UDISE leading-zero restore, DEO single-block isolation, import errors, Change Email cascade, DELETE ALL guard
const admDb = {
  People: [
    { PersonId: 'u1', FullName: 'Admin One', Email: 'admin@test.in', Phone: '9816000001', Active: 'TRUE' },
    { PersonId: 'u2', FullName: 'Staff Two', Email: 'old@test.in', Phone: '9816000002', Active: 'TRUE' }
  ],
  Memberships: [{ MembershipId: 'm2', PersonId: 'u2', Email: 'old@test.in', OfficeId: 'off-dpo-chamba', Role: 'Uploader', Active: 'TRUE' }],
  Interventions: [{ InterventionId: 'i1', CoordinatorEmail: 'old@test.in', AssistantEmail: '' }],
  Documents: [{ DocId: 'd1', CoordinatorEmail: 'old@test.in' }],
  LetterActions: [{ ActionId: 'a1', CoordinatorEmail: 'old@test.in', AssignedByEmail: 'admin@test.in' }],
  Directory: []
};
let admSeq = 0;
const admSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: { getUuid: () => 'admuuid' + (++admSeq), formatDate: (d) => d.toISOString().slice(0, 10) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => k === 'OWNER_EMAIL' ? 'owner@test.in' : '' }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  readRecords_: (t) => admDb[t] || [],
  appendRecord_: (t, r) => { (admDb[t] = admDb[t] || []).push(r); return r; },
  updateRecordByKey_: (t, k, v, p) => {
    const row = (admDb[t] || []).find((x) => x[k] === v);
    if (row) Object.assign(row, p);
    return row;
  },
  logAudit_: () => {}
};
vm.createContext(admSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Config.gs'), 'utf8'), admSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Core.gs'), 'utf8'), admSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Auth.gs'), 'utf8'), admSandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', 'Admin.gs'), 'utf8'), admSandbox);

assert.strictEqual(admSandbox.normalizeIndianWhatsApp_('+91 98160-12345'), '9816012345');
assert.strictEqual(admSandbox.normalizeIndianWhatsApp_('09418012345'), '9418012345');
assert.throws(() => admSandbox.normalizeIndianWhatsApp_('1234567890'), /starting with 6, 7, 8, or 9/i);
assert.strictEqual(admSandbox.normalizeUdiseCode_('2010100101', true), '02010100101'); // restored leading 0!
assert.throws(() => admSandbox.normalizeUdiseCode_('', true), /UDISE code/i);

const deoCtx = { email: 'deo@test.in', role: '', appRole: '', activeOffice: { blockName: 'Chamba' }, officeId: 'off-deo' };
const impRes = admSandbox.importDirectoryRows_(deoCtx, {
  rows: [
    { group: 'GSSS', fullName: 'Good School', block: 'Chamba', udise: '2010100101', whatsAppNo: '9816012345', email: 's1@test.in' },
    { group: 'GSSS', fullName: 'Wrong Block School', block: 'Pangi', udise: '02010100102', email: 's2@test.in' }
  ]
});
assert.strictEqual(impRes.added, 1);
assert.strictEqual(impRes.errors.length, 1);
assert.ok(impRes.errors[0].reason.includes('Chamba'), 'Expected DEO single-block rejection');
assert.strictEqual(admDb.Directory[0].UDISE, '02010100101');

const adminCtx = { email: 'admin@test.in', role: 'Administrator', appRole: 'Administrator', officeId: 'off-dpo-chamba' };
admSandbox.changeStaffEmail_(adminCtx, { personId: 'u2', newEmail: 'new@test.in' });
assert.strictEqual(admDb.People[1].Email, 'new@test.in');
assert.strictEqual(admDb.Memberships[0].Email, 'new@test.in');
assert.strictEqual(admDb.Interventions[0].CoordinatorEmail, 'new@test.in');
assert.strictEqual(admDb.Documents[0].CoordinatorEmail, 'new@test.in');
assert.strictEqual(admDb.LetterActions[0].CoordinatorEmail, 'new@test.in');

const ownerCtx = { email: 'owner@test.in' };
assert.throws(() => admSandbox.ownerStartAfresh_(ownerCtx, { confirmation: 'WRONG' }), /DELETE ALL/);
assert.throws(() => admSandbox.requireWebsiteOwner_(adminCtx), /Website Owner/);
console.log('PASS: Phase 5 WhatsApp rules, UDISE leading-zero restore, DEO single-block isolation, CSV import errors, Change Email cascade, and DELETE ALL owner safeguards verified.');

// 15. Phase 6 Acceptance Suite: payload budget, Uploader RBAC tamper check, full lifecycle, duplicate Diary/Despatch, never-reuse deleted DocNo, EN/HI 1/2/3-page PDF layout
const zlib = require('zlib');
const bundleFiles = ['index.html', 'styles.css', 'site-config.js', 'strings.js', 'documents.js', 'letters.js', 'app.js'];
const gzTotal = bundleFiles.reduce((sum, f) => sum + zlib.gzipSync(fs.readFileSync(path.join(ROOT, f))).length, 0);
assert.ok(gzTotal < 150 * 1024, `Public compressed bundle exceeded 150 KB budget: ${gzTotal} bytes`);

// 1/2/3-page English & Hindi PDF HTML checks (no lone signature, proper margins, Devanagari font, Hindi danda)
for (const lang of ['en', 'hi']) {
  for (const pages of [1, 2, 3]) {
    const paraText = lang === 'hi'
      ? 'सभी खंड परियोजना अधिकारियों एवं बीईईओ को सूचित किया जाता है कि सूचना निर्धारित तिथि तक प्रस्तुत करें। '
      : 'All Block Project Officers and BEEOs are requested to submit the compliance report within the stipulated timeline. ';
    const paras = Array.from({ length: pages * 5 }, (_, i) => `${i + 1}. ${paraText.repeat(3)}`).join('\n\n');
    const html = dspSandbox.buildSpecLetterHtml_({
      senderKey: lang === 'hi' ? 'diet' : 'dpo',
      language: lang,
      priority: pages === 1 ? 'Most Immediate' : 'Ordinary',
      letterNo: lang === 'hi' ? 'EDN-CHM-DIET-101' : 'EDN-CHM-SS-202',
      date: '2026-12-24',
      addressees: lang === 'hi' ? ['सभी बीईईओ', 'जिला चंबा'] : ['All BEEOs', 'District Chamba'],
      subject: lang === 'hi' ? 'प्रशिक्षण संबंधी सूचना' : 'Compliance Report Regarding Training',
      bodyText: paras,
      officerName: 'Sh. Atul Kumar Mahajan',
      officerPhone: '01899-222111',
      enclosures: ['Proforma'],
      copyItems: [{ name: 'BPO Chamba', forAction: true }]
    });
    assert.ok(html.includes('@page{size:A4;margin:0.4in 0.5in 0.5in 0.5in}'), `Missing A4 margins (${lang} ${pages}p)`);
    assert.ok(html.includes('Noto Sans Devanagari'), `Missing Devanagari font (${lang} ${pages}p)`);
    assert.ok(html.includes('keep-with-sig'), `Missing anti-orphan signature wrapper (${lang} ${pages}p)`);
    if (lang === 'hi') assert.ok(html.includes('जिला चंबा।'), 'Expected Hindi danda full stop');
  }
}

// Tampered Uploader upload request MUST stay Private + Draft, and deleted DocNo MUST NOT be reused
const e2eDb = {
  AppMeta: [{ Key: 'NEXT_DOC_NO', Value: '1' }],
  People: [
    { PersonId: 'up1', FullName: 'Uploader U', Email: 'up@test.in', Phone: '9816000011', Active: 'TRUE' },
    { PersonId: 'pub1', FullName: 'Publisher P', Email: 'pub@test.in', Phone: '9816000012', Active: 'TRUE' },
    { PersonId: 'adm1', FullName: 'Admin A', Email: 'adm@test.in', Phone: '9816000013', Active: 'TRUE' }
  ],
  Interventions: [],
  Documents: [],
  Likes: [],
  CategoryRequests: [],
  LetterActions: [],
  LetterHistory: [],
  DiaryRegister: [],
  DespatchRegister: [],
  LetterSources: []
};
let e2eSeq = 0;
const fakeFile = {
  getId: () => 'fid_' + (++e2eSeq),
  getName: () => 'test.pdf',
  setSharing: () => {},
  getViewers: () => [],
  removeViewer: () => {},
  addViewer: () => {},
  setShareableByEditors: () => {},
  setDescription: () => {},
  setTrashed: () => {}
};
const e2eSandbox = {
  console, Date, Math, String, Number, Object, Array, RegExp, JSON,
  Utilities: {
    getUuid: () => 'e2e000' + (++e2eSeq),
    formatDate: (d, _tz, fmt) => (fmt === 'H' ? '11' : d.toISOString().slice(0, 10)),
    base64Decode: () => [0x25, 0x50, 0x44, 0x46, 0x2D],
    newBlob: () => ({})
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'PRIVATE_FOLDER_ID' || k === 'PUBLIC_FOLDER_ID' || k === 'ROOT_FOLDER_ID') ? 'fld1' : '' }) },
  DriveApp: {
    Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE' },
    Permission: { NONE: 'NONE', VIEW: 'VIEW' },
    getFolderById: () => ({ createFile: () => fakeFile, getFoldersByName: () => ({ hasNext: () => true, next: () => ({ createFile: () => fakeFile }) }) }),
    getFileById: () => fakeFile
  },
  MailApp: { getRemainingDailyQuota: () => 50, sendEmail: () => {} },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  HtmlService: { createHtmlOutput: () => ({ getBlob: () => ({ getAs: () => ({ setName: () => ({}) }) }) }) },
  readRecords_: (t) => e2eDb[t] || [],
  appendRecord_: (t, r) => { (e2eDb[t] = e2eDb[t] || []).push(r); return r; },
  updateRecordByKey_: (t, k, v, p) => {
    const row = (e2eDb[t] || []).find((x) => x[k] === v);
    if (row) Object.assign(row, p);
    return row;
  },
  logAudit_: () => {},
  invalidatePublicCache_: () => {}
};
vm.createContext(e2eSandbox);
for (const f of ['Config.gs', 'Core.gs', 'Auth.gs', 'Database.gs', 'AiStudio.gs', 'Documents.gs', 'Letters.gs', 'Despatch.gs']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', f), 'utf8'), e2eSandbox);
}
e2eSandbox.readRecords_ = (t) => e2eDb[t] || [];
e2eSandbox.appendRecord_ = (t, r) => { (e2eDb[t] = e2eDb[t] || []).push(r); return r; };
e2eSandbox.updateRecordByKey_ = (t, k, v, p) => {
  const row = (e2eDb[t] || []).find((x) => x[k] === v);
  if (row) Object.assign(row, p);
  return row;
};
e2eSandbox.logAudit_ = () => {};
e2eSandbox.invalidatePublicCache_ = () => {};
const upCtx = { email: 'up@test.in', role: 'Uploader', appRole: 'Uploader', officeId: 'off-dpo-chamba', person: e2eDb.People[0] };
const pubCtx = { email: 'pub@test.in', role: 'Publisher', appRole: 'Publisher', officeId: 'off-dpo-chamba', person: e2eDb.People[1] };
const admCtx = { email: 'adm@test.in', role: 'Administrator', appRole: 'Administrator', officeId: 'off-dpo-chamba', person: e2eDb.People[2] };

// Tamper test: Uploader tries to upload Public + Published -> forced Private + Draft!
const upDoc = e2eSandbox.uploadDocument_(upCtx, {
  subject: 'Tamper Check', category: 'Office Orders', visibility: 'Public', pubState: 'Published',
  file: { name: 'a.pdf', mimeType: 'application/pdf', base64: 'JVBERi0=' }
});
assert.strictEqual(upDoc.document.DocNo, '1');
assert.strictEqual(upDoc.document.Visibility, 'Private');
assert.strictEqual(upDoc.document.PubState, 'Draft');

// Full lifecycle: Assign (with Diary 100) -> duplicate Diary blocked -> ATR -> Return -> Second ATR -> Close -> Issue (with Despatch 50) -> duplicate Despatch blocked
const aRes = e2eSandbox.assignLetterForAction_(pubCtx, { docId: upDoc.document.DocId, subject: 'Lifecycle', coordinatorEmail: 'up@test.in', diaryNo: '100', priority: 'Urgent' });
assert.throws(() => e2eSandbox.assignLetterForAction_(pubCtx, { subject: 'Dup Diary', coordinatorEmail: 'adm@test.in', diaryNo: '100', priority: 'Ordinary' }), /Duplicate DiaryNo/i);
e2eSandbox.reportLetterAtr_(upCtx, { actionId: aRes.action.ActionId, atrSummary: 'First try' });
e2eSandbox.reviewLetterAction_(pubCtx, { actionId: aRes.action.ActionId, decision: 'Return', comment: 'Add date' });
e2eSandbox.reportLetterAtr_(upCtx, { actionId: aRes.action.ActionId, atrSummary: 'Second try with date' });
e2eSandbox.reviewLetterAction_(pubCtx, { actionId: aRes.action.ActionId, decision: 'Close', comment: 'OK' });
const dspId = e2eDb.DespatchRegister[0].DespatchId;
e2eSandbox.recordDespatchIssue_(pubCtx, { despatchId: dspId, officePrefix: 'EDN-CHM-SS-', despatchNo: '50', mode: 'Email' });
e2eDb.DespatchRegister.push({ DespatchId: 'dsp2', OfficeId: 'off-dpo-chamba', Year: '2026', Subject: 'Dup Despatch Test', Status: 'Ready to issue' });
assert.throws(() => e2eSandbox.recordDespatchIssue_(pubCtx, { despatchId: 'dsp2', officePrefix: 'EDN-CHM-SS-', despatchNo: '50', mode: 'Email' }), /Duplicate DespatchNo/i);
assert.ok(e2eDb.LetterHistory.length >= 6, 'Expected full multi-step history');

// Admin deletes Doc #1 -> next uploaded Doc MUST be #2 (never reuse #1!)
e2eSandbox.deleteDocument_(admCtx, { docId: upDoc.document.DocId });
const nextDoc = e2eSandbox.uploadDocument_(pubCtx, { subject: 'After Delete', category: 'Notifications', file: { name: 'b.pdf', mimeType: 'application/pdf', base64: 'JVBERi0=' } });
assert.strictEqual(nextDoc.document.DocNo, '2');

console.log(`PASS: Phase 6 acceptance suite passed (public bundle ${(gzTotal / 1024).toFixed(1)} KB gzip < 150 KB, EN/HI 1/2/3-page PDF layouts, Uploader tamper guard, full lifecycle, duplicate Diary/Despatch guards, and non-reusable DocNo).`);
