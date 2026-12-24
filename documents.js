'use strict';
/* =========================================================================
   DakMitra — Documents Helpers (Phase 2)
   - Zero-dependency multi-page Scan-to-A4-PDF builder (runs on device)
   - File validation (21 allowed extensions, no video, 10 MB max)
   - Upload wizard draft recovery (localStorage, never stores file bytes)
   - Public multi-word / number / child-number search, counts, & URL sync
   ========================================================================= */

window.DAKMITRA_DOCS = (function () {
  const ALLOWED_EXTS = [
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
    'txt', 'csv', 'rtf', 'odt', 'ods', 'odp',
    'jpg', 'jpeg', 'png', 'gif', 'webp',
    'zip', 'mp3', 'wav'
  ];
  const MAX_BYTES = 10 * 1024 * 1024;
  const WIZARD_DRAFT_KEY = 'dakmitra-doc-wizard-v1';
  const LIKE_KEY_STORE = 'dakmitra-like-key-v1';
  const LIKED_IDS_STORE = 'dakmitra-liked-ids-v1';
  const GROUPS = ['Staff', 'DEOs', 'BPOs', 'BEEOs', 'GSSS', 'GHS', 'GMS', 'GPS', 'Concerned Coordinator'];

  function extOf(name) {
    const s = String(name || '').toLowerCase();
    const i = s.lastIndexOf('.');
    return i >= 0 ? s.slice(i + 1) : '';
  }

  function validateClientFile(file) {
    if (!file) return 'Please choose a file.';
    if (/^video\//i.test(file.type || '')) return 'Video files are not allowed.';
    const ext = extOf(file.name);
    if (!ALLOWED_EXTS.includes(ext)) return `File type ".${ext || '?'}" is not supported.`;
    if (file.size > MAX_BYTES) return 'File exceeds the 10 MB limit.';
    if (file.size === 0) return 'Selected file is empty.';
    return '';
  }

  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1024 * 1024) return (v / (1024 * 1024)).toFixed(1) + ' MB';
    if (v >= 1024) return Math.round(v / 1024) + ' KB';
    return v + ' B';
  }

  /* ---- Zero-dependency JPEG -> A4 PDF Builder (%PDF-1.4) ---- */
  function loadImgFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Could not read image: ${file.name}`)); };
      img.src = url;
    });
  }

  async function renderImageToJpegBytes(file, maxDim, quality) {
    const img = await loadImgFromFile(file);
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const bin = atob(dataUrl.split(',')[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, width: w, height: h };
  }

  function buildPdfBlob(pages) {
    // A4 points: 595.28 x 841.89
    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const MARGIN = 24;
    const enc = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let bytePos = 0;
    const pushStr = (s) => { const u = enc.encode(s); chunks.push(u); bytePos += u.length; };
    const pushBytes = (u) => { chunks.push(u); bytePos += u.length; };

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    // Object numbering:
    // 1 = Catalog, 2 = Pages
    // Per page i (0..n-1): img = 3 + i*3, content = 4 + i*3, page = 5 + i*3
    const pageObjIds = pages.map((_, i) => 5 + i * 3);

    const writeObj = (id, bodyFn) => {
      offsets[id] = bytePos;
      pushStr(`${id} 0 obj\n`);
      bodyFn();
      pushStr('\nendobj\n');
    };

    writeObj(1, () => pushStr('<< /Type /Catalog /Pages 2 0 R >>'));
    writeObj(2, () => pushStr(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`));

    pages.forEach((p, i) => {
      const imgId = 3 + i * 3;
      const contentId = 4 + i * 3;
      const pageId = 5 + i * 3;
      const maxW = PAGE_W - MARGIN * 2;
      const maxH = PAGE_H - MARGIN * 2;
      const ratio = Math.min(maxW / p.width, maxH / p.height);
      const drawW = (p.width * ratio).toFixed(2);
      const drawH = (p.height * ratio).toFixed(2);
      const drawX = ((PAGE_W - p.width * ratio) / 2).toFixed(2);
      const drawY = ((PAGE_H - p.height * ratio) / 2).toFixed(2);

      writeObj(imgId, () => {
        pushStr(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
        pushBytes(p.bytes);
        pushStr('\nendstream');
      });

      const streamStr = `q ${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm /Im0 Do Q`;
      writeObj(contentId, () => {
        pushStr(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`);
      });

      writeObj(pageId, () => {
        pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`);
      });
    });

    const totalObjs = 2 + pages.length * 3;
    const xrefPos = bytePos;
    pushStr(`xref\n0 ${totalObjs + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(String(offsets[id] || 0).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function combineImagesToPdf(files, outputName) {
    const attempts = [
      { maxDim: 1650, quality: 0.78 },
      { maxDim: 1280, quality: 0.65 },
      { maxDim: 1000, quality: 0.52 }
    ];
    for (const att of attempts) {
      const pages = [];
      for (const f of files) {
        pages.push(await renderImageToJpegBytes(f, att.maxDim, att.quality));
      }
      const blob = buildPdfBlob(pages);
      if (blob.size <= MAX_BYTES) {
        return new File([blob], outputName || `scan_${Date.now()}.pdf`, { type: 'application/pdf' });
      }
    }
    throw new Error('Combined PDF is still over 10 MB. Remove a few pages and try again.');
  }

  /* ---- Upload Wizard Draft Persistence (never saves attached files) ---- */
  function saveWizardDraft(data) {
    try { localStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data })); } catch (e) {}
  }
  function loadWizardDraft() {
    try {
      const raw = JSON.parse(localStorage.getItem(WIZARD_DRAFT_KEY) || 'null');
      return raw && raw.data ? raw : null;
    } catch (e) { return null; }
  }
  function clearWizardDraft() {
    try { localStorage.removeItem(WIZARD_DRAFT_KEY); } catch (e) {}
  }

  /* ---- Device Like Key ---- */
  function getLikeKey(userEmail) {
    if (userEmail) return String(userEmail).toLowerCase();
    try {
      let k = localStorage.getItem(LIKE_KEY_STORE);
      if (!k) {
        k = 'anon-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem(LIKE_KEY_STORE, k);
      }
      return k;
    } catch (e) { return 'anon-' + Date.now(); }
  }
  function getLikedSet() {
    try { return new Set(JSON.parse(localStorage.getItem(LIKED_IDS_STORE) || '[]')); } catch (e) { return new Set(); }
  }
  function setLikedLocal(docId, liked) {
    const s = getLikedSet();
    if (liked) s.add(String(docId)); else s.delete(String(docId));
    try { localStorage.setItem(LIKED_IDS_STORE, JSON.stringify(Array.from(s))); } catch (e) {}
  }

  /* ---- Public Side Search, Number Lookup, Upload-Date Range & Counts ---- */
  function isNewDoc(issueDateIso, uploadedDateIso) {
    const ref = String(issueDateIso || uploadedDateIso || '').slice(0, 10);
    if (!ref) return false;
    const d = new Date(ref + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return false;
    const diffDays = (Date.now() - d.getTime()) / 86400000;
    return diffDays >= -1 && diffDays <= 14;
  }

  function mondayOfCurrentWeek() {
    const d = new Date();
    const day = (d.getDay() + 6) % 7; // Mon=0..Sun=6
    d.setDate(d.getDate() - day);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function matchesUploadedFilter(doc, f) {
    const preset = f.uploadedPreset || '';
    if (!preset) return true;
    const d = String(doc.uploadedDateIso || doc.issueDateIso || '').slice(0, 10);
    if (!d) return false;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (preset === 'today') return d === today;
    if (preset === 'week') return d >= mondayOfCurrentWeek() && d <= today;
    if (preset === 'month') return d.slice(0, 7) === today.slice(0, 7);
    if (preset === 'year') return d.slice(0, 4) === today.slice(0, 4);
    if (preset === 'custom') {
      if (f.uploadedFrom && d < f.uploadedFrom) return false;
      if (f.uploadedTo && d > f.uploadedTo) return false;
      return true;
    }
    return true;
  }

  function normalizeNumberQuery(raw) {
    const s = String(raw || '').trim();
    const m = s.match(/^(?:#|no\.?\s*)(\d+(?:\.\d+)?(?:-[a-zA-Z]+)?)$/i) || s.match(/^(\d+(?:\.\d+)?(?:-[a-zA-Z]+)?)$/);
    return m ? m[1].toUpperCase() : '';
  }

  function filterAndSortPublicDocs(all, f) {
    const rawQ = String(f.q || '').trim();
    const numQ = normalizeNumberQuery(rawQ);
    const words = rawQ.toLowerCase().split(/\s+/).filter(Boolean);

    const out = (all || []).filter((d) => {
      if (f.office && d.office !== f.office) return false;
      if (f.category && (d.category || d.format) !== f.category) return false;
      if (f.intervention && d.intervention !== f.intervention) return false;
      if (f.coordinator && d.coordinator !== f.coordinator) return false;
      if (f.year && String(d.issueDateIso || '').slice(0, 4) !== f.year) return false;
      if (!matchesUploadedFilter(d, f)) return false;

      if (numQ) {
        const own = String(d.docNo || '').toUpperCase();
        const serial = String(d.serial || '').replace(/^#/, '').toUpperCase();
        const childNos = String(d.searchChildNos || '').toUpperCase().split(/\s+/).filter(Boolean);
        if (own === numQ || serial === numQ || childNos.includes(numQ)) return true;
        // Also allow matching base parent doc number if user typed 4.1 -> parent 4
        const baseNum = numQ.split(/[-.]/)[0];
        if (own === baseNum && (numQ.includes('.') || numQ.includes('-'))) return true;
      }

      if (words.length) {
        const hay = [
          d.docNo, d.serial, d.title, d.office, d.category, d.format,
          d.intervention, d.coordinator, d.refNo, d.summary, d.issueDate, d.searchChildNos
        ].join(' ').toLowerCase();
        if (!words.every((w) => hay.includes(w.replace(/^#/, '')))) return false;
      }
      return true;
    });

    const sort = f.sort || 'newest';
    out.sort((a, b) => {
      if (sort === 'oldest') return String(a.issueDateIso || a.uploadedDateIso || '').localeCompare(String(b.issueDateIso || b.uploadedDateIso || ''));
      if (sort === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
      return String(b.issueDateIso || b.uploadedDateIso || '').localeCompare(String(a.issueDateIso || a.uploadedDateIso || ''));
    });
    return out;
  }

  function countOptions(all, keyFn) {
    const map = {};
    (all || []).forEach((d) => {
      const k = String(keyFn(d) || '').trim();
      if (k) map[k] = (map[k] || 0) + 1;
    });
    return Object.keys(map).sort().map((value) => ({ value, count: map[value] }));
  }

  function readFiltersFromUrl() {
    const p = new URLSearchParams(location.search);
    return {
      q: p.get('q') || '',
      office: p.get('office') || '',
      category: p.get('cat') || '',
      intervention: p.get('int') || '',
      coordinator: p.get('coord') || '',
      year: p.get('yr') || '',
      uploadedPreset: p.get('up') || '',
      uploadedFrom: p.get('uf') || '',
      uploadedTo: p.get('ut') || '',
      sort: p.get('sort') || 'newest'
    };
  }

  function writeFiltersToUrl(f) {
    const p = new URLSearchParams(location.search);
    const pairs = [
      ['q', f.q], ['office', f.office], ['cat', f.category], ['int', f.intervention],
      ['coord', f.coordinator], ['yr', f.year], ['up', f.uploadedPreset],
      ['uf', f.uploadedPreset === 'custom' ? f.uploadedFrom : ''],
      ['ut', f.uploadedPreset === 'custom' ? f.uploadedTo : ''],
      ['sort', f.sort && f.sort !== 'newest' ? f.sort : '']
    ];
    pairs.forEach(([k, v]) => { if (v) p.set(k, v); else p.delete(k); });
    const qs = p.toString();
    const next = location.pathname + (qs ? '?' + qs : '') + location.hash;
    try { history.replaceState(history.state, '', next); } catch (e) {}
  }

  return {
    ALLOWED_EXTS,
    MAX_BYTES,
    GROUPS,
    extOf,
    validateClientFile,
    fmtBytes,
    combineImagesToPdf,
    saveWizardDraft,
    loadWizardDraft,
    clearWizardDraft,
    getLikeKey,
    getLikedSet,
    setLikedLocal,
    isNewDoc,
    filterAndSortPublicDocs,
    countOptions,
    readFiltersFromUrl,
    writeFiltersToUrl
  };
})();
