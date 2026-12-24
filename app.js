'use strict';
/* =========================================================================
   DakMitra — Unified Frontend Application (Demo Mode + Live Apps Script)
   When site-config.js API_URL is blank, all actions persist in localStorage.
   When API_URL is set, every form calls the live Google Sheets Apps Script API.
   ========================================================================= */

(function () {
  const CFG = window.DAKMITRA_CONFIG || {};
  const STR = window.DAKMITRA_STRINGS || {};
  const DM_DOCS = window.DAKMITRA_DOCS || null;
  const DM_LET = window.DAKMITRA_LETTERS || null;
  const IS_DEMO = !CFG.API_URL;
  const SESSION_KEY = 'dakmitra-live-session-v1';
  const SAVED_KEY = 'dakmitra-saved-v1';
  const THEME_KEY = 'dakmitra-theme-v1';
  const FORMATS = ['Letter', 'Office Memorandum', 'Office Order', 'D.O. Letter', 'U.O. Note', 'Endorsement'];
  const PRIORITIES = ['Most Immediate', 'Immediate', 'Urgent', 'Time-bound', 'Ordinary'];
  const INWARD_MODES = ['Email', 'Post', 'By hand', 'WhatsApp/Digital', 'Fax', 'Other'];
  const RECIPIENT_STATUSES = ['Sent', 'Received', 'Replied', 'Accepted', 'Returned'];
  const ROLES = ['Uploader', 'Publisher', 'Administrator', 'Clerk', 'Coordinator', 'Assistant', 'Officer', 'Admin'];

  const initPubUrl = DM_DOCS ? DM_DOCS.readFiltersFromUrl() : {};
  const state = {
    view: 'public',
    pendingView: '',
    scrollPositions: {},
    installPrompt: null,
    swWaiting: null,
    session: null,
    user: null,
    activeOfficeId: 'off-dpo-chamba',
    memberships: [],
    data: null,
    publicDocsLive: null,
    withdrawnIds: [],
    publicUpdatedAt: '',
    isOfflineFeed: false,
    docsList: [],
    docsLoaded: false,
    docsTab: 'manage',
    docsFilter: { q: '', needsReview: false },
    lettersData: null,
    lettersLoaded: false,
    lettersTab: 'toDo',
    waPrompt: [],
    wizard: {
      step: 1,
      file: null,
      scanPages: [],
      enclosures: [],
      subject: '',
      fileName: '',
      category: '',
      otherCategory: '',
      refNo: '',
      issueDate: '',
      addressedTo: '',
      sender: '',
      interventionId: '',
      coordinatorEmail: '',
      coordinatorName: '',
      description: '',
      alternateUrl: '',
      visibility: 'Private',
      pubState: 'Draft',
      visibleFrom: '',
      visibleUntil: '',
      allowedGroups: [],
      notifyCoordinator: true,
      askDiaryClerk: true,
      dismissedDraft: false
    },
    stamp: '',
    pollTimer: null,
    searchResultsLive: null,
    publicFilter: {
      q: initPubUrl.q || '',
      office: initPubUrl.office || '',
      category: initPubUrl.category || '',
      format: '',
      intervention: initPubUrl.intervention || '',
      coordinator: initPubUrl.coordinator || '',
      year: initPubUrl.year || '',
      uploadedPreset: initPubUrl.uploadedPreset || '',
      uploadedFrom: initPubUrl.uploadedFrom || '',
      uploadedTo: initPubUrl.uploadedTo || '',
      sort: initPubUrl.sort || 'newest',
      layout: 'grid',
      limit: CFG.PAGE_SIZE || 12
    },
    ocrDraft: null,
    outwardPrefill: { draftId: '', subject: '', format: 'Letter', interventionId: '', bodyText: '', addresseeText: '', copyToText: '' },
    draftForm: {
      format: 'Letter',
      subject: '',
      interventionId: '',
      addresseeText: '',
      copyToText: '',
      keyPoints: '',
      bodyText: '',
      signatoryName: '',
      signatoryDesignation: '',
      linkedInwardId: '',
      linkedDispatchId: '',
      refContext: '',
      enclosures: '',
      showAllOfficeLetters: false,
      refFile: null,
      draftId: '',
      status: ''
    },
    searchQuery: { q: '', from: '', to: '', recordType: '', interventionId: '' },
    adminEditOfficeId: '',
    googleClientId: String(CFG.GOOGLE_CLIENT_ID || '').trim(),
    gisPromise: null,
    gisRenderedFor: ''
  };

  /* -------------------- Icons, Theme, Saved & Browser Guards -------------------- */
  const ICON_PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    bookmark: '<path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1z"/>',
    bookmarkFill: '<path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1z" fill="currentColor"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    inbox: '<path d="M4 13h4l2 3h4l2-3h4"/><path d="M5.5 5h13L21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z"/>',
    send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.09a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    check: '<path d="m20 6-11 11-5-5"/>',
    sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.93 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-14.93 7.07 1.41-1.41m11.32-11.32 1.41-1.41"/>'
  };
  function icon(name, cls) {
    const p = ICON_PATHS[name] || ICON_PATHS.doc;
    return `<svg class="ico-svg${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  function roleLabel(r) {
    return (STR.ROLES && STR.ROLES[r]) || r || '';
  }

  function readThemePref() {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return (v === 'light' || v === 'dark') ? v : 'system';
    } catch (e) { return 'system'; }
  }
  function applyTheme(mode) {
    const clean = (mode === 'light' || mode === 'dark') ? mode : 'system';
    try { localStorage.setItem(THEME_KEY, clean); } catch (e) {}
    if (clean === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', clean);
  }
  applyTheme(readThemePref());

  function getSavedIds() {
    try {
      const arr = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function isDocSaved(id) {
    return getSavedIds().includes(String(id));
  }
  function toggleSavedDoc(id) {
    const sid = String(id);
    const list = getSavedIds();
    const idx = list.indexOf(sid);
    let saved = false;
    if (idx >= 0) list.splice(idx, 1);
    else { list.unshift(sid); saved = true; }
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 200))); } catch (e) {}
    return saved;
  }

  function isInAppBrowser() {
    const ua = navigator.userAgent || '';
    return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|; wv\)/i.test(ua);
  }

  /* -------------------- Utilities -------------------- */
  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function addDays(n) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso);
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function isOverdue(dueIso, status, closed) {
    if (!dueIso || (closed || ['Accepted', 'Done', 'Converted']).includes(status)) return false;
    return String(dueIso).slice(0, 10) < todayIso();
  }
  function safeUrl(u) {
    const s = String(u || '').trim();
    if (s === '#demo-preview') return s;
    return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : '';
  }
  function safeAssetUrl(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    if (/^icons\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(s)) return s;
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    return safeUrl(s);
  }
  function normNo(s) { return String(s || '').trim().toUpperCase().replace(/\s+/g, ' '); }
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 3400);
  }
  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      if (!file) { resolve(null); return; }
      if (file.size > 10 * 1024 * 1024) { reject(new Error('File exceeds the 10 MB limit.')); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve({ name: file.name, mimeType: file.type || 'application/octet-stream', base64: result.split(',')[1] || result });
      };
      reader.onerror = () => reject(new Error('Could not read the selected file.'));
      reader.readAsDataURL(file);
    });
  }
  async function withBusy(btn, fn) {
    const prev = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Working…'; }
    try { return await fn(); }
    finally { if (btn) { btn.disabled = false; btn.textContent = prev; } }
  }
  function officeById(id) {
    return (state.data.offices || []).find((o) => o.OfficeId === id) || (state.data.offices || [])[0];
  }
  function activeOffice() { return officeById(state.activeOfficeId); }
  function intName(id) {
    const x = (state.data.interventions || []).find((i) => i.InterventionId === id);
    return x ? x.Name : '';
  }
  function officeInts() {
    return (state.data.interventions || []).filter((i) => i.OfficeId === state.activeOfficeId);
  }
  function statusBadge(st, overdue) {
    if (overdue) return `<span class="badge b-danger">Overdue · ${esc(st)}</span>`;
    const map = {
      'Accepted': 'b-sage', 'Done': 'b-sage', 'Approved': 'b-sage', 'Dispatched': 'b-sage',
      'Replied': 'b-info', 'Received': 'b-info', 'In Action': 'b-info',
      'Returned': 'b-seal', 'Needs Review': 'b-amber', 'Pending Approval': 'b-amber',
      'Sent': 'b-neutral', 'Logged': 'b-neutral', 'Open': 'b-amber'
    };
    return `<span class="badge ${map[st] || 'b-neutral'}">${esc(st || 'Logged')}</span>`;
  }
  function buildSnippet(text, terms) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    if (!terms || !terms.length) return s.slice(0, 220);
    const lower = s.toLowerCase();
    const hit = terms.map((t) => lower.indexOf(t)).filter((i) => i !== -1).sort((a, b) => a - b)[0];
    if (hit === undefined) return s.slice(0, 220);
    const start = Math.max(0, hit - 60);
    const end = Math.min(s.length, hit + 160);
    return (start > 0 ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '');
  }
  function highlightSnippet(text, terms) {
    let out = esc(text || '');
    (terms || []).filter((t) => t.length > 1).forEach((term) => {
      const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`(${safe})`, 'gi'), '<mark class="ocr-hit">$1</mark>');
    });
    return out;
  }
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // prevent Excel/Sheets formula injection
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function downloadCsv(filename, headers, rows) {
    const csv = [headers.map(csvCell).join(',')].concat(
      rows.map((r) => r.map(csvCell).join(','))
    ).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }); // BOM preserves Hindi Devanagari in Excel
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${filename}`);
  }

  /* -------------------- Storage & API Layer -------------------- */
  function loadDemoState() {
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(window.DAKMITRA_DEMO));
  }
  function persistDemo() {
    if (!IS_DEMO) return;
    try { localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(state.data)); } catch (e) { /* ignore */ }
  }
  function saveLiveSession() {
    try {
      if (state.session) sessionStorage.setItem(SESSION_KEY, state.session);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignore */ }
  }
  function readLiveSession() {
    try { return sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; }
  }
  function clearLiveSession() {
    stopPolling();
    state.session = null;
    state.user = null;
    state.memberships = [];
    state.draftForm.linkedInwardId = '';
    state.draftForm.linkedDispatchId = '';
    state.draftForm.refContext = '';
    state.draftForm.showAllOfficeLetters = false;
    state.draftForm.refFile = null;
    state.draftForm.draftId = '';
    state.draftForm.status = '';
    saveLiveSession();
  }

  async function apiCall(action, payload) {
    const res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
      body: JSON.stringify({ action, session: state.session, payload: payload || {} })
    });
    let json;
    try { json = JSON.parse(await res.text()); }
    catch (e) { throw new Error('Server response could not be parsed. Please retry.'); }
    if (!json || !json.ok) {
      const msg = (json && json.error) || 'Request failed.';
      if (/session has (ended|expired)|daily session limit/i.test(msg) && action !== 'auth.googleSignIn') {
        clearLiveSession();
        state.view = 'public';
        renderAll();
        openAuthModal();
      }
      throw new Error(msg);
    }
    return json.result;
  }

  async function loadPublicFeedLive() {
    try {
      const cached = localStorage.getItem(CFG.PUBLIC_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.documents)) {
          state.publicDocsLive = parsed.documents;
          state.withdrawnIds = Array.isArray(parsed.withdrawnIds) ? parsed.withdrawnIds : [];
          state.publicUpdatedAt = parsed.updatedAt || '';
          state.isOfflineFeed = true;
          if (!state.googleClientId && parsed.googleClientId) {
            state.googleClientId = String(parsed.googleClientId).trim();
          }
          if (state.view === 'public') renderPublic();
        }
      }
    } catch (e) { /* ignore */ }
    try {
      const res = await fetch(`${CFG.API_URL}?action=public`, { cache: 'no-store' });
      const data = JSON.parse(await res.text());
      if (data && data.ok && Array.isArray(data.documents)) {
        state.publicDocsLive = data.documents;
        state.withdrawnIds = Array.isArray(data.withdrawnIds) ? data.withdrawnIds : [];
        state.publicUpdatedAt = data.updatedAt || new Date().toISOString();
        state.isOfflineFeed = false;
        if (!CFG.GOOGLE_CLIENT_ID && data.googleClientId) {
          state.googleClientId = String(data.googleClientId).trim();
          if (!$('authModal').hidden && !state.user) renderGoogleSignInState();
        }
        if (Array.isArray(data.offices) && !state.user) {
          state.data.offices = data.offices.map((o) => ({ OfficeId: o.id, ShortName: o.name, OfficeName: o.name }));
        }
        try { localStorage.setItem(CFG.PUBLIC_CACHE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
        if (state.view === 'public') renderPublic();
      }
    } catch (err) {
      state.isOfflineFeed = true;
      if (!state.publicDocsLive) toast('Could not reach server. Showing available offline view.');
      else if (state.view === 'public') renderPublic();
    }
  }

  async function refreshWorkspaceLive() {
    const boot = await apiCall('workspace.bootstrap', {});
    state.stamp = boot.stamp || '';
    state.user = boot.user;
    state.memberships = boot.memberships || [];
    state.activeOfficeId = (boot.activeOffice && boot.activeOffice.officeId) || state.activeOfficeId;
    state.data = {
      offices: boot.offices || [],
      officeStaff: boot.officeStaff || [],
      people: (boot.officeStaff || []).map((s) => ({
        PersonId: s.personId, FullName: s.fullName, Email: s.email, Phone: s.phone,
        Role: s.role, Designation: s.title, OfficeIds: [state.activeOfficeId]
      })),
      interventions: boot.interventions || [],
      categories: boot.categories || [],
      inward: boot.inward || [],
      outward: boot.outward || [],
      incomingDispatches: boot.incomingDispatches || [],
      verbal: boot.verbal || [],
      drafts: boot.drafts || [],
      recipientDirectory: boot.recipientDirectory || []
    };
  }

  function startPolling() {
    stopPolling();
    if (IS_DEMO || !state.session) return;
    state.pollTimer = setInterval(async () => {
      if (!state.session || document.hidden) return;
      try {
        const res = await apiCall('sync.stamp', {});
        if (res && res.stamp && res.stamp !== state.stamp) {
          await refreshWorkspaceLive();
          renderNav();
          if (['desk', 'inward', 'outward', 'verbal'].includes(state.view)) renderView();
        }
      } catch (e) { /* non-fatal background check */ }
    }, 30000);
  }
  function stopPolling() {
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
  }

  /* -------------------- Public Feed Projection -------------------- */
  function publicDocuments() {
    if (!IS_DEMO) {
      return (state.publicDocsLive || []).map((d) => ({
        id: d.id,
        docNo: d.docNo || '',
        serial: d.serial,
        title: d.title,
        office: d.office,
        format: d.format || d.category || 'Document',
        category: d.category || d.format || '',
        intervention: d.intervention || '',
        coordinator: d.coordinator || '',
        dateIso: d.issueDateIso || '',
        dateLabel: d.issueDate || fmtDate(d.issueDateIso),
        uploadedDateIso: d.uploadedDateIso || d.issueDateIso || '',
        refNo: d.refNo || '',
        summary: d.summary || '',
        bodyText: d.summary || '',
        alternateUrl: d.alternateUrl || '',
        url: d.viewUrl || '',
        downloadUrl: d.downloadUrl || '',
        fileName: d.fileName || '',
        uploaderName: d.uploaderName || '',
        uploaderEmail: d.uploaderEmail || '',
        likesCount: Number(d.likesCount) || 0,
        enclosures: Array.isArray(d.enclosures) ? d.enclosures : [],
        replies: Array.isArray(d.replies) ? d.replies : [],
        searchChildNos: d.searchChildNos || ''
      }));
    }
    const items = [];
    (state.docsList || []).filter((d) => !d.IsDeleted && d.Visibility === 'Public' && d.PubState === 'Published' && (d.RecordKind || 'Document') === 'Document').forEach((d) => {
      const kids = (state.docsList || []).filter((k) => k.ParentDocId === d.DocId && !k.IsDeleted && k.Visibility === 'Public' && k.PubState === 'Published');
      items.push({
        id: d.DocId, docNo: d.DocNo, serial: '#' + d.DocNo, title: d.Subject,
        office: (officeById(d.OfficeId) || {}).ShortName || d.OfficeId,
        format: d.Category || 'Document', category: d.Category || '',
        intervention: intName(d.InterventionId), coordinator: d.CoordinatorName || '',
        dateIso: d.IssueDate || '', dateLabel: fmtDate(d.IssueDate || d.UploadedAt),
        uploadedDateIso: String(d.UploadedAt || d.IssueDate || '').slice(0, 10),
        refNo: d.RefNo || '', summary: d.Description || '', bodyText: d.Description || '',
        alternateUrl: d.AlternateUrl || '', url: d.FileUrl || '#demo-preview', downloadUrl: '',
        fileName: d.FileName || '', uploaderName: d.UploadedByName || '', uploaderEmail: d.UploadedByEmail || '',
        likesCount: Number(d.likesCount) || 0,
        enclosures: kids.filter((k) => k.RecordKind === 'Enclosure').map((k) => ({ id: k.DocId, docNo: k.DocNo, title: k.Subject, fileName: k.FileName, viewUrl: k.FileUrl || '#demo-preview' })),
        replies: kids.filter((k) => k.RecordKind === 'Reply').map((k) => ({ id: k.DocId, docNo: k.DocNo, title: k.Subject, fileName: k.FileName, viewUrl: k.FileUrl || '#demo-preview' })),
        searchChildNos: kids.map((k) => k.DocNo).join(' ')
      });
    });
    (state.data.outward || []).filter((o) => o.Visibility === 'Public').forEach((o) => {
      items.push({
        id: o.DispatchId, docNo: '', serial: o.DispatchNo, title: o.Subject,
        office: (officeById(o.OfficeId) || {}).ShortName || o.OfficeId,
        format: o.Format, category: o.Format, intervention: intName(o.InterventionId), coordinator: '',
        dateIso: o.DispatchDate, dateLabel: fmtDate(o.DispatchDate),
        uploadedDateIso: String(o.CreatedAt || o.DispatchDate || '').slice(0, 10),
        refNo: o.RefNo, summary: o.Summary || o.BodyText, bodyText: o.BodyText,
        url: o.PdfUrl || '#demo-preview', downloadUrl: '', alternateUrl: '',
        enclosures: [], replies: [], searchChildNos: '', likesCount: 0
      });
    });
    (state.data.inward || []).filter((r) => r.Visibility === 'Public').forEach((r) => {
      items.push({
        id: r.EntryId, docNo: '', serial: r.DiaryNo, title: r.Subject,
        office: (officeById(r.OfficeId) || {}).ShortName || r.OfficeId,
        format: 'Circular', category: 'Circulars & Instructions', intervention: intName(r.InterventionId), coordinator: '',
        dateIso: r.LetterDate || r.ReceivedDate, dateLabel: fmtDate(r.LetterDate || r.ReceivedDate),
        uploadedDateIso: String(r.CreatedAt || r.ReceivedDate || '').slice(0, 10),
        refNo: r.LetterNo, summary: r.Remarks || r.ExtractedText, bodyText: r.ExtractedText,
        url: r.FileUrl || '#demo-preview', downloadUrl: '', alternateUrl: '',
        enclosures: [], replies: [], searchChildNos: '', likesCount: 0
      });
    });
    return items.sort((a, b) => String(b.dateIso || '').localeCompare(String(a.dateIso || '')));
  }

  function incomingForActiveOffice() {
    if (!IS_DEMO && Array.isArray(state.data.incomingDispatches)) return state.data.incomingDispatches;
    const rows = [];
    (state.data.outward || []).forEach((o) => {
      (o.recipients || []).forEach((r) => {
        if (r.RecipientOfficeId === state.activeOfficeId) {
          rows.push({
            rowId: r.RowId, dispatchId: o.DispatchId, senderOfficeId: o.OfficeId,
            dispatchNo: o.DispatchNo, dispatchDate: o.DispatchDate, format: o.Format,
            subject: o.Subject, replyDueDate: o.ReplyDueDate, status: r.Status,
            overdue: isOverdue(o.ReplyDueDate, r.Status, ['Accepted', 'Replied'])
          });
        }
      });
    });
    return rows;
  }

  /* -------------------- Navigation Chrome -------------------- */
  function countsForOffice() {
    const oid = state.activeOfficeId;
    const overdueOut = (state.data.outward || [])
      .filter((o) => o.OfficeId === oid)
      .reduce((sum, o) => sum + (o.recipients || []).filter((r) => isOverdue(o.ReplyDueDate, r.Status, ['Accepted'])).length, 0);
    const openVerbal = (state.data.verbal || []).filter((v) => v.OfficeId === oid && v.Status === 'Open').length;
    const reviewInward = (state.data.inward || []).filter((i) => i.OfficeId === oid && !i.OcrReviewedBy).length;
    const pendingDrafts = (state.data.drafts || []).filter((d) => d.OfficeId === oid && d.Status === 'Pending Approval').length;
    return { overdueOut, openVerbal, reviewInward, pendingDrafts };
  }

  function renderNav() {
    const loggedIn = !!state.user;
    const c = countsForOffice();
    const N = STR.NAV || {};
    const lettersCount = (state.lettersData && typeof state.lettersData.badgeCount === 'number')
      ? state.lettersData.badgeCount
      : ((c.overdueOut || 0) + (c.reviewInward || 0));
    const items = loggedIn ? [
      { section: 'Office Desk' },
      { id: 'desk', label: N.HOME || 'Home', ico: 'home', badge: c.overdueOut || '', alert: !!c.overdueOut },
      { id: 'docs', label: N.DOCUMENTS || 'Documents', ico: 'doc', badge: '' },
      { id: 'letters', label: N.LETTERS || 'Letters', ico: 'mail', badge: lettersCount || '', alert: !!(state.lettersData && (state.lettersData.overdue || []).length) },
      { id: 'inward', label: N.INWARD || 'Diary Register', ico: 'inbox', badge: c.reviewInward || '' },
      { id: 'outward', label: N.OUTWARD || 'Despatch Register', ico: 'send', badge: c.overdueOut || '', alert: !!c.overdueOut },
      { id: 'verbal', label: N.VERBAL || 'Verbal Directions', ico: 'clock', badge: c.openVerbal || '' },
      { section: 'Drafting & Archive' },
      { id: 'draft', label: N.DRAFT || 'Write a Letter', ico: 'edit', badge: c.pendingDrafts || '' },
      { id: 'search', label: N.SEARCH || 'Search', ico: 'search' },
      { id: 'admin', label: N.ADMIN || 'Staff & Offices', ico: 'settings' },
      { section: 'Public' },
      { id: 'public', label: N.PUBLIC_SITE || 'Public Website', ico: 'globe' },
      { id: 'saved', label: N.SAVED || 'Saved', ico: 'bookmark', badge: getSavedIds().length || '' },
      { id: 'more', label: N.MORE || 'More', ico: 'more' }
    ] : [
      { section: 'Portal' },
      { id: 'public', label: N.HOME || 'Home', ico: 'home' },
      { id: 'search', label: N.BROWSE || 'Browse', ico: 'search' },
      { id: 'saved', label: N.SAVED || 'Saved', ico: 'bookmark', badge: getSavedIds().length || '' },
      { id: 'more', label: N.MORE || 'More', ico: 'more' }
    ];

    $('sideNav').innerHTML = items.map((it) => {
      if (it.section) return `<div class="rail-section">${esc(it.section)}</div>`;
      return `<button type="button" class="nav-item${state.view === it.id ? ' active' : ''}" data-nav="${it.id}">
        <span class="nav-item-label">${icon(it.ico, 'sm')}<span>${esc(it.label)}</span></span>
        ${it.badge ? `<span class="nav-count${it.alert ? ' alert' : ''}">${it.badge}</span>` : ''}
      </button>`;
    }).join('');

    const bnav = $('bottomNav');
    if (loggedIn) {
      bnav.classList.remove('cols-4');
      bnav.style.gridTemplateColumns = '';
      bnav.innerHTML = [
        `<button type="button" class="bnav-btn${state.view === 'desk' ? ' active' : ''}" data-nav="desk">${icon('home')}<span class="bnav-lbl">${esc(N.HOME || 'Home')}</span></button>`,
        `<button type="button" class="bnav-btn${state.view === 'docs' ? ' active' : ''}" data-nav="docs">${icon('doc')}<span class="bnav-lbl">${esc(N.DOCUMENTS || 'Documents')}</span></button>`,
        `<div class="bnav-fab-wrap"><button type="button" class="bnav-fab" data-open-sheet="1" aria-label="${esc(N.ADD || 'Add')}">${icon('plus', 'lg')}</button></div>`,
        `<button type="button" class="bnav-btn${state.view === 'letters' ? ' active' : ''}" data-nav="letters">${icon('mail')}${lettersCount ? `<span class="bnav-badge">${lettersCount > 99 ? '99+' : lettersCount}</span>` : ''}<span class="bnav-lbl">${esc(N.LETTERS || 'Letters')}</span></button>`,
        `<button type="button" class="bnav-btn${['more', 'inward', 'outward', 'verbal', 'draft', 'search', 'admin', 'public', 'saved'].includes(state.view) ? ' active' : ''}" data-nav="more">${icon('more')}<span class="bnav-lbl">${esc(N.MORE || 'More')}</span></button>`
      ].join('');
    } else {
      bnav.classList.add('cols-4');
      bnav.style.gridTemplateColumns = '';
      bnav.innerHTML = [
        `<button type="button" class="bnav-btn${state.view === 'public' ? ' active' : ''}" data-nav="public">${icon('home')}<span class="bnav-lbl">${esc(N.HOME || 'Home')}</span></button>`,
        `<button type="button" class="bnav-btn${state.view === 'search' ? ' active' : ''}" data-nav="search">${icon('search')}<span class="bnav-lbl">${esc(N.BROWSE || 'Browse')}</span></button>`,
        `<button type="button" class="bnav-btn${state.view === 'saved' ? ' active' : ''}" data-nav="saved">${icon('bookmark')}<span class="bnav-lbl">${esc(N.SAVED || 'Saved')}</span></button>`,
        `<button type="button" class="bnav-btn${state.view === 'more' ? ' active' : ''}" data-nav="more">${icon('more')}<span class="bnav-lbl">${esc(N.MORE || 'More')}</span></button>`
      ].join('');
    }

    const sw = $('officeSwitcher');
    if (loggedIn && state.memberships.length) {
      sw.hidden = false;
      sw.innerHTML = state.memberships.map((m) =>
        `<option value="${esc(m.officeId)}"${m.officeId === state.activeOfficeId ? ' selected' : ''}>${esc(m.shortName)} (${esc(roleLabel(m.role))})</option>`
      ).join('');
    } else {
      sw.hidden = true;
    }

    $('authBtn').textContent = loggedIn ? (N.EXIT_PUBLIC || 'Sign out') : (STR.AUTH && STR.AUTH.SIGN_IN_GOOGLE) || 'Sign in with Google';
    $('authBtn').title = loggedIn ? `Signed in as ${state.user.fullName} (${state.user.email})` : 'Sign in with your registered Google account';
    $('authBtn').className = loggedIn ? 'btn btn-secondary btn-sm' : 'btn btn-seal btn-sm';
    const badge = $('modeBadge');
    badge.textContent = IS_DEMO ? 'Demo' : 'Live';
    badge.hidden = false;
    badge.style.background = IS_DEMO ? '' : 'var(--seal-soft)';
    badge.style.color = IS_DEMO ? '' : 'var(--primary)';
    badge.style.borderColor = IS_DEMO ? '' : 'var(--seal-border)';
  }

  /* -------------------- View 1: Public Circulars -------------------- */
  function renderPublic(keepSearchFocus) {
    const all = publicDocuments();
    const pf = state.publicFilter;
    if (DM_DOCS) DM_DOCS.writeFiltersToUrl(pf);

    const catOpts = DM_DOCS ? DM_DOCS.countOptions(all, (d) => d.category || d.format) : [];
    const intOpts = DM_DOCS ? DM_DOCS.countOptions(all, (d) => d.intervention) : [];
    const coordOpts = DM_DOCS ? DM_DOCS.countOptions(all, (d) => d.coordinator) : [];
    const yearOpts = DM_DOCS ? DM_DOCS.countOptions(all, (d) => String(d.dateIso || '').slice(0, 4)).reverse() : [];
    const filtered = DM_DOCS ? DM_DOCS.filterAndSortPublicDocs(all, pf) : all;

    const visible = filtered.slice(0, pf.limit);
    const likedSet = DM_DOCS ? DM_DOCS.getLikedSet() : new Set();
    const activeChips = [];
    if (pf.q) activeChips.push({ k: 'q', label: `Search: ${pf.q}` });
    if (pf.category) activeChips.push({ k: 'category', label: `Category: ${pf.category}` });
    if (pf.intervention) activeChips.push({ k: 'intervention', label: `Intervention: ${pf.intervention}` });
    if (pf.coordinator) activeChips.push({ k: 'coordinator', label: `Coordinator: ${pf.coordinator}` });
    if (pf.year) activeChips.push({ k: 'year', label: `Year: ${pf.year}` });
    if (pf.uploadedPreset) {
      const upLabels = { today: 'Today', week: 'This week', month: 'This month', year: 'This year', custom: `${pf.uploadedFrom || '…'} to ${pf.uploadedTo || '…'}` };
      activeChips.push({ k: 'uploadedPreset', label: `Uploaded on: ${upLabels[pf.uploadedPreset] || pf.uploadedPreset}` });
    }
    const hasFilter = activeChips.length > 0;
    const officeCount = (state.data.offices || []).length || 32;
    const intCount = (state.data.interventions || []).length;

    const cardsHtml = pf.layout === 'table'
      ? `<div class="table-wrap"><table><thead><tr><th>No.</th><th>Dated</th><th>Subject</th><th>Category</th><th>Coordinator</th><th>Action</th></tr></thead><tbody>
          ${visible.map((d) => {
            const isNew = DM_DOCS && DM_DOCS.isNewDoc(d.dateIso, d.uploadedDateIso);
            return `<tr>
              <td class="mono"><strong>${esc(d.serial)}</strong></td>
              <td class="mono small">${esc(d.dateLabel)}</td>
              <td><a href="#" data-open-pub="${esc(d.id)}" style="font-weight:600;color:var(--ink);text-decoration:none">${esc(d.title)}</a>${isNew ? ' <span class="badge badge-new">New</span>' : ''}<div class="tiny muted">${esc(d.refNo)}</div></td>
              <td><span class="badge b-neutral">${esc(d.category || d.format)}</span></td>
              <td class="small">${esc(d.coordinator || '—')}</td>
              <td><button type="button" class="btn btn-secondary btn-xs" data-open-pub="${esc(d.id)}">Open</button></td>
            </tr>`;
          }).join('')}
        </tbody></table></div>`
      : `<div class="cards-grid">${visible.map((d) => {
          const isNew = DM_DOCS && DM_DOCS.isNewDoc(d.dateIso, d.uploadedDateIso);
          const liked = likedSet.has(String(d.id));
          return `
          <article class="doc-card">
            <div class="doc-card-top">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="serial-stamp">${esc(d.serial)}</span>
                ${isNew ? '<span class="badge badge-new">New</span>' : ''}
              </div>
              <span class="badge b-neutral">${esc(d.category || d.format)}</span>
            </div>
            <h3 data-open-pub="${esc(d.id)}">${esc(d.title)}</h3>
            <div class="doc-meta">
              ${d.dateLabel ? `<span>Dated <span class="mono">${esc(d.dateLabel)}</span></span>` : ''}
              ${d.refNo ? `<span class="mono">${esc(d.refNo)}</span>` : ''}
              ${d.intervention ? `<span>${esc(d.intervention)}</span>` : ''}
              ${d.coordinator ? `<span>${esc(d.coordinator)}</span>` : ''}
            </div>
            ${d.summary ? `<p class="doc-summary">${esc(d.summary)}</p>` : ''}
            ${(d.enclosures && d.enclosures.length) || (d.replies && d.replies.length) ? `<div class="tiny muted">${d.enclosures.length ? `${d.enclosures.length} enclosure(s)` : ''}${d.enclosures.length && d.replies.length ? ' · ' : ''}${d.replies.length ? `${d.replies.length} action letter(s)` : ''}</div>` : ''}
            <div class="doc-actions">
              <button type="button" class="btn btn-sm" data-open-pub="${esc(d.id)}">View</button>
              <button type="button" class="btn btn-secondary btn-sm btn-saved${isDocSaved(d.id) ? ' saved' : ''}" data-toggle-save="${esc(d.id)}" aria-pressed="${isDocSaved(d.id) ? 'true' : 'false'}">${icon(isDocSaved(d.id) ? 'bookmarkFill' : 'bookmark', 'sm')}<span>${isDocSaved(d.id) ? 'Saved' : 'Save'}</span></button>
              <button type="button" class="btn btn-secondary btn-sm" data-smart-share="${esc(d.id)}">Share</button>
              <button type="button" class="btn btn-ghost btn-sm" data-like-doc="${esc(d.id)}" aria-pressed="${liked ? 'true' : 'false'}">${liked ? '♥' : '♡'} ${Number(d.likesCount) || 0}</button>
            </div>
          </article>`;
        }).join('')}</div>`;

    const selPos = keepSearchFocus && $('pubQ') ? $('pubQ').selectionStart : null;
    $('mainContent').innerHTML = `
      <section class="masthead">
        <div>
          <h1>Official Circulars &amp; Letters</h1>
          <p>Samagra Shiksha nodal office at DIET Saru, Chamba, connected with BPO and BEEO offices across 15 education blocks. Search, open, save, or share any published document.</p>
        </div>
        <div class="metrics-row">
          <div class="metric"><div class="metric-val">${all.length}</div><div class="metric-label">Published items</div></div>
          <div class="metric"><div class="metric-val">${officeCount}</div><div class="metric-label">Pilot offices</div></div>
          <div class="metric"><div class="metric-val">${intCount}</div><div class="metric-label">Interventions</div></div>
          <div class="metric"><div class="metric-val">6</div><div class="metric-label">Manual formats</div></div>
        </div>
      </section>

      ${state.isOfflineFeed && state.publicUpdatedAt ? `<div class="offline-note">Showing saved offline copy from ${esc(fmtDate(state.publicUpdatedAt))}. Refresh when connected for the latest updates.</div>` : ''}

      <div class="filter-bar">
        <div class="filter-row">
          <div class="search-input-wrap">
            <span class="search-icon" aria-hidden="true">${icon('search', 'sm')}</span>
            <input id="pubQ" type="search" value="${esc(pf.q)}" placeholder="Search words, #12, 4.1, 12-A, ref no., or date" aria-label="Search circulars">
          </div>
          <select id="pubCat" class="filter-select" aria-label="Filter by category">
            <option value="">All categories</option>
            ${catOpts.map((o) => `<option value="${esc(o.value)}"${pf.category === o.value ? ' selected' : ''}>${esc(o.value)} (${o.count})</option>`).join('')}
          </select>
          <select id="pubInt" class="filter-select" aria-label="Filter by intervention">
            <option value="">All interventions</option>
            ${intOpts.map((o) => `<option value="${esc(o.value)}"${pf.intervention === o.value ? ' selected' : ''}>${esc(o.value)} (${o.count})</option>`).join('')}
          </select>
          <select id="pubCoord" class="filter-select" aria-label="Filter by coordinator">
            <option value="">All coordinators</option>
            ${coordOpts.map((o) => `<option value="${esc(o.value)}"${pf.coordinator === o.value ? ' selected' : ''}>${esc(o.value)} (${o.count})</option>`).join('')}
          </select>
          <select id="pubYear" class="filter-select" aria-label="Filter by year of issue">
            <option value="">All years</option>
            ${yearOpts.map((o) => `<option value="${esc(o.value)}"${pf.year === o.value ? ' selected' : ''}>${esc(o.value)} (${o.count})</option>`).join('')}
          </select>
          <select id="pubUploaded" class="filter-select" aria-label="Uploaded on">
            <option value="">Uploaded on: Any</option>
            <option value="today"${pf.uploadedPreset === 'today' ? ' selected' : ''}>Uploaded on: Today</option>
            <option value="week"${pf.uploadedPreset === 'week' ? ' selected' : ''}>Uploaded on: This week</option>
            <option value="month"${pf.uploadedPreset === 'month' ? ' selected' : ''}>Uploaded on: This month</option>
            <option value="year"${pf.uploadedPreset === 'year' ? ' selected' : ''}>Uploaded on: This year</option>
            <option value="custom"${pf.uploadedPreset === 'custom' ? ' selected' : ''}>Uploaded on: From–To</option>
          </select>
          <select id="pubSort" class="filter-select" aria-label="Sort order">
            <option value="newest"${pf.sort === 'newest' ? ' selected' : ''}>Newest first</option>
            <option value="oldest"${pf.sort === 'oldest' ? ' selected' : ''}>Oldest first</option>
            <option value="title"${pf.sort === 'title' ? ' selected' : ''}>Title A–Z</option>
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="pubLayoutToggle">${pf.layout === 'grid' ? 'Table view' : 'Card view'}</button>
        </div>
        ${pf.uploadedPreset === 'custom' ? `
          <div class="filter-row" style="margin-top:8px">
            <label class="small muted">Uploaded from <input id="pubUpFrom" type="date" class="filter-select" value="${esc(pf.uploadedFrom)}"></label>
            <label class="small muted">to <input id="pubUpTo" type="date" class="filter-select" value="${esc(pf.uploadedTo)}"></label>
          </div>
        ` : ''}
        ${hasFilter ? `
          <div class="filter-chips">
            ${activeChips.map((c) => `<span class="active-fchip">${esc(c.label)} <button type="button" data-clear-pf="${esc(c.k)}" aria-label="Remove filter">×</button></span>`).join('')}
            <button type="button" class="btn btn-ghost btn-xs" id="pubReset">Clear all</button>
          </div>
        ` : ''}
        <div class="tiny muted" style="margin-top:6px">${filtered.length} document${filtered.length === 1 ? '' : 's'} shown</div>
      </div>

      ${visible.length ? cardsHtml : '<div class="empty-state">No published circulars match your filters. Try clearing a filter or searching by a different word.</div>'}
      ${filtered.length > visible.length ? `<div style="text-align:center;margin-top:16px"><button type="button" class="btn btn-secondary" id="pubLoadMore">Load more (${filtered.length - visible.length} remaining)</button></div>` : ''}

      <section class="faq" style="margin-top:28px">
        <h2 style="font-size:17px;margin:0 0 10px">Help</h2>
        <details><summary>A document will not open<span>+</span></summary><p>Try tapping <strong>Download</strong> inside the document view, check your internet connection, or switch from an in-app browser (WhatsApp/Facebook) to Chrome.</p></details>
        <details><summary>How do I share a letter or search view?<span>+</span></summary><p>Tap <strong>Share</strong> on any document to send its direct link via your phone's share sheet or WhatsApp. Your current search and filters stay in the address bar so you can copy and share filtered lists too.</p></details>
        <details><summary>How do I install DakMitra on my phone?<span>+</span></summary><p>In Chrome on Android, tap the menu (&#8942;) and choose <strong>Add to Home screen</strong> or <strong>Install app</strong>. On iPhone Safari, tap Share and choose <strong>Add to Home Screen</strong>.</p></details>
      </section>
    `;

    if (keepSearchFocus && $('pubQ')) {
      $('pubQ').focus();
      if (selPos != null) { try { $('pubQ').setSelectionRange(selPos, selPos); } catch (e) {} }
    }
    $('pubQ').addEventListener('input', (e) => { state.publicFilter.q = e.target.value; renderPublic(true); });
    $('pubCat').addEventListener('change', (e) => { state.publicFilter.category = e.target.value; renderPublic(); });
    $('pubInt').addEventListener('change', (e) => { state.publicFilter.intervention = e.target.value; renderPublic(); });
    $('pubCoord').addEventListener('change', (e) => { state.publicFilter.coordinator = e.target.value; renderPublic(); });
    $('pubYear').addEventListener('change', (e) => { state.publicFilter.year = e.target.value; renderPublic(); });
    $('pubUploaded').addEventListener('change', (e) => { state.publicFilter.uploadedPreset = e.target.value; renderPublic(); });
    $('pubSort').addEventListener('change', (e) => { state.publicFilter.sort = e.target.value; renderPublic(); });
    if ($('pubUpFrom')) $('pubUpFrom').addEventListener('change', (e) => { state.publicFilter.uploadedFrom = e.target.value; renderPublic(); });
    if ($('pubUpTo')) $('pubUpTo').addEventListener('change', (e) => { state.publicFilter.uploadedTo = e.target.value; renderPublic(); });
    $('pubLayoutToggle').addEventListener('click', () => { state.publicFilter.layout = pf.layout === 'grid' ? 'table' : 'grid'; renderPublic(); });
    if ($('pubReset')) {
      $('pubReset').addEventListener('click', () => {
        state.publicFilter = { q: '', office: '', category: '', format: '', intervention: '', coordinator: '', year: '', uploadedPreset: '', uploadedFrom: '', uploadedTo: '', sort: 'newest', layout: pf.layout, limit: CFG.PAGE_SIZE || 12 };
        renderPublic();
      });
    }
    if ($('pubLoadMore')) $('pubLoadMore').addEventListener('click', () => { state.publicFilter.limit += CFG.PAGE_SIZE || 12; renderPublic(); });
    $('mainContent').querySelectorAll('[data-clear-pf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.clearPf;
        state.publicFilter[k] = '';
        if (k === 'uploadedPreset') { state.publicFilter.uploadedFrom = ''; state.publicFilter.uploadedTo = ''; }
        renderPublic();
      });
    });
  }

  /* -------------------- View 2: Today Desk -------------------- */
  function renderDesk() {
    const off = activeOffice();
    const oid = state.activeOfficeId;
    const myVerbal = (state.data.verbal || []).filter((v) => v.OfficeId === oid && v.Status === 'Open');
    const overdueOut = [];
    (state.data.outward || []).filter((o) => o.OfficeId === oid).forEach((o) => {
      (o.recipients || []).forEach((r) => {
        if (isOverdue(o.ReplyDueDate, r.Status, ['Accepted'])) overdueOut.push({ out: o, rcp: r });
      });
    });
    const needsOcr = (state.data.inward || []).filter((i) => i.OfficeId === oid && !i.OcrReviewedBy);
    const incoming = incomingForActiveOffice();

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${esc(off.ShortName)} · Today Desk</h1>
          <p>${esc(off.OfficeName)} — minimal-typing workspace for daily dak &amp; verbal directions.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-seal btn-sm" data-nav="verbal">+ Verbal Direction</button>
          <button type="button" class="btn btn-secondary btn-sm" data-nav="inward">+ Scan Inward</button>
          <button type="button" class="btn btn-sm" data-nav="draft">+ AI Draft</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi${overdueOut.length ? ' urgent' : ''}"><div class="kpi-num">${overdueOut.length}</div><div class="kpi-label">Overdue office replies</div></div>
        <div class="kpi"><div class="kpi-num">${myVerbal.length}</div><div class="kpi-label">Open verbal directions</div></div>
        <div class="kpi"><div class="kpi-num">${needsOcr.length}</div><div class="kpi-label">OCR scans to verify</div></div>
        <div class="kpi"><div class="kpi-num">${incoming.length}</div><div class="kpi-label">Dispatches received</div></div>
      </div>

      <div class="two-col">
        <section class="panel">
          <div class="panel-head"><h2>Overdue &amp; Pending Outward Replies</h2><button type="button" class="btn btn-ghost btn-xs" data-nav="outward">View register</button></div>
          ${overdueOut.length ? `<div class="rcp-list">${overdueOut.map(({ out, rcp }) => `
            <div class="rcp-row overdue">
              <div><strong>${esc(rcp.RecipientName)}</strong> · <span class="mono tiny">${esc(out.DispatchNo)}</span><div class="tiny muted">${esc(out.Subject)}</div></div>
              <div style="display:flex;gap:6px;align-items:center">
                ${statusBadge(rcp.Status, true)}
                <a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Reminder: Please update status/reply for ${out.DispatchNo} — ${out.Subject} (Due ${fmtDate(out.ReplyDueDate)}). DakMitra.`)}">Remind</a>
              </div>
            </div>`).join('')}</div>` : '<p class="small muted">No overdue replies from recipient offices.</p>'}
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Open Verbal Directions</h2><button type="button" class="btn btn-ghost btn-xs" data-nav="verbal">Add / manage</button></div>
          ${myVerbal.length ? `<div class="verbal-list">${myVerbal.slice(0, 5).map((v) => `
            <div class="verbal-row${isOverdue(v.DueDate, v.Status) ? ' overdue' : ''}">
              <div>
                <strong>${esc(v.WhoName)}</strong> · <span class="mono tiny">Due ${esc(fmtDate(v.DueDate))}</span>
                <div class="small" style="margin-top:2px">${esc(v.What)}</div>
              </div>
              <button type="button" class="btn btn-sage btn-xs" data-verbal-done="${esc(v.DirectionId)}">Done</button>
            </div>`).join('')}</div>` : '<p class="small muted">All verbal directions cleared.</p>'}
        </section>
      </div>

      ${incoming.length ? `<section class="panel">
        <div class="panel-head"><h2>Incoming Letters Sent to ${esc(off.ShortName)}</h2></div>
        <div class="rcp-list">
          ${incoming.map((inc) => `<div class="rcp-row${inc.overdue ? ' overdue' : ''}">
            <div>
              <span class="mono tiny"><strong>${esc(inc.dispatchNo)}</strong></span> · <strong>${esc(inc.subject)}</strong>
              <div class="tiny muted">From ${esc((officeById(inc.senderOfficeId) || {}).ShortName || inc.senderOfficeId)} · Due ${esc(fmtDate(inc.replyDueDate))}</div>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              ${statusBadge(inc.status, inc.overdue)}
              ${inc.status === 'Sent' ? `<button type="button" class="btn btn-secondary btn-xs" data-inc-action="${esc(inc.rowId)}|Received">Mark Received</button>` : ''}
              ${['Sent', 'Received'].includes(inc.status) ? `<button type="button" class="btn btn-sage btn-xs" data-inc-action="${esc(inc.rowId)}|Replied">Mark Replied</button>` : ''}
            </div>
          </div>`).join('')}
        </div>
      </section>` : ''}
    `;
  }

  /* -------------------- View 3: Inward (Diary) Register -------------------- */
  function renderInward() {
    const oid = state.activeOfficeId;
    const rows = (state.data.inward || []).filter((r) => r.OfficeId === oid);
    const ocr = state.ocrDraft || {};

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Inward (Diary) Register</h1>
          <p>Manual diary number per office &amp; year — duplicates are blocked automatically. Scans are filed inside the chosen intervention folder.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="inwCsvBtn">↓ Export CSV</button>
        </div>
      </div>

      <section class="panel">
        <div class="panel-head">
          <h2>Log Inward Letter</h2>
          <button type="button" class="btn btn-secondary btn-sm" id="runOcrBtn">${IS_DEMO ? '✦ Demo AI OCR pre-fill' : '✦ Run AI OCR on attached scan'}</button>
        </div>
        ${ocr.active ? `<div class="ai-banner" style="margin-bottom:12px"><span><strong>AI OCR pre-filled</strong> these fields from the scan. Please check every detail before saving.</span><button type="button" class="btn btn-ghost btn-xs" id="clearOcrBtn">Clear</button></div>` : ''}
        <form id="inwardForm" class="form-grid">
          <div class="field form-full">
            <label for="inwFile">Upload scan / photo (camera supported on phone)</label>
            <input id="inwFile" type="file" accept="image/*,application/pdf" capture="environment">
          </div>
          <div class="field">
            <label for="inwDiaryNo">Diary No. (manual) *</label>
            <input id="inwDiaryNo" class="mono" required placeholder="e.g. D-2026-143" value="${esc(ocr.diaryNo || '')}">
            <div class="field-warn" id="inwDupWarn" hidden></div>
          </div>
          <div class="field">
            <label for="inwDate">Received date</label>
            <input id="inwDate" type="date" value="${esc(ocr.receivedDate || todayIso())}">
          </div>
          <div class="field">
            <label for="inwSender">Sender / Office</label>
            <input id="inwSender" placeholder="e.g. SPO Samagra Shiksha, Shimla" value="${esc(ocr.senderOffice || '')}">
          </div>
          <div class="field">
            <label for="inwLetterNo">Sender's letter no.</label>
            <input id="inwLetterNo" class="mono" placeholder="e.g. SPO/SSA/2026/901" value="${esc(ocr.letterNo || '')}">
          </div>
          <div class="field form-full">
            <label for="inwSubject">Subject *</label>
            <input id="inwSubject" required placeholder="Brief subject of the received letter" value="${esc(ocr.subject || '')}">
          </div>
          <div class="field">
            <label for="inwInt">Intervention (auto-files scan)</label>
            <select id="inwInt">
              <option value="">General office folder</option>
              ${officeInts().map((i) => `<option value="${esc(i.InterventionId)}"${ocr.interventionId === i.InterventionId ? ' selected' : ''}>${esc(i.Name)} (${esc(i.CoordinatorName)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="inwMode">Mode / Priority</label>
            <div style="display:flex;gap:8px">
              <select id="inwMode" aria-label="Receipt mode">${INWARD_MODES.map((m) => `<option value="${m}">${m}</option>`).join('')}</select>
              <select id="inwPriority" aria-label="Priority">${PRIORITIES.map((p) => `<option value="${p}"${ocr.priority === p ? ' selected' : ''}>${p}</option>`).join('')}</select>
            </div>
          </div>
          <div class="field">
            <label for="inwVis">Visibility</label>
            <select id="inwVis"><option value="Internal">Internal (office only)</option><option value="Public">Public (show on portal)</option></select>
          </div>
          <div class="field form-full">
            <label for="inwText">Scanned text (OCR — searchable across office archive)</label>
            <textarea id="inwText" placeholder="Extracted text from the scanned letter will appear here for verification and full-text search...">${esc(ocr.extractedText || '')}</textarea>
          </div>
          <div class="form-full" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600">
              <input type="checkbox" id="inwVerified"${ocr.active ? ' checked' : ''}> I have checked these details against the scan
            </label>
            <button type="submit" class="btn btn-seal" id="inwSaveBtn">Save to Diary Register</button>
          </div>
        </form>
      </section>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Diary No.</th><th>Date</th><th>Sender &amp; Subject</th><th>Intervention</th><th>OCR Check</th></tr></thead>
          <tbody>
            ${rows.map((r) => `<tr>
              <td class="mono"><strong>${esc(r.DiaryNo)}</strong><div class="tiny muted">${esc(r.Mode)}</div></td>
              <td class="mono small">${esc(fmtDate(r.ReceivedDate))}</td>
              <td><strong>${esc(r.Subject)}</strong><div class="tiny muted">${esc(r.SenderOffice)} · ${esc(r.LetterNo)}</div></td>
              <td>${esc(intName(r.InterventionId) || 'General')}</td>
              <td>${r.OcrReviewedBy ? `<span class="badge b-sage">Verified</span>` : `<button type="button" class="btn btn-secondary btn-xs" data-verify-inw="${esc(r.EntryId)}">Verify OCR</button>`}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="muted">No inward entries logged for this office yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    $('inwCsvBtn').addEventListener('click', () => {
      const offCode = (activeOffice() || {}).Code || 'office';
      downloadCsv(
        `DakMitra_Inward_${offCode}_${todayIso()}.csv`,
        ['Diary No.', 'Received Date', 'Mode', 'Sender', 'Letter No.', 'Subject', 'Intervention', 'Priority', 'Visibility', 'OCR Verified By'],
        rows.map((r) => [r.DiaryNo, r.ReceivedDate, r.Mode, r.SenderOffice || r.SenderName, r.LetterNo, r.Subject, intName(r.InterventionId), r.Priority, r.Visibility, r.OcrReviewedBy])
      );
    });

    $('inwDiaryNo').addEventListener('input', (e) => {
      const val = normNo(e.target.value);
      const yr = ($('inwDate').value || todayIso()).slice(0, 4);
      const dup = val && (state.data.inward || []).find((r) => r.OfficeId === oid && String(r.Year) === yr && normNo(r.DiaryNo) === val);
      const warn = $('inwDupWarn');
      warn.hidden = !dup;
      warn.textContent = dup ? `Duplicate! Diary No. "${val}" already exists (${dup.Subject}).` : '';
    });

    $('runOcrBtn').addEventListener('click', () => withBusy($('runOcrBtn'), async () => {
      if (IS_DEMO) {
        state.ocrDraft = {
          active: true, senderOffice: 'SPO Samagra Shiksha, Shimla', letterNo: 'SPO/SSA/ICT/2026/942',
          subject: 'Status report of functional smart classrooms in tribal blocks', priority: 'Urgent',
          interventionId: (officeInts()[0] || {}).InterventionId || '',
          extractedText: 'All BPOs of Bharmour and Pangi blocks are requested to verify solar backup and smart board uptime before 30 December 2026. जनजातीय क्षेत्रों के स्मार्ट कक्षा कक्षों की स्थिति रिपोर्ट भेजें।'
        };
        renderInward();
        toast('AI OCR pre-filled sample scan text — please review before saving.');
        return;
      }
      const fileInput = $('inwFile');
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (!file) { toast('Attach a PDF or photo scan first, then click Run AI OCR.'); return; }
      try {
        const b64 = await readFileAsBase64(file);
        const res = await apiCall('ai.ocrInward', { mimeType: b64.mimeType, base64: b64.base64 });
        const s = res.suggestion || {};
        state.ocrDraft = {
          active: true, senderOffice: s.senderOffice || s.senderName, letterNo: s.letterNo,
          subject: s.subject, priority: s.priorityHint || 'Ordinary',
          extractedText: s.extractedText, ocrSource: res.model
        };
        renderInward();
        toast(`OCR extracted via ${res.model} — please verify every field before saving.`);
      } catch (err) { toast(err.message); }
    }));

    if ($('clearOcrBtn')) $('clearOcrBtn').addEventListener('click', () => { state.ocrDraft = null; renderInward(); });

    $('inwardForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('inwSaveBtn'), async () => {
        const diaryNo = normNo($('inwDiaryNo').value);
        const receivedDate = $('inwDate').value || todayIso();
        const year = receivedDate.slice(0, 4);
        const dup = (state.data.inward || []).find((r) => r.OfficeId === oid && String(r.Year) === year && normNo(r.DiaryNo) === diaryNo);
        if (dup) { toast(`Blocked duplicate Diary No. "${diaryNo}" for ${year}.`); return; }

        const fileObj = $('inwFile').files && $('inwFile').files[0];
        const payload = {
          diaryNo, receivedDate, year, mode: $('inwMode').value,
          senderOffice: $('inwSender').value.trim(), letterNo: $('inwLetterNo').value.trim(),
          subject: $('inwSubject').value.trim(), interventionId: $('inwInt').value,
          priority: $('inwPriority').value, visibility: $('inwVis').value,
          extractedText: $('inwText').value.trim(), ocrReviewed: $('inwVerified').checked,
          ocrSource: ocr.ocrSource || ''
        };
        try {
          if (IS_DEMO) {
            state.data.inward.unshift({
              EntryId: 'inw-' + Date.now(), OfficeId: oid, Year: year, DiaryNo: diaryNo,
              ReceivedDate: receivedDate, Mode: payload.mode, SenderOffice: payload.senderOffice,
              LetterNo: payload.letterNo, Subject: payload.subject, InterventionId: payload.interventionId,
              Priority: payload.priority, Visibility: payload.visibility, ExtractedText: payload.extractedText,
              Status: 'Logged', OcrReviewedBy: payload.ocrReviewed ? state.user.email : '',
              OcrReviewedAt: payload.ocrReviewed ? todayIso() : ''
            });
            persistDemo();
          } else {
            if (fileObj) payload.file = await readFileAsBase64(fileObj);
            await apiCall('inward.save', payload);
            await refreshWorkspaceLive();
          }
          state.ocrDraft = null;
          renderNav(); renderInward();
          toast(`Saved Diary No. ${diaryNo}`);
        } catch (err) { toast(err.message); }
      });
    });
  }

  /* -------------------- View 4: Outward (Dispatch) Register -------------------- */
  function renderOutward() {
    const oid = state.activeOfficeId;
    const rows = (state.data.outward || []).filter((o) => o.OfficeId === oid);
    const otherOffices = (state.data.offices || []).filter((o) => o.OfficeId !== oid);
    const pf = state.outwardPrefill || {};

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Outward (Despatch) Register</h1>
          <p>Manual despatch number (duplicate-blocked), multi-office tracking (<em>Sent → Received → Replied → Accepted / Returned</em>), and overdue alerts.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="outCsvBtn">${icon('download', 'sm')} Export CSV</button>
        </div>
      </div>

      <section class="panel">
        <div class="panel-head"><h2>Despatch New Letter</h2>${pf.draftId ? `<span class="badge b-sage">Linked to approved draft</span>` : ''}</div>
        <form id="outwardForm" class="form-grid">
          <div class="field">
            <label for="outNo">Despatch No. (manual) *</label>
            <input id="outNo" class="mono" required placeholder="e.g. OUT-2026-311">
          </div>
          <div class="field">
            <label for="outDue">Reply due date</label>
            <input id="outDue" type="date" value="${addDays(3)}">
          </div>
          <div class="field form-full">
            <label for="outSubj">Subject *</label>
            <input id="outSubj" required value="${esc(pf.subject || '')}" placeholder="Subject of outward communication">
          </div>
          <div class="field">
            <label for="outFormat">Manual format</label>
            <select id="outFormat">${FORMATS.map((f) => `<option value="${f}"${pf.format === f ? ' selected' : ''}>${f}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label for="outInt">Intervention</label>
            <select id="outInt"><option value="">General</option>${officeInts().map((i) => `<option value="${esc(i.InterventionId)}"${pf.interventionId === i.InterventionId ? ' selected' : ''}>${esc(i.Name)}</option>`).join('')}</select>
          </div>
          <div class="field form-full">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:4px">
              <label style="margin:0">Send to offices · <span id="outPickedCount" class="mono">0 selected</span></label>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                <button type="button" class="btn btn-secondary btn-xs" data-pick-group="BPO">All BPOs</button>
                <button type="button" class="btn btn-secondary btn-xs" data-pick-group="BEEO">All BEEOs</button>
                <button type="button" class="btn btn-secondary btn-xs" data-pick-group="HQ">District HQ</button>
                <button type="button" class="btn btn-ghost btn-xs" data-pick-group="CLEAR">Clear</button>
              </div>
            </div>
            <div class="chips" id="outRcpChips">
              ${otherOffices.map((o) => `<button type="button" class="chip" data-pick-off="${esc(o.OfficeId)}" data-off-type="${esc(o.OfficeType)}">${esc(o.ShortName)}</button>`).join('')}
            </div>
          </div>
          <div class="form-full" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px"><input type="checkbox" id="outGenPdf"${!IS_DEMO ? ' checked' : ''}> Auto-generate coloured letterhead PDF</label>
            <div style="display:flex;gap:8px">
              <select id="outVis" class="filter-select" aria-label="Visibility"><option value="Internal">Internal only</option><option value="Public">Public portal</option></select>
              <button type="submit" class="btn btn-seal" id="outSaveBtn">Record Dispatch</button>
            </div>
          </div>
        </form>
      </section>

      ${rows.map((o) => {
        const overdueAny = (o.recipients || []).some((r) => isOverdue(o.ReplyDueDate, r.Status, ['Accepted']));
        return `<section class="panel${overdueAny ? ' doc-card overdue' : ''}">
          <div class="panel-head">
            <div>
              <span class="serial-stamp">${esc(o.DispatchNo)}</span>
              <span class="badge b-neutral" style="margin-left:6px">${esc(o.Format)}</span>
              ${overdueAny ? '<span class="badge b-danger" style="margin-left:4px">Overdue replies</span>' : ''}
              <h3 style="margin:8px 0 2px">${esc(o.Subject)}</h3>
              <div class="tiny muted">Sent ${esc(fmtDate(o.DispatchDate))} · Due ${esc(fmtDate(o.ReplyDueDate))} · ${esc(intName(o.InterventionId) || 'General')}</div>
            </div>
            ${safeUrl(o.PdfUrl) && o.PdfUrl !== '#demo-preview' ? `<a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="${esc(safeUrl(o.PdfUrl))}">PDF</a>` : ''}
          </div>
          <div class="rcp-list">
            ${(o.recipients || []).map((r) => {
              const ov = isOverdue(o.ReplyDueDate, r.Status, ['Accepted']);
              return `<div class="rcp-row${ov ? ' overdue' : ''}">
                <div><strong>${esc(r.RecipientName)}</strong>${r.ReplyNote ? `<div class="tiny muted">${esc(r.ReplyNote)}</div>` : ''}</div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  ${statusBadge(r.Status, ov)}
                  ${ov ? `<a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Reminder: ${o.DispatchNo} — ${o.Subject} (Due ${fmtDate(o.ReplyDueDate)}). Please update in DakMitra.`)}">WhatsApp</a>` : ''}
                  <select class="filter-select" style="height:28px;font-size:11.5px;padding:0 6px" data-rcp-status="${esc(o.DispatchId)}|${esc(r.RowId)}" aria-label="Update status for ${esc(r.RecipientName)}">
                    ${RECIPIENT_STATUSES.map((st) => `<option value="${st}"${r.Status === st ? ' selected' : ''}>${st}</option>`).join('')}
                  </select>
                </div>
              </div>`;
            }).join('')}
          </div>
        </section>`;
      }).join('')}
    `;

    $('outCsvBtn').addEventListener('click', () => {
      const offCode = (activeOffice() || {}).Code || 'office';
      const csvRows = [];
      rows.forEach((o) => {
        if ((o.recipients || []).length) {
          o.recipients.forEach((r) => csvRows.push([o.DispatchNo, o.DispatchDate, o.Format, o.Subject, intName(o.InterventionId), o.ReplyDueDate, r.RecipientName, r.Status, r.ReplyNote || '']));
        } else {
          csvRows.push([o.DispatchNo, o.DispatchDate, o.Format, o.Subject, intName(o.InterventionId), o.ReplyDueDate, '', '', '']);
        }
      });
      downloadCsv(
        `DakMitra_Outward_${offCode}_${todayIso()}.csv`,
        ['Dispatch No.', 'Dispatch Date', 'Format', 'Subject', 'Intervention', 'Reply Due', 'Recipient Office', 'Status', 'Reply Note'],
        csvRows
      );
    });

    const picked = new Set();
    const syncPicked = () => {
      $('outPickedCount').textContent = `${picked.size} selected`;
      $('outRcpChips').querySelectorAll('[data-pick-off]').forEach((b) => {
        b.classList.toggle('active', picked.has(b.dataset.pickOff));
      });
    };
    $('outRcpChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-off]');
      if (!btn) return;
      const id = btn.dataset.pickOff;
      if (picked.has(id)) picked.delete(id);
      else picked.add(id);
      syncPicked();
    });
    $('outwardForm').addEventListener('click', (e) => {
      const grp = e.target.closest('[data-pick-group]');
      if (!grp) return;
      const mode = grp.dataset.pickGroup;
      if (mode === 'CLEAR') picked.clear();
      else {
        otherOffices.forEach((o) => {
          if (mode === 'BPO' && o.OfficeType === 'BPO') picked.add(o.OfficeId);
          else if (mode === 'BEEO' && o.OfficeType === 'BEEO') picked.add(o.OfficeId);
          else if (mode === 'HQ' && (o.OfficeType === 'District' || o.OfficeType === 'DIET')) picked.add(o.OfficeId);
        });
      }
      syncPicked();
    });

    $('outwardForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('outSaveBtn'), async () => {
        const no = normNo($('outNo').value);
        const yr = todayIso().slice(0, 4);
        if ((state.data.outward || []).some((o) => o.OfficeId === oid && String(o.Year) === yr && normNo(o.DispatchNo) === no)) {
          toast(`Blocked duplicate Dispatch No. "${no}" for ${yr}.`);
          return;
        }
        const ids = Array.from(picked);
        const payload = {
          dispatchNo: no, dispatchDate: todayIso(), year: yr,
          format: $('outFormat').value, subject: $('outSubj').value.trim(),
          interventionId: $('outInt').value, replyDueDate: $('outDue').value,
          visibility: $('outVis').value, recipientOfficeIds: ids,
          draftId: pf.draftId || '', bodyText: pf.bodyText || '',
          addresseeText: pf.addresseeText || '', copyToText: pf.copyToText || '',
          generatePdf: $('outGenPdf').checked
        };
        try {
          if (IS_DEMO) {
            state.data.outward.unshift({
              DispatchId: 'out-' + Date.now(), OfficeId: oid, Year: yr, DispatchNo: no,
              DispatchDate: todayIso(), Format: payload.format, RefNo: no,
              Subject: payload.subject, InterventionId: payload.interventionId,
              ReplyDueDate: payload.replyDueDate, Visibility: payload.visibility,
              Summary: '', BodyText: payload.bodyText,
              recipients: ids.map((id) => ({
                RowId: 'rcp-' + Date.now() + Math.random().toString(36).slice(2, 5),
                RecipientOfficeId: id, RecipientName: (officeById(id) || {}).ShortName || id,
                Status: 'Sent', ReplyNote: ''
              }))
            });
            persistDemo();
          } else {
            await apiCall('outward.dispatch', payload);
            await refreshWorkspaceLive();
          }
          state.outwardPrefill = { draftId: '', subject: '', format: 'Letter', interventionId: '', bodyText: '', addresseeText: '', copyToText: '' };
          renderNav(); renderOutward();
          toast(`Dispatched ${no} to ${ids.length} office(s).`);
        } catch (err) { toast(err.message); }
      });
    });
  }

  /* -------------------- View 5: Verbal Directions -------------------- */
  function renderVerbal() {
    const oid = state.activeOfficeId;
    const staffNames = Array.from(new Set(
      (state.data.people || []).filter((p) => (p.OfficeIds || []).includes(oid)).map((p) => p.FullName)
    ));
    const list = (state.data.verbal || []).filter((v) => v.OfficeId === oid);

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Verbal Directions</h1>
          <p>Tap <strong>Who</strong>, dictate or type <strong>What</strong>, tap <strong>Due</strong> — built for fast phone capture.</p>
        </div>
      </div>

      <section class="panel">
        <form id="verbalForm" class="form-grid">
          <div class="field form-full">
            <label>1. Who (tap or type)</label>
            <div class="chips" style="margin-bottom:6px">
              ${staffNames.map((n) => `<button type="button" class="chip" data-who-chip="${esc(n)}">${esc(n)}</button>`).join('')}
            </div>
            <input id="vrbWho" required placeholder="Person name">
          </div>
          <div class="field form-full">
            <label for="vrbWhat">2. What direction was given? *</label>
            <input id="vrbWhat" required placeholder="Short note (use phone mic button for voice typing)">
          </div>
          <div class="field form-full">
            <label>3. Due date (tap a chip or pick)</label>
            <div class="chips" style="align-items:center">
              <button type="button" class="chip seal active" data-due-chip="${todayIso()}">Today</button>
              <button type="button" class="chip seal" data-due-chip="${addDays(1)}">Tomorrow</button>
              <button type="button" class="chip seal" data-due-chip="${addDays(3)}">In 3 days</button>
              <button type="button" class="chip seal" data-due-chip="${addDays(7)}">Next week</button>
              <input id="vrbDue" type="date" value="${todayIso()}" style="width:160px;min-height:34px;padding:4px 8px;border:1px solid var(--line-strong);border-radius:var(--r-pill)">
            </div>
          </div>
          <div class="form-full" style="display:flex;justify-content:flex-end">
            <button type="submit" class="btn btn-seal" id="vrbSaveBtn">Record in 1 tap</button>
          </div>
        </form>
      </section>

      <div class="verbal-list">
        ${list.map((v) => {
          const ov = isOverdue(v.DueDate, v.Status);
          return `<div class="verbal-row${ov ? ' overdue' : ''}${v.Status === 'Done' ? ' done' : ''}">
            <div>
              <strong>${esc(v.WhoName)}</strong> · <span class="mono tiny">Due ${esc(fmtDate(v.DueDate))}</span>
              ${statusBadge(v.Status, ov)}
              <div style="margin-top:3px">${esc(v.What)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${v.Status === 'Open' ? `<button type="button" class="btn btn-secondary btn-xs" data-verbal-draft="${esc(v.DirectionId)}">→ Draft</button><button type="button" class="btn btn-sage btn-xs" data-verbal-done="${esc(v.DirectionId)}">Mark done</button>` : ''}
            </div>
          </div>`;
        }).join('') || '<div class="empty-state">No verbal directions recorded yet.</div>'}
      </div>
    `;

    $('verbalForm').addEventListener('click', (e) => {
      const w = e.target.closest('[data-who-chip]');
      if (w) $('vrbWho').value = w.dataset.whoChip;
      const d = e.target.closest('[data-due-chip]');
      if (d) {
        $('vrbDue').value = d.dataset.dueChip;
        $('verbalForm').querySelectorAll('[data-due-chip]').forEach((b) => b.classList.remove('active'));
        d.classList.add('active');
      }
    });
    $('verbalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('vrbSaveBtn'), async () => {
        const payload = { whoName: $('vrbWho').value.trim(), what: $('vrbWhat').value.trim(), dueDate: $('vrbDue').value || todayIso() };
        try {
          if (IS_DEMO) {
            state.data.verbal.unshift({ DirectionId: 'vrb-' + Date.now(), OfficeId: oid, WhoName: payload.whoName, What: payload.what, DueDate: payload.dueDate, Status: 'Open' });
            persistDemo();
          } else {
            await apiCall('verbal.save', payload);
            await refreshWorkspaceLive();
          }
          renderNav(); renderVerbal();
          toast('Verbal direction recorded.');
        } catch (err) { toast(err.message); }
      });
    });
  }

  /* -------------------- View 6: AI Draft & Coloured Letterhead PDF -------------------- */
  function fmtDateNumeric(iso) {
    const s = String(iso || todayIso()).slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
  }

  function stripDuplicateSubjectLine(bodyText) {
    return normalizeLetterBody(bodyText, '');
  }

  function normalizeLetterBody(bodyText, format) {
    const raw = String(bodyText || '').replace(/\r\n/g, '\n');
    const lines = raw.split('\n');
    const isLetterLike = !format || format === 'Letter' || format === 'D.O. Letter';
    let idx = 0;

    // Strip repeated leading header lines (From/To/Subject/Ref/Salutation) already printed on the letterhead
    while (idx < lines.length && idx < 22) {
      const t = lines[idx].trim();
      if (!t) { idx++; continue; }
      if (/^(?:Subject|Sub\.?)\s*:/i.test(t) || /^Ref(?:erence)?\.?\s*:/i.test(t)) {
        idx++;
        continue;
      }
      if (isLetterLike && /^(?:From|To)\s*[,:]?\s*$/i.test(t)) {
        idx++;
        while (idx < lines.length && lines[idx].trim() && !/^(?:Subject|Sub\.?|Ref\.?|Sir|Madam|Dear|1\.)/i.test(lines[idx].trim())) {
          idx++;
        }
        continue;
      }
      if (isLetterLike && /^(?:Respected\s+)?Sir\s*\/?\s*Madam\s*[,:]?\s*$/i.test(t)) {
        idx++;
        continue;
      }
      if (format === 'D.O. Letter' && /^Dear\s+(?:Shri\/Smt\.?|Sir\/Madam|Shri|Smt\.)[^,\n]*,?\s*$/i.test(t)) {
        idx++;
        continue;
      }
      if ((format === 'Office Memorandum' || format === 'Office Order') && /^(?:OFFICE MEMORANDUM|OFFICE ORDER)\s*$/i.test(t)) {
        idx++;
        continue;
      }
      break;
    }

    let cleaned = lines.slice(idx);
    // Strip trailing repeated closing (Yours faithfully / sincerely) when template renders signature block
    if (format === 'Letter' || format === 'D.O. Letter') {
      while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
      if (cleaned.length && /^Yours\s+(?:faithfully|sincerely)\s*,?\s*$/i.test(cleaned[cleaned.length - 1].trim())) {
        cleaned.pop();
      }
      while (cleaned.length && !cleaned[cleaned.length - 1].trim()) cleaned.pop();
    }
    return cleaned.join('\n').trim();
  }

  function formatLetterBodyHtml(bodyText, format) {
    const clean = normalizeLetterBody(bodyText, format);
    if (!clean) return '';
    // Split on blank lines, or before a numbered paragraph like "\n2. "
    const rawParas = clean
      .split(/\n\s*\n+/)
      .flatMap((blk) => blk.split(/\n(?=\s*\d+[.)]\s+[A-Z])/))
      .map((p) => p.trim())
      .filter(Boolean);

    return rawParas.map((p) => {
      const isShortListLine = format === 'Endorsement' && /^\d+[.)]\s+/.test(p) && p.length < 140;
      const cls = isShortListLine ? 'lh-para-plain' : 'lh-para';
      return `<p class="${cls}">${esc(p)}</p>`;
    }).join('');
  }

  function sampleDraftText(fmt, subj) {
    const map = {
      'Letter': `1. I am directed to invite your attention to the subject cited above and request immediate necessary action in this regard.\n\n2. In view of the above, you are requested to submit the compliance report along with supporting details to this office through DakMitra at the earliest.`,
      'Office Memorandum': `1. The undersigned is directed to state that all concerned officials are requested to review the matter regarding "${subj}" and submit concise comments to this office within the stipulated timeline.\n\n2. All heads of branches/interventions shall ensure strict adherence.`,
      'Office Order': `1. Consequent upon administrative requirements, it is hereby ordered that the work relating to "${subj}" shall be coordinated by the concerned officer/assistant with immediate effect.\n\n2. These orders shall come into force immediately.`,
      'D.O. Letter': `1. I am writing personally regarding "${subj}". Your prompt intervention will help the district office compile verified records on time.\n\n2. I shall be grateful if the required report is shared by return via DakMitra.`,
      'U.O. Note': `1. The file/proposal on the subject noted above is referred for perusal, factual verification, and concurrence of the concerned branch before placing before the competent authority.\n\n2. Early return of the note is requested.`,
      'Endorsement': `Copy forwarded to the under-mentioned offices for information and necessary action with reference to "${subj}":\n\n1. All BPOs & BEEOs, District Chamba (H.P.)\n2. Concerned Intervention Coordinator, DIET Saru.`
    };
    return map[fmt] || map.Letter;
  }

  function getDraftReferenceOptions() {
    const email = String((state.user && state.user.email) || '').trim().toLowerCase();
    const ints = officeInts();
    const myIntIds = new Set(
      ints
        .filter((i) => {
          const coord = String(i.CoordinatorEmail || '').trim().toLowerCase();
          const asst = String(i.AssistantEmail || '').trim().toLowerCase();
          return !!email && (coord === email || asst === email);
        })
        .map((i) => i.InterventionId)
    );

    const mine = [];
    const others = [];

    (state.data.inward || [])
      .filter((r) => r.OfficeId === state.activeOfficeId)
      .forEach((r) => {
        const assigned = String(r.AssignedToEmail || '').trim().toLowerCase();
        const created = String(r.CreatedBy || '').trim().toLowerCase();
        const isRelated = !!email && (
          assigned === email ||
          created === email ||
          (r.InterventionId && myIntIds.has(r.InterventionId))
        );
        const item = {
          key: 'inward:' + r.EntryId,
          kind: 'inward',
          id: r.EntryId,
          numberLabel: r.DiaryNo ? ('Diary ' + r.DiaryNo) : 'Inward',
          letterNo: r.LetterNo || '',
          date: r.ReceivedDate || r.LetterDate || '',
          letterDate: r.LetterDate || '',
          senderName: r.SenderName || '',
          senderOffice: r.SenderOffice || '',
          subject: r.Subject || '',
          interventionId: r.InterventionId || '',
          fileUrl: r.FileUrl || '',
          hasText: String(r.ExtractedText || '').trim().length >= 20,
          hasFile: !!(r.DriveFileId || r.FileUrl),
          excerpt: String(r.ExtractedText || r.Remarks || '').trim().slice(0, 180)
        };
        if (isRelated) mine.push(item);
        else others.push(item);
      });

    (state.data.incomingDispatches || []).forEach((d) => {
      const senderOff = officeById(d.senderOfficeId);
      const senderLabel = d.senderOfficeName || (senderOff ? (senderOff.OfficeName || senderOff.ShortName) : d.senderOfficeId);
      const isRelated = !!(d.interventionId && myIntIds.has(d.interventionId));
      const item = {
        key: 'dispatch:' + d.dispatchId,
        kind: 'dispatch',
        id: d.dispatchId,
        numberLabel: d.dispatchNo ? ('Dispatch ' + d.dispatchNo) : 'Incoming Dispatch',
        letterNo: d.refNo || '',
        date: d.dispatchDate || '',
        letterDate: d.dispatchDate || '',
        senderName: '',
        senderOffice: senderLabel || '',
        subject: d.subject || '',
        interventionId: d.interventionId || '',
        fileUrl: d.pdfUrl || '',
        hasText: String(d.bodyText || d.extractedText || d.summary || '').trim().length >= 20,
        hasFile: !!(d.driveFileId || d.pdfUrl),
        excerpt: String(d.summary || d.bodyText || d.extractedText || '').trim().slice(0, 180)
      };
      if (isRelated) mine.push(item);
      else others.push(item);
    });

    const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
    mine.sort(byDateDesc);
    others.sort(byDateDesc);
    return { mine, others, total: mine.length + others.length };
  }

  function formatRefOptionLabel(item) {
    const sender = item.senderOffice || item.senderName || 'Unknown sender';
    const dt = item.date ? ` (${fmtDate(item.date)})` : '';
    const subj = item.subject ? item.subject.slice(0, 62) + (item.subject.length > 62 ? '…' : '') : '(No subject)';
    return `[${item.numberLabel}] ${subj} — ${sender}${dt}`;
  }

  function buildRefContextString(item) {
    if (!item) return '';
    const parts = [item.numberLabel];
    if (item.letterNo) parts.push('Letter No. ' + item.letterNo);
    if (item.letterDate || item.date) parts.push('dt. ' + fmtDate(item.letterDate || item.date));
    const from = item.senderOffice || item.senderName;
    if (from) parts.push('From: ' + from);
    return parts.join(' | ');
  }

  const RCP_GROUP_LABELS = {
    ALL_BPO: 'All Block Project Officers (BPOs), District Chamba (H.P.)',
    ALL_BEEO: 'All Block Elementary Education Officers (BEEOs), District Chamba (H.P.)'
  };

  const rcpPicker = {
    target: 'to', // 'to' | 'copy'
    selected: new Set(),
    query: '',
    numbered: true
  };

  function cleanRecipientLine(raw) {
    let s = String(raw || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/^\d+\s*[.)]\s*/, '').replace(/^[-•*]\s+/, '').trim();
    s = s.replace(/[;,]+$/, '').trim();
    return (s.length >= 2 && s.length <= 180) ? s : '';
  }

  function parseRecipientLines(text) {
    return String(text || '')
      .split(/\r?\n/)
      .map(cleanRecipientLine)
      .filter((s) => !!s && !/^(to|copy to|endorsement|from):?$/i.test(s));
  }

  function getSavedRecipientDirectory() {
    const seen = new Map();
    const addEntry = (rawName, officeId, isCopyTo, source) => {
      const clean = cleanRecipientLine(rawName);
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.set(key, { name: clean, officeId: officeId || '', isCopyTo: !!isCopyTo, source: source || 'saved' });
    };
    (state.data.recipientDirectory || []).forEach((r) => addEntry(r.name || r.RecipientName, r.officeId || r.RecipientOfficeId, r.isCopyTo, r.source || 'saved'));
    // Also pull from loaded outward recipients so newly dispatched entries appear immediately
    (state.data.outward || []).forEach((o) => {
      (o.recipients || []).forEach((r) => addEntry(r.RecipientName, r.RecipientOfficeId, r.IsCopyTo, 'dispatch'));
    });
    if (IS_DEMO) {
      addEntry('Deputy Director Elementary Education, Chamba', '', true, 'saved');
      addEntry('Principal, DIET Saru', '', true, 'saved');
      addEntry('State Project Director, Samagra Shiksha Shimla', '', false, 'saved');
    }
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  function getAllRecipientBuckets() {
    const offices = state.data.offices || [];
    const bpos = offices.filter((o) => o.OfficeType === 'BPO').map((o) => o.ShortName || o.OfficeName).sort((a, b) => a.localeCompare(b));
    const beeos = offices.filter((o) => o.OfficeType === 'BEEO').map((o) => o.ShortName || o.OfficeName).sort((a, b) => a.localeCompare(b));
    const hq = offices.filter((o) => o.OfficeType === 'District' || o.OfficeType === 'DIET').map((o) => o.ShortName || o.OfficeName);
    const builtInKeys = new Set(
      [RCP_GROUP_LABELS.ALL_BPO, RCP_GROUP_LABELS.ALL_BEEO]
        .concat(bpos, beeos, hq)
        .map((n) => n.toLowerCase())
    );
    const saved = getSavedRecipientDirectory().filter((item) => !builtInKeys.has(item.name.toLowerCase()));
    return { bpos, beeos, hq, saved };
  }

  function formatSelectedRecipients(list, useNumbers) {
    if (!list.length) return '';
    if (list.length === 1 || !useNumbers) return list.join('\n');
    return list.map((name, idx) => `${idx + 1}. ${name}`).join('\n');
  }

  async function saveRecipientsToDirectory(rawNames, isCopyTo) {
    const cleaned = Array.from(new Set(
      (rawNames || []).map(cleanRecipientLine).filter(Boolean)
    ));
    if (!cleaned.length) throw new Error('Enter at least one recipient name to save.');
    if (IS_DEMO) {
      if (!Array.isArray(state.data.recipientDirectory)) state.data.recipientDirectory = [];
      const seen = new Set(getSavedRecipientDirectory().map((x) => x.name.toLowerCase()));
      const added = [];
      cleaned.forEach((name) => {
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        state.data.recipientDirectory.push({ name, officeId: '', isCopyTo: !!isCopyTo, source: 'saved' });
        added.push(name);
      });
      persistDemo();
      return added;
    }
    const res = await apiCall('recipients.save', { names: cleaned, isCopyTo: !!isCopyTo });
    if (res && Array.isArray(res.directory)) {
      state.data.recipientDirectory = res.directory;
    }
    return (res && res.added) || [];
  }

  function syncRecipientGroupFlags(buckets) {
    const allBpoOn = buckets.bpos.length > 0 && buckets.bpos.every((n) => rcpPicker.selected.has(n));
    const allBeeoOn = buckets.beeos.length > 0 && buckets.beeos.every((n) => rcpPicker.selected.has(n));
    if (allBpoOn) rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BPO);
    else rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BPO);
    if (allBeeoOn) rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BEEO);
    else rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BEEO);
  }

  function buildAppliedRecipientLines(buckets) {
    const collapseBpo = buckets.bpos.length > 0 && buckets.bpos.every((n) => rcpPicker.selected.has(n));
    const collapseBeeo = buckets.beeos.length > 0 && buckets.beeos.every((n) => rcpPicker.selected.has(n));
    const bpoSet = new Set(buckets.bpos);
    const beeoSet = new Set(buckets.beeos);
    const out = [];
    const seen = new Set();
    const pushUnique = (name) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      out.push(name);
    };
    if (collapseBpo) pushUnique(RCP_GROUP_LABELS.ALL_BPO);
    if (collapseBeeo) pushUnique(RCP_GROUP_LABELS.ALL_BEEO);
    rcpPicker.selected.forEach((name) => {
      if (name === RCP_GROUP_LABELS.ALL_BPO || name === RCP_GROUP_LABELS.ALL_BEEO) return;
      if (collapseBpo && bpoSet.has(name)) return;
      if (collapseBeeo && beeoSet.has(name)) return;
      pushUnique(name);
    });
    return out;
  }

  function renderRecipientPicker() {
    const buckets = getAllRecipientBuckets();
    const q = rcpPicker.query.trim().toLowerCase();
    const match = (s) => !q || String(s).toLowerCase().includes(q);
    const hasAllBpo = buckets.bpos.length > 0 && buckets.bpos.every((n) => rcpPicker.selected.has(n));
    const hasAllBeeo = buckets.beeos.length > 0 && buckets.beeos.every((n) => rcpPicker.selected.has(n));
    const allHqOn = buckets.hq.length > 0 && buckets.hq.every((n) => rcpPicker.selected.has(n));

    $('rcpModalTitle').textContent = rcpPicker.target === 'copy'
      ? 'Select Copy to Recipients (Endorsement)'
      : 'Select Addressee (To) Recipients';
    $('rcpNumberedChk').checked = rcpPicker.numbered;

    $('rcpQuickGroups').innerHTML = `
      <button type="button" class="chip${hasAllBpo ? ' active' : ''}" data-rcp-grp="ALL_BPO">All BPOs</button>
      <button type="button" class="chip${hasAllBeeo ? ' active' : ''}" data-rcp-grp="ALL_BEEO">All BEEOs</button>
      <button type="button" class="chip${(hasAllBpo && hasAllBeeo) ? ' active' : ''}" data-rcp-grp="BOTH">All BPOs &amp; BEEOs</button>
      ${buckets.hq.length ? `<button type="button" class="chip${allHqOn ? ' active' : ''}" data-rcp-grp="HQ">District HQ (DPO &amp; DIET)</button>` : ''}
    `;

    const renderSection = (title, items) => {
      const visible = items.filter(match);
      if (!visible.length) return '';
      return `
        <div class="rcp-section">
          <div class="rcp-section-title">${esc(title)} (${visible.length})</div>
          <div class="rcp-grid">
            ${visible.map((name) => `
              <label class="rcp-item">
                <input type="checkbox" data-rcp-name="${esc(name)}"${rcpPicker.selected.has(name) ? ' checked' : ''}>
                <span>${esc(name)}</span>
              </label>
            `).join('')}
          </div>
        </div>
      `;
    };

    const customSelected = Array.from(rcpPicker.selected).filter((n) => {
      const all = [RCP_GROUP_LABELS.ALL_BPO, RCP_GROUP_LABELS.ALL_BEEO]
        .concat(buckets.bpos, buckets.beeos, buckets.hq, buckets.saved.map((x) => x.name));
      return !all.includes(n);
    });

    const html = [
      renderSection('Quick Groups', [RCP_GROUP_LABELS.ALL_BPO, RCP_GROUP_LABELS.ALL_BEEO]),
      renderSection('District HQ Offices', buckets.hq),
      renderSection(`BPO Offices (${buckets.bpos.length} Blocks)`, buckets.bpos),
      renderSection(`BEEO Offices (${buckets.beeos.length} Blocks)`, buckets.beeos),
      renderSection('Saved & Past Recipients (DispatchRecipients)', buckets.saved.map((x) => x.name).concat(customSelected))
    ].filter(Boolean).join('');

    const listEl = $('rcpListBody');
    const prevScroll = listEl ? listEl.scrollTop : 0;
    listEl.innerHTML = html || '<p class="small muted" style="margin:10px 0">No matching recipients. Add a new recipient below.</p>';
    listEl.scrollTop = prevScroll;

    const officeCount = Array.from(rcpPicker.selected).filter(
      (n) => n !== RCP_GROUP_LABELS.ALL_BPO && n !== RCP_GROUP_LABELS.ALL_BEEO
    ).length;
    const appliedLines = buildAppliedRecipientLines(buckets);
    $('rcpCountText').textContent = (hasAllBpo || hasAllBeeo)
      ? `${appliedLines.length} line${appliedLines.length === 1 ? '' : 's'} (${officeCount} selected)`
      : `${officeCount} selected`;
    $('rcpApplyBtn').textContent = rcpPicker.target === 'copy' ? 'Apply to Copy to' : 'Apply to Addressee (To)';
  }

  function openRecipientPicker(target) {
    rcpPicker.target = target === 'copy' ? 'copy' : 'to';
    rcpPicker.query = '';
    const buckets = getAllRecipientBuckets();
    const currentText = rcpPicker.target === 'copy' ? state.draftForm.copyToText : state.draftForm.addresseeText;
    const existingLines = parseRecipientLines(currentText);
    rcpPicker.selected = new Set(existingLines);
    if (rcpPicker.selected.has(RCP_GROUP_LABELS.ALL_BPO)) {
      buckets.bpos.forEach((n) => rcpPicker.selected.add(n));
    }
    if (rcpPicker.selected.has(RCP_GROUP_LABELS.ALL_BEEO)) {
      buckets.beeos.forEach((n) => rcpPicker.selected.add(n));
    }
    syncRecipientGroupFlags(buckets);
    rcpPicker.numbered = rcpPicker.target === 'copy' || existingLines.length > 1;
    $('rcpSearchInput').value = '';
    $('rcpNewInput').value = '';
    renderRecipientPicker();
    $('rcpModal').hidden = false;
    $('rcpSearchInput').focus();
  }

  function renderDraft() {
    const off = activeOffice();
    const df = state.draftForm;
    if (!df.signatoryName && state.user) {
      df.signatoryName = state.user.fullName;
      df.signatoryDesignation = off.LetterheadTitle.replace(/^Office of the\s+/i, '');
    }

    const refOpts = getDraftReferenceOptions();
    const selectedKey = df.linkedInwardId
      ? ('inward:' + df.linkedInwardId)
      : (df.linkedDispatchId ? ('dispatch:' + df.linkedDispatchId) : '');
    const allItems = refOpts.mine.concat(refOpts.others);
    const selectedItem = selectedKey ? allItems.find((x) => x.key === selectedKey) || null : null;
    const autoFallbackAll = refOpts.mine.length === 0 && refOpts.others.length > 0;
    const showOthers = df.showAllOfficeLetters || autoFallbackAll || (selectedItem && refOpts.others.some((x) => x.key === selectedItem.key));
    const hasAnyRef = !!(selectedItem || df.refFile);
    const refFileSize = df.refFile && df.refFile.size ? ` (${Math.max(1, Math.round(df.refFile.size / 1024))} KB)` : '';

    const selectHtml = `
      <option value="">-- None (draft from scratch) --</option>
      ${refOpts.mine.length ? `<optgroup label="My letters &amp; coordinator interventions (${refOpts.mine.length})">${refOpts.mine.map((item) => `<option value="${esc(item.key)}"${selectedKey === item.key ? ' selected' : ''}>${esc(formatRefOptionLabel(item))}</option>`).join('')}</optgroup>` : ''}
      ${showOthers && refOpts.others.length ? `<optgroup label="${autoFallbackAll ? 'Office received letters (none assigned to you yet)' : 'Other office received letters'} (${refOpts.others.length})">${refOpts.others.map((item) => `<option value="${esc(item.key)}"${selectedKey === item.key ? ' selected' : ''}>${esc(formatRefOptionLabel(item))}</option>`).join('')}</optgroup>` : ''}
    `;

    $('mainContent').innerHTML = `
      <div class="view-head no-print">
        <div>
          <h1>AI Draft &amp; Letterhead Studio</h1>
          <p>Choose a received letter or upload a file to draft an AI reply in any of the 6 HP Office Manual formats. Every draft requires human approval before dispatching or exporting PDF.</p>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-sage btn-sm" id="approveDraftBtn">✓ Approve Draft</button>
          ${df.status === 'Approved' ? '<button type="button" class="btn btn-secondary btn-sm" id="dispatchDraftBtn">→ Dispatch Approved</button>' : ''}
          <button type="button" class="btn btn-seal btn-sm" id="printPdfBtn">⎙ Print / Save PDF</button>
        </div>
      </div>

      <div class="two-col">
        <section class="panel no-print">
          <div class="ref-picker-box">
            <div class="ref-picker-head">
              <label for="dfRefSelect">Reply to / Reference letter</label>
              ${refOpts.others.length && !autoFallbackAll ? `<label class="ref-toggle"><input type="checkbox" id="dfShowAllRef"${df.showAllOfficeLetters ? ' checked' : ''}> Show all office letters (${refOpts.total})</label>` : ''}
            </div>
            <select id="dfRefSelect" aria-label="Choose a received letter">${selectHtml}</select>
            ${refOpts.total === 0 ? '<p class="tiny muted" style="margin:6px 0 0">No received letters logged for this office yet — you can upload a file below.</p>' : ''}

            <div class="ref-upload-row">
              <label class="btn btn-secondary btn-sm ref-file-label" for="dfRefFile">${icon('paperclip', 'sm')} Upload letter / file</label>
              <input id="dfRefFile" type="file" accept=".pdf,image/jpeg,image/png,image/webp,text/plain" hidden>
              <button type="button" class="btn btn-seal btn-sm" id="dfReplyFillBtn"${hasAnyRef ? '' : ' disabled'} title="Use AI to fill Subject, Ref., Intervention, and Addressee (To)">↩ Reply</button>
            </div>
            <div class="tiny muted" style="margin-top:6px">
              ${df.refFile
                ? `<span class="ref-file-chip" title="${esc(df.refFile.name)}"><span>${esc(df.refFile.name + refFileSize)}</span><button type="button" id="dfClearFileBtn" aria-label="Remove uploaded file">✕</button></span>`
                : 'Choose <strong>either</strong> a letter above <strong>or</strong> upload a file (PDF, JPG, PNG, WebP, TXT · max 10 MB), then tap <strong>Reply</strong>.'}
            </div>

            ${selectedItem ? `
              <div class="ref-meta-card">
                <div><strong>${esc(selectedItem.numberLabel)}</strong>${selectedItem.letterNo ? ' · Letter No. ' + esc(selectedItem.letterNo) : ''}${selectedItem.date ? ' · ' + esc(fmtDate(selectedItem.date)) : ''}</div>
                <div>${esc(selectedItem.subject || '(No subject)')}</div>
                <div class="tiny muted">From: ${esc([selectedItem.senderName, selectedItem.senderOffice].filter(Boolean).join(', ') || 'Unknown')}${selectedItem.interventionId ? ' · ' + esc(intName(selectedItem.interventionId) || selectedItem.interventionId) : ''}</div>
                <div class="ref-meta-actions">
                  ${selectedItem.hasText
                    ? '<span class="badge b-sage">OCR / text ready for AI</span>'
                    : (selectedItem.hasFile ? '<span class="badge b-info">AI will read attached scan</span>' : '<span class="badge b-neutral">Metadata only</span>')}
                  ${safeUrl(selectedItem.fileUrl) && selectedItem.fileUrl !== '#demo-preview' ? `<a class="tiny" href="${esc(safeUrl(selectedItem.fileUrl))}" target="_blank" rel="noopener">Open scan ↗</a>` : ''}
                  <button type="button" class="btn btn-ghost btn-sm" id="dfClearRefBtn" style="padding:2px 8px;font-size:11.5px;margin-left:auto">Clear</button>
                </div>
              </div>
            ` : ''}
          </div>

          <div class="field" style="margin-bottom:10px">
            <label>Official Manual Format</label>
            <div class="chips" id="fmtChips">
              ${FORMATS.map((f) => `<button type="button" class="chip${df.format === f ? ' active' : ''}" data-fmt="${esc(f)}">${esc(f)}</button>`).join('')}
            </div>
          </div>
          <div class="field" style="margin-bottom:10px">
            <label for="dfSubj">Subject${hasAnyRef ? ' <span class="tiny muted">(optional — AI can fill from reference)</span>' : ''}</label>
            <input id="dfSubj" value="${esc(df.subject)}" placeholder="e.g. Nomination of Teachers for One-day Training">
          </div>
          <div class="field" style="margin-bottom:10px">
            <label for="dfRef">Ref.: <span class="tiny muted">(optional — auto-filled from selected letter)</span></label>
            <input id="dfRef" value="${esc(df.refContext)}" placeholder="e.g. Letter No. HPSES(HQ)-... dated 22-12-2026">
          </div>
          <div class="field" style="margin-bottom:10px">
            <label for="dfInt">Intervention</label>
            <select id="dfInt"><option value="">General</option>${officeInts().map((i) => `<option value="${esc(i.InterventionId)}"${df.interventionId === i.InterventionId ? ' selected' : ''}>${esc(i.Name)}</option>`).join('')}</select>
          </div>
          <div class="field" style="margin-bottom:10px">
            <div class="field-head">
              <label for="dfAddr">Addressee (To)</label>
              <div class="field-head-actions">
                <button type="button" class="btn btn-secondary btn-xs" id="pickToBtn">${icon('list', 'sm')} Select recipients</button>
                <button type="button" class="btn btn-ghost btn-xs" id="saveToBtn" title="Save new lines in this box to DispatchRecipients">+ Save new</button>
              </div>
            </div>
            <textarea id="dfAddr" style="min-height:66px" placeholder="Type recipient(s) or click Select recipients">${esc(df.addresseeText)}</textarea>
          </div>
          <div class="field" style="margin-bottom:10px">
            <label for="dfPoints">Instructions / key points for AI ${hasAnyRef ? 'reply' : 'draft'}</label>
            <input id="dfPoints" value="${esc(df.keyPoints)}" placeholder="e.g. Agree and send compliance by Friday (AI will never invent amounts or dates)">
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="genDraftBtn" style="margin-bottom:12px">✦ Generate ${hasAnyRef ? ('AI ' + esc(df.format) + ' reply') : (esc(df.format) + ' draft')}</button>
          <div class="field" style="margin-bottom:10px">
            <label for="dfBody">Editable body (human review)</label>
            <textarea id="dfBody" style="min-height:165px">${esc(df.bodyText || sampleDraftText(df.format, df.subject || 'Subject line'))}</textarea>
          </div>
          <div class="field" style="margin-bottom:10px">
            <label for="dfEncl">Encl.-1: <span class="tiny muted">(optional enclosure note)</span></label>
            <input id="dfEncl" value="${esc(df.enclosures)}" placeholder="e.g. Copy of the letter No. HPSES(HQ)-...">
          </div>
          <div class="field">
            <div class="field-head">
              <label for="dfCopy">Copy to (Endorsement / Distribution)</label>
              <div class="field-head-actions">
                <button type="button" class="btn btn-secondary btn-xs" id="pickCopyBtn">☰ Select recipients</button>
                <button type="button" class="btn btn-ghost btn-xs" id="saveCopyBtn" title="Save new lines in this box to DispatchRecipients">+ Save new</button>
              </div>
            </div>
            <textarea id="dfCopy" style="min-height:62px" placeholder="Optional — type or click Select recipients">${esc(df.copyToText)}</textarea>
          </div>
        </section>

        <section>
          <div class="letterhead-paper" style="--lh-primary:${esc(off.PrimaryColor)};--lh-accent:${esc(off.AccentColor)}">
            ${safeAssetUrl(off.LetterheadUrl) ? `<img class="lh-banner-img" src="${esc(safeAssetUrl(off.LetterheadUrl))}" alt="${esc(off.ShortName)} letterhead">` : `
            <div class="lh-header">
              ${safeAssetUrl(off.LogoUrl) ? `<img class="lh-logo" src="${esc(safeAssetUrl(off.LogoUrl))}" alt="${esc(off.ShortName)} logo">` : ''}
              <div class="lh-head-text">
                <p class="lh-title">${esc(off.LetterheadTitle)}</p>
                ${off.LetterheadSubtitle ? `<p class="lh-sub">${esc(off.LetterheadSubtitle)}</p>` : ''}
                ${off.Address ? `<p class="lh-sub" style="font-weight:500">${esc(off.Address)}</p>` : ''}
                ${(off.Email || off.Phone) ? `<p class="lh-contact">${off.Email ? `<span class="lh-contact-item">✉ ${esc(off.Email)}</span>` : ''}${off.Phone ? `<span class="lh-contact-item">☎ ${esc(off.Phone)}</span>` : ''}</p>` : ''}
              </div>
            </div>`}
            <div class="lh-accent-bar"></div>
            <div class="lh-meta">
              <span>No. ${esc(off.Code)}-__________</span>
              <span>Date: ${esc(fmtDateNumeric(todayIso()))}</span>
            </div>
            ${df.format !== 'Letter' ? `<div class="lh-format">${esc(df.format)}</div>` : ''}
            ${(df.format === 'Letter' || df.format === 'D.O. Letter' || df.addresseeText.trim()) ? `
              <div class="lh-to" id="pvToWrap"${df.addresseeText.trim() ? '' : ' hidden'}>
                <div>To,</div>
                <div class="lh-to-lines" id="pvTo">${esc(df.addresseeText)}</div>
              </div>
            ` : ''}
            <div class="lh-pair lh-pair-subj">
              <span class="lh-pair-label">Subject:</span>
              <span class="lh-pair-val" id="pvSubj">${esc(df.subject || '(Enter subject)')}</span>
            </div>
            <div class="lh-pair" id="pvRefWrap"${df.refContext.trim() ? '' : ' hidden'}>
              <span class="lh-pair-label">Ref.:</span>
              <span class="lh-pair-val" id="pvRef">${esc(df.refContext)}</span>
            </div>
            ${(df.format === 'Letter' || df.format === 'D.O. Letter') ? `<div class="lh-salut">${df.format === 'D.O. Letter' ? 'Dear Shri/Smt.,' : 'Sir/Madam,'}</div>` : ''}
            <div class="lh-body" id="pvBody">${formatLetterBodyHtml(df.bodyText || sampleDraftText(df.format, df.subject || 'Subject line'), df.format)}</div>
            <div class="lh-sig">
              ${(df.format === 'Letter' || df.format === 'D.O. Letter') ? `<p class="lh-sig-closing">${df.format === 'D.O. Letter' ? 'Yours sincerely,' : 'Yours faithfully,'}</p>` : '<p class="lh-sig-closing">&nbsp;</p>'}
              <p class="lh-sig-block">
                ${(df.signatoryName && df.signatoryName !== 'System Administrator') ? `<strong>${esc(df.signatoryName)}</strong><br>` : ''}
                ${esc(df.signatoryDesignation || off.ShortName)}<br>
                ${esc(off.Address || off.ShortName)}
              </p>
            </div>
            <div class="lh-pair lh-encl" id="pvEnclWrap"${df.enclosures.trim() ? '' : ' hidden'}>
              <span class="lh-pair-label">Encl.-1:</span>
              <span class="lh-pair-val" id="pvEncl">${esc(df.enclosures)}</span>
            </div>
            <div class="lh-copy" id="pvCopyWrap"${df.copyToText.trim() ? '' : ' hidden'}><strong>Copy to:</strong>\n<span id="pvCopy">${esc(df.copyToText)}</span></div>
          </div>
        </section>
      </div>
    `;

    $('dfRefSelect').addEventListener('change', (e) => {
      const val = e.target.value;
      df.draftId = '';
      df.status = '';
      if (!val) {
        df.linkedInwardId = '';
        df.linkedDispatchId = '';
        renderDraft();
        return;
      }
      const chosen = allItems.find((x) => x.key === val);
      if (!chosen) return;
      const hadFile = !!df.refFile;
      df.refFile = null; // Either dropdown letter OR uploaded file
      df.linkedInwardId = chosen.kind === 'inward' ? chosen.id : '';
      df.linkedDispatchId = chosen.kind === 'dispatch' ? chosen.id : '';
      renderDraft();
      toast(hadFile
        ? `Selected ${chosen.numberLabel} (cleared uploaded file). Tap Reply to auto-fill details with AI.`
        : `Selected ${chosen.numberLabel}. Tap Reply to auto-fill Subject, Ref., Intervention, and To.`);
    });

    if ($('dfShowAllRef')) {
      $('dfShowAllRef').addEventListener('change', (e) => {
        df.showAllOfficeLetters = e.target.checked;
        renderDraft();
      });
    }

    $('dfRefFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const read = await readFileAsBase64(file);
        const ext = String(file.name || '').toLowerCase();
        const inferredMime = read.mimeType && read.mimeType !== 'application/octet-stream'
          ? read.mimeType
          : (ext.endsWith('.pdf') ? 'application/pdf' : ext.endsWith('.txt') ? 'text/plain' : 'image/jpeg');
        const hadDropdown = !!(df.linkedInwardId || df.linkedDispatchId);
        df.linkedInwardId = ''; // Either dropdown letter OR uploaded file
        df.linkedDispatchId = '';
        df.refFile = { name: read.name, mimeType: inferredMime, base64: read.base64, size: file.size };
        df.draftId = '';
        df.status = '';
        renderDraft();
        toast(hadDropdown
          ? `Attached "${read.name}" (cleared selected letter). Tap Reply to auto-fill details with AI.`
          : `Attached "${read.name}". Tap Reply to auto-fill Subject, Ref., Intervention, and To.`);
      } catch (err) {
        toast(err.message);
      }
    });

    if ($('dfReplyFillBtn')) {
      $('dfReplyFillBtn').addEventListener('click', () => withBusy($('dfReplyFillBtn'), async () => {
        if (!selectedItem && !df.refFile) {
          toast('Choose a received letter from the dropdown or upload a file first.');
          return;
        }
        try {
          if (IS_DEMO) {
            const filled = [];
            if (selectedItem) {
              if (selectedItem.subject) { df.subject = 'Reply to: ' + selectedItem.subject; filled.push('Subject'); }
              const refStr = buildRefContextString(selectedItem);
              if (refStr) { df.refContext = refStr; filled.push('Ref.'); }
              if (selectedItem.interventionId) { df.interventionId = selectedItem.interventionId; filled.push('Intervention'); }
              const toStr = [selectedItem.senderName, selectedItem.senderOffice].filter(Boolean).join('\n');
              if (toStr) { df.addresseeText = toStr; filled.push('Addressee'); }
            } else if (df.refFile) {
              const stem = df.refFile.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
              df.subject = 'Reply to: ' + (stem || 'Attached letter');
              df.refContext = 'Uploaded file: ' + df.refFile.name;
              filled.push('Subject', 'Ref.');
            }
            renderDraft();
            toast(`Demo filled: ${filled.join(', ')}. Review and click Generate when ready.`);
            return;
          }
          const res = await apiCall('ai.analyzeReplyRef', {
            linkedInwardId: df.refFile ? '' : df.linkedInwardId,
            linkedDispatchId: df.refFile ? '' : df.linkedDispatchId,
            refFile: df.refFile ? {
              name: df.refFile.name,
              mimeType: df.refFile.mimeType,
              base64: df.refFile.base64
            } : null
          });
          const filled = [];
          if (res.subject) { df.subject = res.subject; filled.push('Subject'); }
          if (res.refContext) { df.refContext = res.refContext; filled.push('Ref.'); }
          if (res.interventionId) { df.interventionId = res.interventionId; filled.push('Intervention'); }
          if (res.addresseeText) { df.addresseeText = res.addresseeText; filled.push('Addressee'); }
          renderDraft();
          toast(filled.length
            ? `AI filled: ${filled.join(', ')}. Review before generating.`
            : 'Could not extract reply fields — please fill them manually.');
        } catch (err) {
          toast(err.message);
        }
      }));
    }

    if ($('dfClearFileBtn')) {
      $('dfClearFileBtn').addEventListener('click', () => {
        df.refFile = null;
        renderDraft();
      });
    }

    if ($('dfClearRefBtn')) {
      $('dfClearRefBtn').addEventListener('click', () => {
        df.linkedInwardId = '';
        df.linkedDispatchId = '';
        df.refContext = '';
        renderDraft();
      });
    }

    $('fmtChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fmt]');
      if (!b) return;
      df.format = b.dataset.fmt;
      df.status = '';
      df.bodyText = sampleDraftText(df.format, df.subject || 'Subject line', df.addresseeText);
      renderDraft();
    });
    $('pickToBtn').addEventListener('click', () => openRecipientPicker('to'));
    $('pickCopyBtn').addEventListener('click', () => openRecipientPicker('copy'));
    $('saveToBtn').addEventListener('click', () => withBusy($('saveToBtn'), async () => {
      try {
        const added = await saveRecipientsToDirectory(parseRecipientLines($('dfAddr').value), false);
        toast(added.length ? `Saved ${added.length} new recipient(s) to DispatchRecipients.` : 'All listed recipients are already saved.');
      } catch (err) { toast(err.message); }
    }));
    $('saveCopyBtn').addEventListener('click', () => withBusy($('saveCopyBtn'), async () => {
      try {
        const added = await saveRecipientsToDirectory(parseRecipientLines($('dfCopy').value), true);
        toast(added.length ? `Saved ${added.length} new Copy-to recipient(s) to DispatchRecipients.` : 'All listed recipients are already saved.');
      } catch (err) { toast(err.message); }
    }));

    const syncPreview = () => {
      df.subject = $('dfSubj').value;
      df.refContext = $('dfRef').value;
      df.interventionId = $('dfInt').value;
      df.addresseeText = $('dfAddr').value;
      df.keyPoints = $('dfPoints').value;
      df.bodyText = $('dfBody').value;
      df.enclosures = $('dfEncl').value;
      df.copyToText = $('dfCopy').value;
      $('pvSubj').textContent = df.subject || '(Enter subject)';
      if ($('pvRef')) $('pvRef').textContent = df.refContext;
      if ($('pvRefWrap')) $('pvRefWrap').hidden = !df.refContext.trim();
      if ($('pvTo')) $('pvTo').textContent = df.addresseeText;
      if ($('pvToWrap')) $('pvToWrap').hidden = !df.addresseeText.trim();
      $('pvBody').innerHTML = formatLetterBodyHtml(df.bodyText || sampleDraftText(df.format, df.subject || 'Subject line'), df.format);
      if ($('pvEncl')) $('pvEncl').textContent = df.enclosures;
      if ($('pvEnclWrap')) $('pvEnclWrap').hidden = !df.enclosures.trim();
      if ($('pvCopy')) $('pvCopy').textContent = df.copyToText;
      if ($('pvCopyWrap')) $('pvCopyWrap').hidden = !df.copyToText.trim();
    };
    ['dfSubj', 'dfRef', 'dfInt', 'dfAddr', 'dfPoints', 'dfBody', 'dfEncl', 'dfCopy'].forEach((id) => $(id).addEventListener('input', syncPreview));

    $('genDraftBtn').addEventListener('click', () => withBusy($('genDraftBtn'), async () => {
      try {
        if (!df.subject.trim() && !selectedItem && !df.refFile) {
          throw new Error('Enter a subject, choose a received letter, or upload a file first.');
        }
        if (IS_DEMO) {
          if (!df.subject.trim()) {
            df.subject = selectedItem && selectedItem.subject
              ? ('Reply to: ' + selectedItem.subject)
              : (df.refFile ? ('Reply to: ' + df.refFile.name.replace(/\.[^.]+$/, '')) : 'Official Reply');
          }
          if (selectedItem && !df.refContext.trim()) {
            df.refContext = buildRefContextString(selectedItem);
          }
          df.bodyText = sampleDraftText(df.format, df.subject) +
            (df.keyPoints ? `\n\n3. ${df.keyPoints}` : '') +
            (selectedItem && selectedItem.excerpt ? `\n\n[Demo context read from letter: "${selectedItem.excerpt}"]` : '');
          df.draftId = 'dft-' + Date.now();
          df.status = 'Pending Approval';
        } else {
          const saved = await apiCall('ai.draft', {
            format: df.format,
            subject: df.subject,
            interventionId: df.interventionId,
            addresseeText: df.addresseeText,
            copyToText: df.copyToText,
            keyPoints: df.keyPoints,
            signatoryName: df.signatoryName,
            signatoryDesignation: df.signatoryDesignation,
            linkedInwardId: df.linkedInwardId,
            linkedDispatchId: df.linkedDispatchId,
            refContext: df.refContext,
            enclosures: df.enclosures,
            refFile: df.refFile ? {
              name: df.refFile.name,
              mimeType: df.refFile.mimeType,
              base64: df.refFile.base64
            } : null
          });
          df.draftId = saved.DraftId;
          df.subject = saved.Subject || df.subject;
          df.addresseeText = saved.AddresseeText || df.addresseeText;
          df.interventionId = saved.InterventionId || df.interventionId;
          df.refContext = saved.RefContext || df.refContext;
          df.bodyText = normalizeLetterBody(saved.BodyText, df.format);
          df.status = saved.Status;
        }
        renderDraft();
        toast(`Generated ${df.format} ${hasAnyRef ? 'reply' : 'draft'} — review carefully before approving.`);
      } catch (err) { toast(err.message); }
    }));

    $('approveDraftBtn').addEventListener('click', () => withBusy($('approveDraftBtn'), async () => {
      try {
        if (IS_DEMO) {
          const id = df.draftId || ('dft-' + Date.now());
          df.draftId = id;
          df.status = 'Approved';
          state.data.drafts.unshift({
            DraftId: id, OfficeId: state.activeOfficeId, Format: df.format,
            LinkedInwardId: df.linkedInwardId || df.linkedDispatchId || '',
            Subject: df.subject || 'Untitled draft', BodyText: df.bodyText,
            Status: 'Approved', ApprovedBy: state.user.email, ApprovedAt: todayIso()
          });
          persistDemo();
        } else {
          let id = df.draftId;
          if (!id) {
            const created = await apiCall('ai.draft', {
              format: df.format,
              subject: df.subject || 'Untitled draft',
              interventionId: df.interventionId,
              addresseeText: df.addresseeText,
              copyToText: df.copyToText,
              keyPoints: df.keyPoints,
              linkedInwardId: df.linkedInwardId,
              linkedDispatchId: df.linkedDispatchId,
              refContext: df.refContext,
              enclosures: df.enclosures,
              refFile: df.refFile ? {
                name: df.refFile.name,
                mimeType: df.refFile.mimeType,
                base64: df.refFile.base64
              } : null
            });
            id = created.DraftId;
          }
          const approved = await apiCall('draft.approve', {
            draftId: id, subject: df.subject, addresseeText: df.addresseeText,
            copyToText: df.copyToText, bodyText: normalizeLetterBody(df.bodyText, df.format),
            refContext: df.refContext, enclosures: df.enclosures,
            signatoryName: df.signatoryName, signatoryDesignation: df.signatoryDesignation
          });
          df.draftId = approved.DraftId;
          df.status = 'Approved';
          await refreshWorkspaceLive();
        }
        renderNav(); renderDraft();
        toast('Draft approved. Ready to dispatch or print PDF.');
      } catch (err) { toast(err.message); }
    }));

    if ($('dispatchDraftBtn')) {
      $('dispatchDraftBtn').addEventListener('click', () => {
        state.outwardPrefill = {
          draftId: df.draftId, subject: df.subject, format: df.format,
          interventionId: df.interventionId, bodyText: df.bodyText,
          addresseeText: df.addresseeText, copyToText: df.copyToText
        };
        state.view = 'outward';
        renderAll();
      });
    }
    $('printPdfBtn').addEventListener('click', () => window.print());
  }

  /* -------------------- View 7: Search Scans & Archive -------------------- */
  let searchDebounce = null;
  function computeLocalSearchResults() {
    const sq = state.searchQuery;
    const terms = sq.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const results = [];
    const scopeInward = state.user ? (state.data.inward || []).filter((r) => r.OfficeId === state.activeOfficeId) : (state.data.inward || []).filter((r) => r.Visibility === 'Public');
    const scopeOutward = state.user ? (state.data.outward || []).filter((r) => r.OfficeId === state.activeOfficeId) : (state.data.outward || []).filter((r) => r.Visibility === 'Public');

    if (!sq.recordType || sq.recordType === 'inward') {
      scopeInward.forEach((r) => {
        if (sq.from && r.ReceivedDate < sq.from) return;
        if (sq.to && r.ReceivedDate > sq.to) return;
        if (sq.interventionId && r.InterventionId !== sq.interventionId) return;
        const hay = [r.DiaryNo, r.LetterNo, r.SenderOffice, r.Subject, intName(r.InterventionId), r.ExtractedText].join(' ').toLowerCase();
        if (terms.length && !terms.every((t) => hay.includes(t))) return;
        results.push({ type: 'Inward', number: r.DiaryNo, date: r.ReceivedDate, party: r.SenderOffice, subject: r.Subject, int: intName(r.InterventionId), text: r.ExtractedText || r.Remarks });
      });
    }
    if (!sq.recordType || sq.recordType === 'outward') {
      scopeOutward.forEach((r) => {
        if (sq.from && r.DispatchDate < sq.from) return;
        if (sq.to && r.DispatchDate > sq.to) return;
        if (sq.interventionId && r.InterventionId !== sq.interventionId) return;
        const hay = [r.DispatchNo, r.RefNo, r.Format, r.Subject, intName(r.InterventionId), r.BodyText, r.Summary].join(' ').toLowerCase();
        if (terms.length && !terms.every((t) => hay.includes(t))) return;
        results.push({ type: 'Outward', number: r.DispatchNo, date: r.DispatchDate, party: r.Format, subject: r.Subject, int: intName(r.InterventionId), text: r.BodyText || r.Summary });
      });
    }
    return results;
  }

  function renderSearch() {
    const sq = state.searchQuery;
    const terms = sq.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const results = (!IS_DEMO && state.user && Array.isArray(state.searchResultsLive))
      ? state.searchResultsLive.map((h) => ({ type: h.type === 'inward' ? 'Inward' : 'Outward', number: h.number, date: h.date, party: h.party, subject: h.subject, int: h.intervention, text: h.snippet }))
      : computeLocalSearchResults();
    const intOptions = state.user ? officeInts() : (state.data.interventions || []);

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Search Numbers, Subjects &amp; Scanned Text</h1>
          <p>Instant full-text search across English &amp; Hindi OCR text from scanned letters (try <em>"UPS"</em>, <em>"निपुण"</em>, or <em>"OUT-2026-309"</em>).</p>
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-row">
          <div class="search-input-wrap">
            <span class="search-icon">⌕</span>
            <input id="arcQ" type="search" value="${esc(sq.q)}" placeholder="Search number, subject, sender, or scan text…">
          </div>
          <select id="arcType" class="filter-select" aria-label="Register type"><option value="">All registers</option><option value="inward"${sq.recordType === 'inward' ? ' selected' : ''}>Inward only</option><option value="outward"${sq.recordType === 'outward' ? ' selected' : ''}>Outward only</option></select>
          <select id="arcInt" class="filter-select" aria-label="Filter by intervention">
            <option value="">All interventions</option>
            ${intOptions.map((i) => `<option value="${esc(i.InterventionId)}"${sq.interventionId === i.InterventionId ? ' selected' : ''}>${esc(i.Name)}</option>`).join('')}
          </select>
          <input id="arcFrom" type="date" class="filter-select" value="${esc(sq.from)}" aria-label="From date">
          <input id="arcTo" type="date" class="filter-select" value="${esc(sq.to)}" aria-label="To date">
        </div>
        <div class="tiny muted">${results.length} matching record${results.length === 1 ? '' : 's'}</div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px">
        ${results.map((r) => `
          <article class="doc-card">
            <div class="doc-card-top">
              <div><span class="serial-stamp">${esc(r.number)}</span> <span class="badge ${r.type === 'Inward' ? 'b-info' : 'b-sage'}">${esc(r.type)}</span></div>
              <span class="mono tiny muted">${esc(fmtDate(r.date))}</span>
            </div>
            <h3>${highlightSnippet(r.subject, terms)}</h3>
            <div class="doc-meta"><span>${esc(r.party)}</span>${r.int ? `<span>· ${esc(r.int)}</span>` : ''}</div>
            ${r.text ? `<div class="snippet">${highlightSnippet(buildSnippet(r.text, terms), terms)}</div>` : ''}
          </article>`).join('') || '<div class="empty-state">No records matched your search query.</div>'}
      </div>
    `;

    const triggerSearch = () => {
      if (IS_DEMO || !state.user) { renderSearch(); return; }
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(async () => {
        try {
          state.searchResultsLive = await apiCall('search.archive', state.searchQuery);
          if (state.view === 'search') renderSearch();
        } catch (err) { toast(err.message); }
      }, 250);
    };
    $('arcQ').addEventListener('input', (e) => { sq.q = e.target.value; triggerSearch(); });
    $('arcType').addEventListener('change', (e) => { sq.recordType = e.target.value; triggerSearch(); });
    $('arcInt').addEventListener('change', (e) => { sq.interventionId = e.target.value; triggerSearch(); });
    $('arcFrom').addEventListener('change', (e) => { sq.from = e.target.value; triggerSearch(); });
    $('arcTo').addEventListener('change', (e) => { sq.to = e.target.value; triggerSearch(); });
  }

  /* -------------------- View 8: Offices, Letterheads, Interventions & Staff -------------------- */
  function canEditOfficeDetails() {
    const activeMem = (state.memberships || []).find((m) => m.officeId === state.activeOfficeId);
    const role = activeMem ? activeMem.role : '';
    return IS_DEMO || role === 'Admin' || role === 'Officer';
  }

  function isDistrictAdminUi() {
    return IS_DEMO || (state.memberships || []).some((m) => {
      const off = officeById(m.officeId);
      const oType = m.officeType || (off && off.OfficeType) || '';
      return m.role === 'Admin' && (oType === 'District' || oType === 'DIET');
    });
  }

  function renderAdmin() {
    const off = activeOffice();
    const ints = officeInts();
    const canEdit = canEditOfficeDetails();
    const isDistAdmin = isDistrictAdminUi();
    const allOffices = state.data.offices || [];
    const editId = isDistAdmin
      ? ((allOffices.some((o) => o.OfficeId === state.adminEditOfficeId) ? state.adminEditOfficeId : off.OfficeId))
      : off.OfficeId;
    const editOff = officeById(editId) || off;
    const logoPreview = safeAssetUrl(editOff.LogoUrl);
    const lhPreview = safeAssetUrl(editOff.LetterheadUrl);

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Offices, Letterheads &amp; Staff</h1>
          <p>Update office details, upload a logo or full letterhead banner image, manage interventions, Staff, Category requests, DEO Block Directory, and Owner tools.</p>
        </div>
        <div class="head-actions">
          ${canEdit ? `<button type="button" class="btn btn-secondary btn-sm" id="admCheckEmailBtn">Check email</button>` : ''}
          ${canEdit ? `<button type="button" class="btn btn-secondary btn-sm" id="admCatReqBtn">Category requests</button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="admDeoDirBtn">DEO Directory</button>
          ${(state.user && state.user.isWebsiteOwner) ? `<button type="button" class="btn btn-seal btn-sm" id="admOwnerBtn">Owner tools</button>` : ''}
        </div>
      </div>

      <div class="two-col">
        <section class="panel">
          <div class="panel-head">
            <h2>Office Details &amp; Letterhead · ${esc(editOff.ShortName)}</h2>
            ${isDistAdmin ? `<select id="adminOfficePick" class="filter-select" aria-label="Choose office to edit">${allOffices.map((o) => `<option value="${esc(o.OfficeId)}"${o.OfficeId === editOff.OfficeId ? ' selected' : ''}>${esc(o.ShortName)}</option>`).join('')}</select>` : ''}
          </div>
          ${!canEdit ? '<p class="tiny muted" style="margin:0 0 10px">Read-only view — only an Officer or Admin can modify office details, logo, or letterhead.</p>' : ''}
          <form id="lhForm" class="form-grid">
            <div class="field form-full"><label for="lhOffName">Office full name *</label><input id="lhOffName" required value="${esc(editOff.OfficeName || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhShort">Short name *</label><input id="lhShort" required value="${esc(editOff.ShortName || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhCode">Office code (No. prefix)</label><input id="lhCode" class="mono" value="${esc(editOff.Code || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhBlock">Block name</label><input id="lhBlock" value="${esc(editOff.BlockName || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhPhone">Phone</label><input id="lhPhone" value="${esc(editOff.Phone || '')}" placeholder="e.g. 01899-222XXX"${canEdit ? '' : ' disabled'}></div>
            <div class="field form-full"><label for="lhEmail">Office email</label><input id="lhEmail" type="email" value="${esc(editOff.Email || '')}" placeholder="e.g. ssachambahp@gmail.com"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhPri">Primary colour</label><input id="lhPri" type="color" value="${esc(editOff.PrimaryColor || '#132a2e')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field"><label for="lhAcc">Accent colour</label><input id="lhAcc" type="color" value="${esc(editOff.AccentColor || '#b5452e')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field form-full"><label for="lhTitle">Letterhead title line</label><input id="lhTitle" value="${esc(editOff.LetterheadTitle || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field form-full"><label for="lhSub">Letterhead subtitle</label><input id="lhSub" value="${esc(editOff.LetterheadSubtitle || '')}"${canEdit ? '' : ' disabled'}></div>
            <div class="field form-full"><label for="lhAddr">Address</label><input id="lhAddr" value="${esc(editOff.Address || '')}"${canEdit ? '' : ' disabled'}></div>

            <div class="field form-full">
              <label for="lhLogo">Office Logo (optional)</label>
              <div class="asset-upload-box">
                <div class="asset-upload-row">
                  ${logoPreview ? `<img class="asset-preview-logo" src="${esc(logoPreview)}" alt="Logo preview">` : '<span class="tiny muted">No logo set</span>'}
                  ${canEdit ? `<label class="btn btn-secondary btn-sm ref-file-label" for="lhLogoFile">Upload logo</label><input id="lhLogoFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>` : ''}
                  ${(canEdit && editOff.LogoUrl) ? '<button type="button" class="btn btn-ghost btn-sm" id="lhClearLogoBtn">Remove</button>' : ''}
                  <span class="tiny muted">PNG, JPG, or WebP (max 5 MB)</span>
                </div>
                <input id="lhLogo" value="${esc(editOff.LogoUrl || '')}" placeholder="icons/logo-192.png or https://..."${canEdit ? '' : ' disabled'}>
              </div>
            </div>

            <div class="field form-full">
              <label for="lhBannerUrl">Full Letterhead Banner Image (optional — replaces text header when set)</label>
              <div class="asset-upload-box">
                ${lhPreview ? `<img class="asset-preview-banner" src="${esc(lhPreview)}" alt="Letterhead banner preview">` : '<span class="tiny muted">No custom letterhead banner uploaded — using coloured text header with logo.</span>'}
                <div class="asset-upload-row">
                  ${canEdit ? `<label class="btn btn-secondary btn-sm ref-file-label" for="lhBannerFile">Upload letterhead</label><input id="lhBannerFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>` : ''}
                  ${(canEdit && editOff.LetterheadUrl) ? '<button type="button" class="btn btn-ghost btn-sm" id="lhClearBannerBtn">Remove</button>' : ''}
                  <span class="tiny muted">Wide PNG, JPG, or WebP header image (max 5 MB)</span>
                </div>
                <input id="lhBannerUrl" value="${esc(editOff.LetterheadUrl || '')}" placeholder="Uploaded automatically or paste https://..."${canEdit ? '' : ' disabled'}>
              </div>
            </div>

            ${canEdit ? '<div class="form-full" style="text-align:right"><button type="submit" class="btn btn-seal btn-sm" id="lhSaveBtn">Save office details</button></div>' : ''}
          </form>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Interventions · ${esc(off.ShortName)}</h2></div>
          ${ints.map((i) => `
            <div class="verbal-row" style="margin-bottom:8px">
              <div>
                <strong>${esc(i.Name)}</strong> <span class="mono tiny muted">(${esc(i.Code)})</span>
                <div class="tiny muted">Coordinator: ${esc(i.CoordinatorName)} · Assistant: ${esc(i.AssistantName || 'Unassigned')}</div>
              </div>
              <span class="badge b-sage">Folder linked</span>
            </div>`).join('') || '<p class="small muted">No interventions assigned yet.</p>'}
          <form id="intForm" class="form-grid" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
            <div class="field"><label for="intNameIn">New intervention</label><input id="intNameIn" required placeholder="e.g. Science & Maths Labs"></div>
            <div class="field"><label for="intCodeIn">Code</label><input id="intCodeIn" class="mono" placeholder="LABS"></div>
            <div class="field"><label for="intCoordIn">Coordinator name</label><input id="intCoordIn" required placeholder="Name"></div>
            <div class="field"><label for="intAsstIn">Assistant name</label><input id="intAsstIn" placeholder="Name"></div>
            <div class="form-full" style="text-align:right"><button type="submit" class="btn btn-secondary btn-sm" id="intSaveBtn">+ Add Intervention</button></div>
          </form>
        </section>
      </div>

      <section class="panel">
        <div class="panel-head"><h2>Register Staff (Multi-Office Ready)</h2></div>
        <form id="memForm" class="form-grid">
          <div class="field"><label for="memName">Full name *</label><input id="memName" required placeholder="e.g. Rajesh Kumar"></div>
          <div class="field"><label for="memEmail">Registered Google email *</label><input id="memEmail" type="email" required placeholder="rajesh@gmail.com"></div>
          <div class="field"><label for="memRole">Role</label><select id="memRole"><option value="Uploader">Uploader</option><option value="Publisher">Publisher</option><option value="Administrator">Administrator</option></select></div>
          <div class="field"><label for="memOffice">Assign to office</label><select id="memOffice">${allOffices.map((o) => `<option value="${esc(o.OfficeId)}"${o.OfficeId === off.OfficeId ? ' selected' : ''}>${esc(o.ShortName)}</option>`).join('')}</select></div>
          <div class="form-full" style="text-align:right"><button type="submit" class="btn btn-sm" id="memSaveBtn">+ Add Staff</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Pilot Offices Directory (${allOffices.length} offices: DPO + DIET + 15 Block BPO/BEEO pairs)</h2></div>
        <div class="table-wrap">
          <table><thead><tr><th>Code</th><th>Office</th><th>Type</th><th>Block</th><th>Palette</th>${isDistAdmin ? '<th></th>' : ''}</tr></thead><tbody>
            ${allOffices.map((o) => `<tr>
              <td class="mono small">${esc(o.Code)}</td>
              <td><strong>${esc(o.OfficeName)}</strong></td>
              <td><span class="badge b-neutral">${esc(o.OfficeType)}</span></td>
              <td>${esc(o.BlockName)}</td>
              <td><span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:${esc(o.PrimaryColor)};vertical-align:middle"></span> <span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:${esc(o.AccentColor)};vertical-align:middle"></span></td>
              ${isDistAdmin ? `<td><button type="button" class="btn btn-ghost btn-xs" data-edit-office="${esc(o.OfficeId)}">Edit</button></td>` : ''}
            </tr>`).join('')}
          </tbody></table>
        </div>
      </section>
    `;

    if ($('adminOfficePick')) {
      $('adminOfficePick').addEventListener('change', (e) => {
        state.adminEditOfficeId = e.target.value;
        renderAdmin();
      });
    }
    $('mainContent').querySelectorAll('[data-edit-office]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminEditOfficeId = btn.dataset.editOffice;
        renderAdmin();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const uploadBrandingFile = async (assetType, file) => {
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) throw new Error('Image exceeds the 5 MB limit.');
      const read = await readFileAsBase64(file);
      const mime = String(read.mimeType || '').toLowerCase();
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
        throw new Error('Please choose a PNG, JPG, or WebP image.');
      }
      if (IS_DEMO) {
        const dataUrl = `data:${mime};base64,${read.base64}`;
        if (assetType === 'letterhead') editOff.LetterheadUrl = dataUrl;
        else editOff.LogoUrl = dataUrl;
        persistDemo();
        renderAdmin();
        toast(`Updated ${assetType} preview for ${editOff.ShortName} (Demo mode).`);
        return;
      }
      toast(`Uploading ${assetType} to Google Drive…`);
      await apiCall('office.uploadAsset', {
        officeId: editOff.OfficeId,
        assetType,
        name: read.name,
        mimeType: mime,
        base64: read.base64
      });
      await refreshWorkspaceLive();
      renderAdmin();
      toast(`Uploaded ${assetType} for ${editOff.ShortName}. Open AI Draft to preview.`);
    };

    if ($('lhLogoFile')) {
      $('lhLogoFile').addEventListener('change', async (e) => {
        try { await uploadBrandingFile('logo', e.target.files && e.target.files[0]); }
        catch (err) { toast(err.message); }
      });
    }
    if ($('lhBannerFile')) {
      $('lhBannerFile').addEventListener('change', async (e) => {
        try { await uploadBrandingFile('letterhead', e.target.files && e.target.files[0]); }
        catch (err) { toast(err.message); }
      });
    }
    if ($('lhClearLogoBtn')) {
      $('lhClearLogoBtn').addEventListener('click', () => {
        $('lhLogo').value = '';
        toast('Logo cleared — click Save office details to apply.');
      });
    }
    if ($('lhClearBannerBtn')) {
      $('lhClearBannerBtn').addEventListener('click', () => {
        $('lhBannerUrl').value = '';
        toast('Letterhead banner cleared — click Save office details to apply.');
      });
    }

    $('lhForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!canEdit) return;
      withBusy($('lhSaveBtn'), async () => {
        const payload = {
          officeId: editOff.OfficeId,
          officeName: $('lhOffName').value.trim(),
          shortName: $('lhShort').value.trim(),
          code: $('lhCode').value.trim(),
          blockName: $('lhBlock').value.trim(),
          phone: $('lhPhone').value.trim(),
          email: $('lhEmail').value.trim(),
          primaryColor: $('lhPri').value,
          accentColor: $('lhAcc').value,
          letterheadTitle: $('lhTitle').value.trim(),
          letterheadSubtitle: $('lhSub').value.trim(),
          address: $('lhAddr').value.trim(),
          logoUrl: $('lhLogo').value.trim(),
          letterheadUrl: $('lhBannerUrl').value.trim()
        };
        try {
          if (IS_DEMO) {
            Object.assign(editOff, {
              OfficeName: payload.officeName || editOff.OfficeName,
              ShortName: payload.shortName || editOff.ShortName,
              Code: payload.code || editOff.Code,
              BlockName: payload.blockName || editOff.BlockName,
              Phone: payload.phone,
              Email: payload.email,
              PrimaryColor: payload.primaryColor,
              AccentColor: payload.accentColor,
              LetterheadTitle: payload.letterheadTitle,
              LetterheadSubtitle: payload.letterheadSubtitle,
              Address: payload.address,
              LogoUrl: payload.logoUrl,
              LetterheadUrl: payload.letterheadUrl
            });
            persistDemo();
          } else {
            await apiCall('office.saveLetterhead', payload);
            await refreshWorkspaceLive();
          }
          renderNav(); renderAdmin();
          toast(`${payload.shortName || editOff.ShortName} details saved — open AI Draft to preview.`);
        } catch (err) { toast(err.message); }
      });
    });

    $('intForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('intSaveBtn'), async () => {
        const payload = {
          name: $('intNameIn').value.trim(), code: $('intCodeIn').value.trim() || $('intNameIn').value.trim().slice(0, 5).toUpperCase(),
          coordinatorName: $('intCoordIn').value.trim(), assistantName: $('intAsstIn').value.trim()
        };
        try {
          if (IS_DEMO) {
            state.data.interventions.push({
              InterventionId: 'int-' + Date.now(), OfficeId: off.OfficeId, Code: payload.code,
              Name: payload.name, CoordinatorName: payload.coordinatorName, AssistantName: payload.assistantName, DriveFolderId: 'demo-folder'
            });
            persistDemo();
          } else {
            await apiCall('intervention.save', payload);
            await refreshWorkspaceLive();
          }
          renderNav(); renderAdmin();
          toast(`Added intervention "${payload.name}"`);
        } catch (err) { toast(err.message); }
      });
    });

    if ($('admCheckEmailBtn')) $('admCheckEmailBtn').addEventListener('click', openCheckEmailDrawer);
    if ($('admCatReqBtn')) $('admCatReqBtn').addEventListener('click', openCatRequestsDrawer);
    if ($('admDeoDirBtn')) $('admDeoDirBtn').addEventListener('click', openDeoDirectoryDrawer);
    if ($('admOwnerBtn')) $('admOwnerBtn').addEventListener('click', openOwnerToolsDrawer);

    $('memForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('memSaveBtn'), async () => {
        const payload = {
          fullName: $('memName').value.trim(), email: $('memEmail').value.trim().toLowerCase(),
          role: $('memRole').value, officeId: $('memOffice').value
        };
        try {
          if (IS_DEMO) {
            const existing = (state.data.people || []).find((p) => p.Email.toLowerCase() === payload.email);
            if (existing) {
              if (!existing.OfficeIds.includes(payload.officeId)) existing.OfficeIds.push(payload.officeId);
            } else {
              state.data.people.push({ PersonId: 'usr-' + Date.now(), FullName: payload.fullName, Email: payload.email, Role: payload.role, OfficeIds: [payload.officeId] });
            }
            persistDemo();
          } else {
            await apiCall('people.addMembership', payload);
            await refreshWorkspaceLive();
          }
          renderAdmin();
          toast(`Registered ${payload.email} for ${(officeById(payload.officeId) || {}).ShortName || 'office'}`);
        } catch (err) { toast(err.message); }
      });
    });
  }

  /* -------------------- Detail Drawer & Auth Modal -------------------- */
  function smartShareDoc(doc) {
    if (!doc) return;
    const url = `${location.origin}${location.pathname}?doc=${encodeURIComponent(doc.id)}`;
    const text = `${doc.title}\n${doc.serial} · DakMitra`;
    if (navigator.share) {
      navigator.share({ title: doc.title, text, url }).catch(() => {});
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
  }

  async function handleToggleLike(docId) {
    const key = DM_DOCS ? DM_DOCS.getLikeKey(state.user && state.user.email) : 'anon';
    if (IS_DEMO) {
      const target = (state.docsList || []).find((d) => d.DocId === docId);
      const likedSet = DM_DOCS ? DM_DOCS.getLikedSet() : new Set();
      const next = !likedSet.has(String(docId));
      if (DM_DOCS) DM_DOCS.setLikedLocal(docId, next);
      if (target) target.likesCount = Math.max(0, (Number(target.likesCount) || 0) + (next ? 1 : -1));
      renderView();
      return;
    }
    try {
      const res = await apiCall('docs.like', { docId, personKey: key });
      if (DM_DOCS) DM_DOCS.setLikedLocal(docId, !!res.liked);
      const liveItem = (state.publicDocsLive || []).find((d) => d.id === docId);
      if (liveItem) liveItem.likesCount = Number(res.count) || 0;
      renderView();
    } catch (err) { toast(err.message); }
  }

  function openPublicDrawer(id) {
    const doc = publicDocuments().find((d) => d.id === id);
    if (!doc) {
      const isWithdrawn = (state.withdrawnIds || []).includes(id);
      $('drawerTitle').textContent = 'Document unavailable';
      $('drawerBody').innerHTML = `
        <div class="empty-state">
          <p style="margin:0 0 12px">${isWithdrawn ? 'This document has been withdrawn or is no longer public.' : 'We could not find this document. It may have been withdrawn or moved.'}</p>
          <button type="button" class="btn btn-sm" id="closeMissingDocBtn">Browse available documents</button>
        </div>
      `;
      $('drawerBackdrop').hidden = false;
      const b = $('closeMissingDocBtn');
      if (b) b.addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
      return;
    }
    const isNew = DM_DOCS && DM_DOCS.isNewDoc(doc.dateIso, doc.uploadedDateIso);
    const liked = DM_DOCS && DM_DOCS.getLikedSet().has(String(doc.id));
    $('drawerTitle').textContent = `${doc.serial} · ${doc.category || doc.format}`;
    $('drawerBody').innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <span class="serial-stamp">${esc(doc.serial)}</span>
        ${isNew ? '<span class="badge badge-new">New</span>' : ''}
        <span class="badge b-neutral">${esc(doc.category || doc.format)}</span>
      </div>
      <h3 style="margin:0 0 8px;font-size:18px;line-height:1.3">${esc(doc.title)}</h3>
      <div class="doc-meta" style="margin-bottom:14px">
        <span><strong>Office:</strong> ${esc(doc.office)}</span>
        ${doc.dateLabel ? `<span><strong>Dated:</strong> ${esc(doc.dateLabel)}</span>` : ''}
        ${doc.refNo ? `<span><strong>Ref:</strong> <span class="mono">${esc(doc.refNo)}</span></span>` : ''}
        ${doc.intervention ? `<span><strong>Intervention:</strong> ${esc(doc.intervention)}</span>` : ''}
        ${doc.coordinator ? `<span><strong>Coordinator:</strong> ${esc(doc.coordinator)}</span>` : ''}
      </div>
      <div class="snippet" style="white-space:pre-wrap;margin-bottom:16px">${esc(doc.bodyText || doc.summary || 'No description provided.')}</div>

      ${doc.enclosures && doc.enclosures.length ? `
        <div style="margin-bottom:14px">
          <div class="small" style="font-weight:700;margin-bottom:6px">Enclosures (${doc.enclosures.length})</div>
          <div class="rcp-list">${doc.enclosures.map((en) => `
            <div class="rcp-row">
              <span><strong class="mono">${esc(en.docNo)}</strong> · ${esc(en.title || en.fileName)}</span>
              ${safeUrl(en.viewUrl) ? `<a class="btn btn-secondary btn-xs" href="${esc(safeUrl(en.viewUrl))}" target="_blank" rel="noopener">Open</a>` : ''}
            </div>
          `).join('')}</div>
        </div>
      ` : ''}

      ${doc.replies && doc.replies.length ? `
        <div style="margin-bottom:14px">
          <div class="small" style="font-weight:700;margin-bottom:6px">Public Action History (${doc.replies.length})</div>
          <div class="rcp-list">${doc.replies.map((rp) => `
            <div class="rcp-row">
              <span><strong class="mono">${esc(rp.docNo)}</strong> · ${esc(rp.title || rp.fileName)}</span>
              ${safeUrl(rp.viewUrl) ? `<a class="btn btn-secondary btn-xs" href="${esc(safeUrl(rp.viewUrl))}" target="_blank" rel="noopener">Open</a>` : ''}
            </div>
          `).join('')}</div>
        </div>
      ` : ''}

      ${(doc.uploaderName || doc.uploaderEmail) ? `<p class="tiny muted" style="margin:0 0 14px">Uploaded by ${esc(doc.uploaderName)}${doc.uploaderEmail ? ` (${esc(doc.uploaderEmail)})` : ''}${doc.uploadedDateIso ? ` · ${esc(fmtDate(doc.uploadedDateIso))}` : ''}</p>` : ''}

      <div style="display:flex;flex-wrap:wrap;gap:8px">
        ${safeUrl(doc.url) && doc.url !== '#demo-preview' ? `<a class="btn btn-sm" href="${esc(safeUrl(doc.url))}" target="_blank" rel="noopener">View file</a>` : ''}
        ${safeUrl(doc.downloadUrl) ? `<a class="btn btn-secondary btn-sm" href="${esc(safeUrl(doc.downloadUrl))}" target="_blank" rel="noopener">Download</a>` : ''}
        ${safeUrl(doc.alternateUrl) ? `<a class="btn btn-secondary btn-sm" href="${esc(safeUrl(doc.alternateUrl))}" target="_blank" rel="noopener">Alternate link</a>` : ''}
        <button type="button" class="btn btn-secondary btn-sm" data-smart-share="${esc(doc.id)}">Share</button>
        <button type="button" class="btn btn-secondary btn-sm" data-copy-link="${esc(doc.id)}">Copy link</button>
        <button type="button" class="btn btn-ghost btn-sm" data-like-doc="${esc(doc.id)}">${liked ? '♥' : '♡'} ${Number(doc.likesCount) || 0}</button>
      </div>
    `;
    $('drawerBackdrop').hidden = false;
  }

  function loadGoogleIdentityScript() {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      return Promise.resolve();
    }
    if (state.gisPromise) return state.gisPromise;
    state.gisPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-gis="true"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => { state.gisPromise = null; reject(new Error('Could not load Google Sign-In script.')); }, { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.dataset.gis = 'true';
      s.onload = () => resolve();
      s.onerror = () => {
        state.gisPromise = null;
        reject(new Error('Could not load Google Sign-In. Check your internet connection or ad blocker.'));
      };
      document.head.appendChild(s);
    });
    return state.gisPromise;
  }

  async function renderGoogleSignInState() {
    const wrap = $('googleBtnWrap');
    const container = $('googleBtnContainer');
    const demoBtn = $('googleDemoBtn');
    const setupNote = $('googleSetupNote');
    const statusNote = $('googleStatusNote');
    const hint = $('demoLoginHint');

    $('authError').textContent = '';
    statusNote.textContent = '';

    if (IS_DEMO) {
      wrap.hidden = true;
      setupNote.hidden = true;
      demoBtn.hidden = false;
      hint.textContent = 'Demo mode: signs in as demo@dakmitra.in (belongs to both DPO Chamba & DIET Saru).';
      return;
    }

    demoBtn.hidden = true;
    hint.textContent = 'Only Google accounts registered by your office admin can open the workspace.';

    if (!state.googleClientId) {
      wrap.hidden = true;
      setupNote.hidden = false;
      return;
    }

    setupNote.hidden = true;
    wrap.hidden = false;
    statusNote.textContent = state.gisRenderedFor === state.googleClientId ? '' : 'Loading Google Sign-In…';

    try {
      await loadGoogleIdentityScript();
      if (!window.google || !window.google.accounts || !window.google.accounts.id) {
        throw new Error('Google Sign-In library failed to initialize.');
      }
      if (state.gisRenderedFor !== state.googleClientId || !container.hasChildNodes()) {
        container.innerHTML = '';
        window.google.accounts.id.initialize({
          client_id: state.googleClientId,
          callback: handleGoogleCredential,
          auto_select: false,
          cancel_on_tap_outside: true
        });
        window.google.accounts.id.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'signin_with',
          width: Math.min(320, Math.max(220, (wrap.clientWidth || 300) - 8))
        });
        state.gisRenderedFor = state.googleClientId;
      }
      statusNote.textContent = '';
    } catch (err) {
      statusNote.textContent = '';
      $('authError').textContent = err.message;
    }
  }

  function openAuthModal(returnView) {
    if (returnView && returnView !== 'public' && returnView !== 'search' && returnView !== 'saved' && returnView !== 'more') {
      state.pendingView = returnView;
    }
    const warn = $('inAppBrowserWarn');
    if (warn) warn.hidden = !isInAppBrowser();
    $('authModal').hidden = false;
    renderGoogleSignInState();
  }

  async function switchAccount() {
    const keepView = (state.view && state.view !== 'public') ? state.view : 'desk';
    state.pendingView = keepView;
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try { window.google.accounts.id.disableAutoSelect(); } catch (e) {}
    }
    if (!IS_DEMO && state.session) {
      try { await apiCall('auth.signOut', {}); } catch (e) {}
      clearLiveSession();
    }
    stopPolling();
    state.user = null;
    state.memberships = [];
    state.searchResultsLive = null;
    state.gisRenderedFor = '';
    renderAll();
    openAuthModal(keepView);
  }

  async function handleGoogleCredential(response) {
    const idToken = response && response.credential;
    if (!idToken) {
      $('authError').textContent = 'Google did not return a sign-in token. Please try again.';
      return;
    }
    $('authError').textContent = '';
    $('googleStatusNote').textContent = 'Verifying Google account…';
    try {
      const res = await apiCall('auth.googleSignIn', { idToken });
      state.session = res.session;
      saveLiveSession();
      await refreshWorkspaceLive();
      startPolling();
      const target = state.pendingView || 'desk';
      state.pendingView = '';
      $('authModal').hidden = true;
      $('googleStatusNote').textContent = '';
      navigateTo(target, { replace: true });
      toast(`Signed in as ${state.user.fullName}`);
    } catch (err) {
      $('googleStatusNote').textContent = '';
      $('authError').textContent = err.message;
    }
  }

  function handleDemoGoogleSignIn() {
    withBusy($('googleDemoBtn'), async () => {
      $('authError').textContent = '';
      const person = (state.data.people || []).find((p) => p.Email.toLowerCase() === 'demo@dakmitra.in') || (state.data.people || [])[0];
      if (!person) throw new Error('Demo user not found.');
      state.user = { fullName: person.FullName, email: person.Email };
      state.memberships = (person.OfficeIds || []).map((oid) => ({
        officeId: oid, shortName: (officeById(oid) || {}).ShortName || oid, role: person.Role
      }));
      state.activeOfficeId = state.memberships[0].officeId;
      const target = state.pendingView || 'desk';
      state.pendingView = '';
      $('authModal').hidden = true;
      navigateTo(target, { replace: true });
      toast(`Signed in as ${person.FullName}`);
    });
  }

  /* -------------------- View: Documents (Phase 2: Manage + 4-Step Upload Wizard) -------------------- */
  function userAppRole() {
    if (state.user && state.user.appRole) return state.user.appRole;
    const mem = (state.memberships || []).find((m) => m.officeId === state.activeOfficeId);
    const r = String((mem && mem.role) || '').toLowerCase();
    if (r === 'admin' || r === 'administrator') return 'Administrator';
    if (r === 'officer' || r === 'publisher') return 'Publisher';
    return 'Uploader';
  }

  async function loadDocumentsList(force) {
    if (IS_DEMO) { state.docsLoaded = true; return; }
    if (state.docsLoaded && !force) return;
    try {
      const res = await apiCall('docs.list', {});
      state.docsList = Array.isArray(res.documents) ? res.documents : [];
      state.docsLoaded = true;
      if (state.view === 'docs') renderDocuments();
    } catch (err) {
      toast(err.message);
    }
  }

  function renderDocuments() {
    const appRole = userAppRole();
    const canUpload = ['Uploader', 'Publisher', 'Administrator'].includes(appRole);
    if (!state.docsLoaded && !IS_DEMO) {
      $('mainContent').innerHTML = `<div class="view-head"><div><h1>Documents</h1><p>Loading office documents…</p></div></div>`;
      loadDocumentsList(true);
      return;
    }

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>Documents</h1>
          <p>Permanent numbered archive (#1, #2, #3…), 4-step upload wizard with scan-to-PDF, and Public/Private access control.</p>
        </div>
      </div>
      <div class="subtabs" role="tablist">
        <button type="button" class="subtab${state.docsTab === 'manage' ? ' active' : ''}" data-docs-tab="manage" role="tab">Manage (${(state.docsList || []).filter((d) => !d.IsDeleted).length})</button>
        ${canUpload ? `<button type="button" class="subtab${state.docsTab === 'upload' ? ' active' : ''}" data-docs-tab="upload" role="tab">+ Upload</button>` : ''}
      </div>
      <div id="docsTabBody"></div>
    `;
    $('mainContent').querySelectorAll('[data-docs-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.docsTab = btn.dataset.docsTab;
        renderDocuments();
      });
    });

    if (state.docsTab === 'upload' && canUpload) renderDocsWizard(appRole);
    else renderDocsManage(appRole);
  }

  function renderDocsManage(appRole) {
    const host = $('docsTabBody');
    const canEdit = appRole === 'Publisher' || appRole === 'Administrator';
    const canDelete = appRole === 'Administrator';
    const df = state.docsFilter;
    const all = (state.docsList || []).filter((d) => !d.IsDeleted && (d.RecordKind || 'Document') === 'Document');
    const qWords = df.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = all.filter((d) => {
      if (df.needsReview && String(d.NeedsReview) !== 'TRUE') return false;
      if (qWords.length) {
        const hay = [d.DocNo, d.Subject, d.Category, d.RefNo, d.FileName, d.CoordinatorName, d.interventionName, d.Description].join(' ').toLowerCase();
        if (!qWords.every((w) => hay.includes(w.replace(/^#/, '')))) return false;
      }
      return true;
    });

    host.innerHTML = `
      <div class="filter-bar">
        <div class="filter-row">
          <div class="search-input-wrap">
            <span class="search-icon" aria-hidden="true">${icon('search', 'sm')}</span>
            <input id="dmSearch" type="search" value="${esc(df.q)}" placeholder="Search #number, subject, category, ref no., coordinator…" aria-label="Search documents">
          </div>
          <button type="button" class="chip${df.needsReview ? ' active' : ''}" id="dmNeedsReviewBtn">Needs review</button>
          <button type="button" class="btn btn-secondary btn-sm" id="dmRefreshBtn">Refresh</button>
        </div>
        <div class="tiny muted" style="margin-top:6px">${filtered.length} document${filtered.length === 1 ? '' : 's'} shown</div>
      </div>

      ${filtered.length ? `
        <div class="doc-row-list">${filtered.map((d) => {
          const isPub = d.Visibility === 'Public';
          const isPublished = d.PubState === 'Published';
          const kids = Array.isArray(d.children) ? d.children : [];
          return `
            <div class="doc-row">
              <div class="doc-row-head">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <span class="serial-stamp">#${esc(d.DocNo)}</span>
                  <span class="badge ${isPub ? 'b-sage' : 'b-amber'}">${esc(d.Visibility)}</span>
                  <span class="badge ${isPublished ? 'b-info' : 'b-neutral'}">${esc(d.PubState)}</span>
                  ${String(d.NeedsReview) === 'TRUE' ? '<span class="badge b-danger">Needs review</span>' : ''}
                </div>
                <span class="tiny muted mono">${esc(d.IssueDate || String(d.UploadedAt || '').slice(0, 10))}</span>
              </div>
              <h3 class="doc-row-title" data-doc-view="${esc(d.DocId)}">${esc(d.Subject)}</h3>
              <div class="doc-row-meta">
                <span>${esc(d.Category)}</span>
                ${d.interventionName ? `<span>${esc(d.interventionName)}</span>` : ''}
                ${d.CoordinatorName ? `<span>${esc(d.CoordinatorName)}</span>` : ''}
                ${d.FileName ? `<span class="mono">${esc(d.FileName)}</span>` : ''}
                ${kids.length ? `<span>${kids.length} linked file(s)</span>` : ''}
              </div>
              <div class="doc-row-actions">
                ${safeUrl(d.FileUrl) ? `<a class="btn btn-secondary btn-xs" href="${esc(safeUrl(d.FileUrl))}" target="_blank" rel="noopener">View</a>` : ''}
                ${canEdit ? `<button type="button" class="btn btn-secondary btn-xs" data-doc-edit="${esc(d.DocId)}">Edit</button>` : ''}
                ${canEdit ? `<button type="button" class="btn btn-secondary btn-xs" data-doc-toggle-vis="${esc(d.DocId)}">${isPub ? 'Make Private' : 'Make Public'}</button>` : ''}
                ${canEdit ? `<button type="button" class="btn btn-secondary btn-xs" data-doc-toggle-pub="${esc(d.DocId)}">${isPublished ? 'Unpublish' : 'Publish'}</button>` : ''}
                ${isPub && isPublished ? `<button type="button" class="btn btn-ghost btn-xs" data-doc-share="${esc(d.DocId)}">Share</button>` : ''}
                <button type="button" class="btn btn-ghost btn-xs" data-doc-encl="${esc(d.DocId)}">+ Enclosure</button>
                ${canDelete ? `<button type="button" class="btn btn-danger-outline btn-xs" data-doc-del="${esc(d.DocId)}">Delete</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}</div>
      ` : `<div class="empty-state">No documents yet. Tap <strong>+ Upload</strong> to add your first numbered document.</div>`}
    `;

    $('dmSearch').addEventListener('input', (e) => {
      state.docsFilter.q = e.target.value;
      const pos = e.target.selectionStart;
      renderDocsManage(appRole);
      if ($('dmSearch')) { $('dmSearch').focus(); try { $('dmSearch').setSelectionRange(pos, pos); } catch (err) {} }
    });
    $('dmNeedsReviewBtn').addEventListener('click', () => { state.docsFilter.needsReview = !state.docsFilter.needsReview; renderDocsManage(appRole); });
    $('dmRefreshBtn').addEventListener('click', () => loadDocumentsList(true));

    host.querySelectorAll('[data-doc-edit]').forEach((b) => b.addEventListener('click', () => openEditDocDrawer(b.dataset.docEdit)));
    host.querySelectorAll('[data-doc-encl]').forEach((b) => b.addEventListener('click', () => openAddEnclosureDrawer(b.dataset.docEncl)));
    host.querySelectorAll('[data-doc-del]').forEach((b) => b.addEventListener('click', () => confirmDeleteDoc(b.dataset.docDel)));
    host.querySelectorAll('[data-doc-share]').forEach((b) => b.addEventListener('click', () => {
      const d = all.find((x) => x.DocId === b.dataset.docShare);
      if (d) smartShareDoc({ id: d.DocId, title: d.Subject, serial: '#' + d.DocNo });
    }));
    host.querySelectorAll('[data-doc-toggle-vis]').forEach((b) => b.addEventListener('click', () => {
      const d = all.find((x) => x.DocId === b.dataset.docToggleVis);
      if (!d) return;
      const nextVis = d.Visibility === 'Public' ? 'Private' : 'Public';
      quickUpdateDoc(b, { docId: d.DocId, visibility: nextVis });
    }));
    host.querySelectorAll('[data-doc-toggle-pub]').forEach((b) => b.addEventListener('click', () => {
      const d = all.find((x) => x.DocId === b.dataset.docTogglePub);
      if (!d) return;
      const nextState = d.PubState === 'Published' ? 'Draft' : 'Published';
      quickUpdateDoc(b, { docId: d.DocId, pubState: nextState });
    }));
  }

  function quickUpdateDoc(btn, payload) {
    withBusy(btn, async () => {
      try {
        if (IS_DEMO) {
          const d = state.docsList.find((x) => x.DocId === payload.docId);
          if (d) {
            if (payload.visibility) d.Visibility = payload.visibility;
            if (payload.pubState) d.PubState = payload.pubState;
            toast(`Updated #${d.DocNo} (${d.Visibility} · ${d.PubState}).`);
          }
        } else {
          const res = await apiCall('docs.update', payload);
          toast(res.message || 'Document updated.');
          await loadDocumentsList(true);
          loadPublicFeedLive();
        }
        renderDocuments();
      } catch (err) { toast(err.message); }
    });
  }

  function saveWizStateToLocal() {
    if (!DM_DOCS) return;
    const w = state.wizard;
    DM_DOCS.saveWizardDraft({
      step: w.step, subject: w.subject, fileName: w.fileName, category: w.category,
      otherCategory: w.otherCategory, refNo: w.refNo, issueDate: w.issueDate,
      addressedTo: w.addressedTo, sender: w.sender, interventionId: w.interventionId,
      coordinatorEmail: w.coordinatorEmail, coordinatorName: w.coordinatorName,
      description: w.description, alternateUrl: w.alternateUrl, visibility: w.visibility,
      pubState: w.pubState, visibleFrom: w.visibleFrom, visibleUntil: w.visibleUntil,
      allowedGroups: w.allowedGroups, notifyCoordinator: w.notifyCoordinator, askDiaryClerk: w.askDiaryClerk
    });
  }

  function resetWizard() {
    state.wizard = {
      step: 1, file: null, scanPages: [], enclosures: [], subject: '', fileName: '',
      category: '', otherCategory: '', refNo: '', issueDate: '', addressedTo: '', sender: '',
      interventionId: '', coordinatorEmail: '', coordinatorName: '', description: '',
      alternateUrl: '', visibility: 'Private', pubState: 'Draft', visibleFrom: '',
      visibleUntil: '', allowedGroups: [], notifyCoordinator: true, askDiaryClerk: true,
      dismissedDraft: true
    };
    if (DM_DOCS) DM_DOCS.clearWizardDraft();
  }

  function renderDocsWizard(appRole) {
    const host = $('docsTabBody');
    const w = state.wizard;
    const isUploader = appRole === 'Uploader';
    const categories = (state.data.categories || []).map((c) => c.Name).filter(Boolean);
    const catList = categories.length ? categories : ['Office Orders', 'Government Letters', 'Departmental Circulars', 'Notifications', 'Training and Workshops', 'Academic Resources', 'School Education', 'DIKSHA / Digital Education', 'Research and Reports', 'Meetings and Proceedings', 'Financial and Administrative Documents', 'Miscellaneous'];
    const ints = (state.data.interventions || []).filter((i) => i.OfficeId === state.activeOfficeId || !i.OfficeId);
    const savedDraft = (!w.dismissedDraft && !w.subject && DM_DOCS) ? DM_DOCS.loadWizardDraft() : null;
    const stepLabels = ['File', 'Details', 'Who can see it', 'Send'];

    let bodyHtml = '';
    if (w.step === 1) {
      bodyHtml = `
        <div class="dropzone" id="wizDropzone">
          <div>${icon('upload', 'lg')}</div>
          <p style="margin:8px 0 4px;font-weight:600">${w.file ? `Selected: ${esc(w.file.name)} (${DM_DOCS ? DM_DOCS.fmtBytes(w.file.size) : w.file.size})` : 'Drop a file here, pick a file, or scan pages'}</p>
          <p class="tiny muted" style="margin:0">PDF, Office, ODT/ODS/ODP, JPG/PNG/GIF/WebP, ZIP, MP3/WAV · Max 10 MB · No video</p>
          <div class="dropzone-actions">
            <label class="btn btn-sm" for="wizFileInput">${icon('paperclip', 'sm')} Choose file</label>
            <input id="wizFileInput" type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp,.jpg,.jpeg,.png,.gif,.webp,.zip,.mp3,.wav">
            <label class="btn btn-secondary btn-sm" for="wizScanInput">${icon('camera', 'sm')} Scan pages (camera)</label>
            <input id="wizScanInput" type="file" accept="image/*" capture="environment" multiple hidden>
          </div>
          ${w.file ? `<div style="margin-top:10px"><button type="button" class="btn btn-ghost btn-xs" id="wizClearFileBtn">Remove file</button></div>` : ''}
        </div>
        ${w.scanPages.length ? `
          <div style="margin-top:14px">
            <div class="small" style="font-weight:700;margin-bottom:4px">Scanned pages (${w.scanPages.length}) — reorder or remove, then join into one A4 PDF</div>
            <div class="scan-pages-list">${w.scanPages.map((p, idx) => `
              <div class="scan-page-chip">
                <span>${idx + 1}. ${esc(p.name.slice(0, 18))}</span>
                ${idx > 0 ? `<button type="button" data-sp-move="${idx}|-1" aria-label="Move left">‹</button>` : ''}
                ${idx < w.scanPages.length - 1 ? `<button type="button" data-sp-move="${idx}|1" aria-label="Move right">›</button>` : ''}
                <button type="button" data-sp-del="${idx}" aria-label="Remove page">×</button>
              </div>
            `).join('')}</div>
            <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="btn btn-seal btn-sm" id="wizBuildPdfBtn">Join ${w.scanPages.length} page(s) into 1 A4 PDF</button>
              <button type="button" class="btn btn-ghost btn-sm" id="wizClearScansBtn">Clear pages</button>
            </div>
          </div>
        ` : ''}
        <div style="display:flex;justify-content:flex-end;margin-top:16px">
          <button type="button" class="btn" id="wizNext1Btn">Next: Details →</button>
        </div>
      `;
    } else if (w.step === 2) {
      bodyHtml = `
        <div class="form-grid">
          <div class="field form-full"><label for="wzSubject">Subject *</label><input id="wzSubject" maxlength="500" value="${esc(w.subject)}" placeholder="Exact subject line in English or Hindi"></div>
          <div class="field"><label for="wzFileName">File name (keeps extension)</label><input id="wzFileName" maxlength="80" value="${esc(w.fileName)}" placeholder="e.g. Scholarship-Order-2026.pdf"></div>
          <div class="field"><label for="wzCategory">Category *</label>
            <select id="wzCategory">
              <option value="">Choose category…</option>
              ${catList.map((c) => `<option value="${esc(c)}"${w.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
              <option value="__OTHER__"${w.category === '__OTHER__' ? ' selected' : ''}>Other (request new category)</option>
            </select>
          </div>
          ${w.category === '__OTHER__' ? `<div class="field form-full"><label for="wzOtherCat">Requested category name *</label><input id="wzOtherCat" value="${esc(w.otherCategory)}" placeholder="Document will be filed under Miscellaneous until an Administrator approves"></div>` : ''}
          <div class="field"><label for="wzRef">Reference number</label><input id="wzRef" class="mono" maxlength="100" value="${esc(w.refNo)}"></div>
          <div class="field"><label for="wzDate">Issue date</label><input id="wzDate" type="date" value="${esc(w.issueDate)}"></div>
          <div class="field"><label for="wzTo">Addressed to</label><input id="wzTo" maxlength="300" value="${esc(w.addressedTo)}"></div>
          <div class="field"><label for="wzSender">Sender</label><input id="wzSender" maxlength="300" value="${esc(w.sender)}"></div>
          <div class="field"><label for="wzInt">Intervention</label>
            <select id="wzInt">
              <option value="">General (no intervention)</option>
              ${ints.map((i) => `<option value="${esc(i.InterventionId)}"${w.interventionId === i.InterventionId ? ' selected' : ''}>${esc(i.Name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label for="wzCoordName">Coordinator</label><input id="wzCoordName" value="${esc(w.coordinatorName)}" placeholder="Auto-filled from intervention"></div>
          <div class="field form-full"><label for="wzDesc">Description</label><textarea id="wzDesc" maxlength="1500" placeholder="Short summary (1–2 sentences)">${esc(w.description)}</textarea></div>
          <div class="field form-full"><label for="wzAlt">Alternate link (optional https://)</label><input id="wzAlt" type="url" value="${esc(w.alternateUrl)}" placeholder="https://..."></div>
          <div class="field form-full"><label for="wzEncls">Enclosures (optional, multiple files)</label><input id="wzEncls" type="file" multiple><div class="tiny muted">${w.enclosures.length ? `${w.enclosures.length} enclosure(s) attached` : 'Stored as 12-A, 12-B… under this document.'}</div></div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:16px;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="wizBack2Btn">← Back</button>
          <button type="button" class="btn" id="wizNext2Btn">Next: Who can see it →</button>
        </div>
      `;
    } else if (w.step === 3) {
      const groups = DM_DOCS ? DM_DOCS.GROUPS : ['Staff', 'DEOs', 'BPOs', 'BEEOs', 'GSSS', 'GHS', 'GMS', 'GPS', 'Concerned Coordinator'];
      bodyHtml = `
        ${isUploader ? `<div class="offline-note">As an <strong>Uploader</strong>, your uploads are always saved as <strong>Private + Draft</strong>. A Publisher or Administrator can review and publish them.</div>` : ''}
        <div class="form-grid">
          <div class="field"><label for="wzVis">Visibility</label>
            <select id="wzVis"${isUploader ? ' disabled' : ''}>
              <option value="Private"${(isUploader ? 'Private' : w.visibility) === 'Private' ? ' selected' : ''}>Private</option>
              <option value="Public"${(!isUploader && w.visibility === 'Public') ? ' selected' : ''}>Public</option>
            </select>
          </div>
          <div class="field"><label for="wzState">Publication state</label>
            <select id="wzState"${isUploader ? ' disabled' : ''}>
              <option value="Draft"${(isUploader ? 'Draft' : w.pubState) === 'Draft' ? ' selected' : ''}>Draft</option>
              <option value="Published"${(!isUploader && w.pubState === 'Published') ? ' selected' : ''}>Published</option>
            </select>
          </div>
          <div class="field"><label for="wzFrom">Visible from (IST)</label><input id="wzFrom" type="date" value="${esc(w.visibleFrom)}"></div>
          <div class="field"><label for="wzUntil">Visible until (IST)</label><input id="wzUntil" type="date" value="${esc(w.visibleUntil)}"></div>
          <div class="field form-full">
            <label>Who may open it (for Private documents — nothing ticked means Staff)</label>
            <div class="group-checks">${groups.map((g) => `<label class="group-chk"><input type="checkbox" data-wz-grp="${esc(g)}"${w.allowedGroups.includes(g) ? ' checked' : ''}> ${esc(g)}</label>`).join('')}</div>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:16px;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="wizBack3Btn">← Back</button>
          <button type="button" class="btn" id="wizNext3Btn">Next: Send →</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="snippet" style="margin-bottom:14px">
          <div><strong>File:</strong> ${esc(w.file ? w.file.name : '(not selected)')}</div>
          <div><strong>Subject:</strong> ${esc(w.subject || '(missing)')}</div>
          <div><strong>Category:</strong> ${esc(w.category === '__OTHER__' ? `Miscellaneous (request: ${w.otherCategory})` : (w.category || '(missing)'))}</div>
          <div><strong>Access:</strong> ${esc(isUploader ? 'Private · Draft' : `${w.visibility} · ${w.pubState}`)}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">
          <label class="group-chk"><input type="checkbox" id="wzNotifyCoord"${w.notifyCoordinator ? ' checked' : ''}> Tell the coordinator by email${w.coordinatorName ? ` (${esc(w.coordinatorName)})` : ''}</label>
          <label class="group-chk"><input type="checkbox" id="wzAskDiary"${w.askDiaryClerk ? ' checked' : ''}> Ask the Diary Clerk for a diary number</label>
        </div>
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="wizBack4Btn">← Back</button>
          <button type="button" class="btn btn-sage" id="wizSubmitBtn">${icon('upload', 'sm')} Upload Document</button>
        </div>
      `;
    }

    host.innerHTML = `
      ${savedDraft ? `
        <div class="draft-restore-bar">
          <span>You have an unfinished upload draft (${esc(savedDraft.data.subject || 'untitled')}). Attached files are not saved.</span>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-sm" id="wizRestoreBtn">Restore</button>
            <button type="button" class="btn btn-ghost btn-sm" id="wizDiscardBtn">Discard</button>
          </div>
        </div>
      ` : ''}
      <section class="panel">
        <div class="wizard-steps">${stepLabels.map((lbl, i) => {
          const num = i + 1;
          const cls = w.step === num ? ' active' : (w.step > num ? ' done' : '');
          return `<div class="wiz-step${cls}" data-wiz-jump="${num}"><span class="wiz-num">${num}</span><span>${esc(lbl)}</span></div>`;
        }).join('')}</div>
        ${bodyHtml}
      </section>
    `;

    if ($('wizRestoreBtn')) $('wizRestoreBtn').addEventListener('click', () => { Object.assign(state.wizard, savedDraft.data, { dismissedDraft: true }); renderDocsWizard(appRole); });
    if ($('wizDiscardBtn')) $('wizDiscardBtn').addEventListener('click', () => { DM_DOCS.clearWizardDraft(); state.wizard.dismissedDraft = true; renderDocsWizard(appRole); });
    host.querySelectorAll('[data-wiz-jump]').forEach((el) => el.addEventListener('click', () => { state.wizard.step = Number(el.dataset.wizJump); renderDocsWizard(appRole); }));

    if (w.step === 1) {
      const handleMainFile = (f) => {
        const err = DM_DOCS ? DM_DOCS.validateClientFile(f) : '';
        if (err) { toast(err); return; }
        w.file = f;
        if (!w.fileName) w.fileName = f.name;
        renderDocsWizard(appRole);
      };
      const dz = $('wizDropzone');
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault(); dz.classList.remove('dragover');
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 1 && files.every((f) => /^image\//i.test(f.type))) {
          w.scanPages = w.scanPages.concat(files);
          toast(`Added ${files.length} images. Tap "Join into 1 A4 PDF" to combine them.`);
          renderDocsWizard(appRole);
        } else if (files[0]) handleMainFile(files[0]);
      });
      $('wizFileInput').addEventListener('change', (e) => { if (e.target.files[0]) handleMainFile(e.target.files[0]); });
      $('wizScanInput').addEventListener('change', (e) => {
        const imgs = Array.from(e.target.files || []).filter((f) => /^image\//i.test(f.type));
        if (imgs.length) {
          w.scanPages = w.scanPages.concat(imgs);
          renderDocsWizard(appRole);
        }
      });
      if ($('wizClearFileBtn')) $('wizClearFileBtn').addEventListener('click', () => { w.file = null; renderDocsWizard(appRole); });
      if ($('wizClearScansBtn')) $('wizClearScansBtn').addEventListener('click', () => { w.scanPages = []; renderDocsWizard(appRole); });
      host.querySelectorAll('[data-sp-del]').forEach((b) => b.addEventListener('click', () => { w.scanPages.splice(Number(b.dataset.spDel), 1); renderDocsWizard(appRole); }));
      host.querySelectorAll('[data-sp-move]').forEach((b) => b.addEventListener('click', () => {
        const [idx, dir] = b.dataset.spMove.split('|').map(Number);
        const swap = idx + dir;
        if (swap >= 0 && swap < w.scanPages.length) {
          const tmp = w.scanPages[idx]; w.scanPages[idx] = w.scanPages[swap]; w.scanPages[swap] = tmp;
          renderDocsWizard(appRole);
        }
      }));
      if ($('wizBuildPdfBtn')) {
        $('wizBuildPdfBtn').addEventListener('click', () => withBusy($('wizBuildPdfBtn'), async () => {
          try {
            const pdfFile = await DM_DOCS.combineImagesToPdf(w.scanPages, (w.subject ? w.subject.slice(0, 40).replace(/[^\w-]+/g, '_') : 'scan') + '.pdf');
            w.file = pdfFile; w.fileName = pdfFile.name; w.scanPages = [];
            toast(`Combined into A4 PDF (${DM_DOCS.fmtBytes(pdfFile.size)}).`);
            renderDocsWizard(appRole);
          } catch (err) { toast(err.message); }
        }));
      }
      $('wizNext1Btn').addEventListener('click', () => {
        if (!w.file) { toast('Choose a file or scan pages first.'); return; }
        w.step = 2; renderDocsWizard(appRole);
      });
    } else if (w.step === 2) {
      const bind = (id, key) => {
        const el = $(id); if (!el) return;
        el.addEventListener('input', () => { w[key] = el.value; saveWizStateToLocal(); });
      };
      bind('wzSubject', 'subject'); bind('wzFileName', 'fileName'); bind('wzOtherCat', 'otherCategory');
      bind('wzRef', 'refNo'); bind('wzDate', 'issueDate'); bind('wzTo', 'addressedTo');
      bind('wzSender', 'sender'); bind('wzCoordName', 'coordinatorName'); bind('wzDesc', 'description'); bind('wzAlt', 'alternateUrl');
      $('wzCategory').addEventListener('change', (e) => { w.category = e.target.value; saveWizStateToLocal(); renderDocsWizard(appRole); });
      $('wzInt').addEventListener('change', (e) => {
        w.interventionId = e.target.value;
        const found = ints.find((x) => x.InterventionId === w.interventionId);
        if (found) { w.coordinatorEmail = found.CoordinatorEmail || ''; w.coordinatorName = found.CoordinatorName || ''; }
        saveWizStateToLocal(); renderDocsWizard(appRole);
      });
      $('wzEncls').addEventListener('change', (e) => { w.enclosures = Array.from(e.target.files || []).slice(0, 10); renderDocsWizard(appRole); });
      $('wizBack2Btn').addEventListener('click', () => { w.step = 1; renderDocsWizard(appRole); });
      $('wizNext2Btn').addEventListener('click', () => {
        if (!w.subject.trim()) { toast('Subject is required.'); return; }
        if (!w.category || (w.category === '__OTHER__' && !w.otherCategory.trim())) { toast('Category is required.'); return; }
        w.step = 3; saveWizStateToLocal(); renderDocsWizard(appRole);
      });
    } else if (w.step === 3) {
      if ($('wzVis')) $('wzVis').addEventListener('change', (e) => { w.visibility = e.target.value; saveWizStateToLocal(); });
      if ($('wzState')) $('wzState').addEventListener('change', (e) => { w.pubState = e.target.value; saveWizStateToLocal(); });
      $('wzFrom').addEventListener('change', (e) => { w.visibleFrom = e.target.value; saveWizStateToLocal(); });
      $('wzUntil').addEventListener('change', (e) => { w.visibleUntil = e.target.value; saveWizStateToLocal(); });
      host.querySelectorAll('[data-wz-grp]').forEach((chk) => chk.addEventListener('change', () => {
        const g = chk.dataset.wzGrp;
        if (chk.checked && !w.allowedGroups.includes(g)) w.allowedGroups.push(g);
        else if (!chk.checked) w.allowedGroups = w.allowedGroups.filter((x) => x !== g);
        saveWizStateToLocal();
      }));
      $('wizBack3Btn').addEventListener('click', () => { w.step = 2; renderDocsWizard(appRole); });
      $('wizNext3Btn').addEventListener('click', () => { w.step = 4; saveWizStateToLocal(); renderDocsWizard(appRole); });
    } else {
      $('wzNotifyCoord').addEventListener('change', (e) => { w.notifyCoordinator = e.target.checked; saveWizStateToLocal(); });
      $('wzAskDiary').addEventListener('change', (e) => { w.askDiaryClerk = e.target.checked; saveWizStateToLocal(); });
      $('wizBack4Btn').addEventListener('click', () => { w.step = 3; renderDocsWizard(appRole); });
      $('wizSubmitBtn').addEventListener('click', () => withBusy($('wizSubmitBtn'), async () => {
        if (!w.file || !w.subject.trim()) { toast('File and Subject are required.'); return; }
        try {
          if (IS_DEMO) {
            const nextNo = String((state.docsList.length || 0) + 1);
            state.docsList.unshift({
              DocId: 'demo-doc-' + Date.now(), DocNo: nextNo, RecordKind: 'Document',
              OfficeId: state.activeOfficeId, Subject: w.subject.trim(), FileName: w.fileName || w.file.name,
              Category: w.category === '__OTHER__' ? 'Miscellaneous' : w.category,
              RefNo: w.refNo, IssueDate: w.issueDate || todayIso(), AddressedTo: w.addressedTo, Sender: w.sender,
              InterventionId: w.interventionId, CoordinatorEmail: w.coordinatorEmail, CoordinatorName: w.coordinatorName,
              Description: w.description, Visibility: isUploader ? 'Private' : w.visibility,
              PubState: isUploader ? 'Draft' : w.pubState, FileUrl: '#demo-preview',
              UploadedByName: state.user.fullName, UploadedByEmail: state.user.email, UploadedAt: new Date().toISOString(),
              IsDeleted: false, likesCount: 0, children: []
            });
            resetWizard();
            state.docsTab = 'manage';
            toast(`Uploaded Document #${nextNo} (Demo).`);
            renderDocuments();
            return;
          }
          const mainB64 = await readFileAsBase64(w.file);
          const encsB64 = [];
          for (const ef of w.enclosures) encsB64.push(await readFileAsBase64(ef));
          const res = await apiCall('docs.upload', {
            file: mainB64,
            enclosures: encsB64,
            fileName: w.fileName,
            subject: w.subject,
            category: w.category === '__OTHER__' ? '' : w.category,
            otherCategory: w.category === '__OTHER__' ? w.otherCategory : '',
            refNo: w.refNo,
            issueDate: w.issueDate,
            addressedTo: w.addressedTo,
            sender: w.sender,
            interventionId: w.interventionId,
            coordinatorEmail: w.coordinatorEmail,
            coordinatorName: w.coordinatorName,
            description: w.description,
            alternateUrl: w.alternateUrl,
            visibility: w.visibility,
            pubState: w.pubState,
            visibleFrom: w.visibleFrom,
            visibleUntil: w.visibleUntil,
            allowedGroups: w.allowedGroups,
            notifyCoordinator: w.notifyCoordinator,
            askDiaryClerk: w.askDiaryClerk
          });
          resetWizard();
          state.docsTab = 'manage';
          toast(res.message || 'Document uploaded.');
          await loadDocumentsList(true);
          loadPublicFeedLive();
        } catch (err) { toast(err.message); }
      }));
    }
  }

  function openEditDocDrawer(docId) {
    const d = (state.docsList || []).find((x) => x.DocId === docId);
    if (!d) return;
    $('drawerTitle').textContent = `Edit #${d.DocNo}`;
    $('drawerBody').innerHTML = `
      <form id="editDocForm" class="form-grid">
        <div class="field form-full"><label for="edSubj">Subject *</label><input id="edSubj" required value="${esc(d.Subject)}"></div>
        <div class="field"><label for="edFile">File name</label><input id="edFile" value="${esc(d.FileName || '')}"></div>
        <div class="field"><label for="edCat">Category</label><input id="edCat" value="${esc(d.Category || '')}"></div>
        <div class="field"><label for="edRef">Ref. No.</label><input id="edRef" value="${esc(d.RefNo || '')}"></div>
        <div class="field"><label for="edDate">Issue date</label><input id="edDate" type="date" value="${esc(d.IssueDate || '')}"></div>
        <div class="field"><label for="edFrom">Visible from (IST)</label><input id="edFrom" type="date" value="${esc(d.VisibleFrom || '')}"></div>
        <div class="field"><label for="edUntil">Visible until (IST)</label><input id="edUntil" type="date" value="${esc(d.VisibleUntil || '')}"></div>
        <div class="field form-full"><label for="edAlt">Alternate link (https://)</label><input id="edAlt" type="url" value="${esc(d.AlternateUrl || '')}"></div>
        <div class="field form-full"><label for="edDesc">Description</label><textarea id="edDesc">${esc(d.Description || '')}</textarea></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="edCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="edSaveBtn">Save changes</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('edCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('editDocForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('edSaveBtn'), async () => {
        try {
          const patch = {
            docId,
            subject: $('edSubj').value.trim(),
            fileName: $('edFile').value.trim(),
            category: $('edCat').value.trim(),
            refNo: $('edRef').value.trim(),
            issueDate: $('edDate').value,
            visibleFrom: $('edFrom').value,
            visibleUntil: $('edUntil').value,
            alternateUrl: $('edAlt').value.trim(),
            description: $('edDesc').value.trim()
          };
          if (IS_DEMO) {
            Object.assign(d, { Subject: patch.subject, FileName: patch.fileName, Category: patch.category, RefNo: patch.refNo, IssueDate: patch.issueDate, VisibleFrom: patch.visibleFrom, VisibleUntil: patch.visibleUntil, AlternateUrl: patch.alternateUrl, Description: patch.description });
            toast(`Updated #${d.DocNo}.`);
          } else {
            const res = await apiCall('docs.update', patch);
            toast(res.message || 'Saved changes.');
            await loadDocumentsList(true);
            loadPublicFeedLive();
          }
          $('drawerBackdrop').hidden = true;
          renderDocuments();
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openAddEnclosureDrawer(parentDocId) {
    const d = (state.docsList || []).find((x) => x.DocId === parentDocId);
    if (!d) return;
    $('drawerTitle').textContent = `Add Enclosure · #${d.DocNo}`;
    $('drawerBody').innerHTML = `
      <form id="addEncForm" class="form-grid">
        <div class="field form-full"><label for="aeFile">Enclosure file *</label><input id="aeFile" type="file" required></div>
        <div class="field form-full"><label for="aeTitle">Label / description</label><input id="aeTitle" placeholder="Optional title"></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="aeCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="aeSaveBtn">Upload enclosure</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('aeCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('addEncForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = $('aeFile').files && $('aeFile').files[0];
      const err = DM_DOCS ? DM_DOCS.validateClientFile(f) : '';
      if (err) { toast(err); return; }
      withBusy($('aeSaveBtn'), async () => {
        try {
          if (IS_DEMO) {
            toast(`Added enclosure to #${d.DocNo} (Demo).`);
          } else {
            const res = await apiCall('docs.addEnclosure', { parentDocId, subject: $('aeTitle').value.trim(), file: await readFileAsBase64(f) });
            toast(res.message || 'Enclosure added.');
            await loadDocumentsList(true);
            loadPublicFeedLive();
          }
          $('drawerBackdrop').hidden = true;
          renderDocuments();
        } catch (err2) { toast(err2.message); }
      });
    });
  }

  async function confirmDeleteDoc(docId) {
    try {
      let info = { docNo: '?', subject: 'Document', totalCount: 1, replyCount: 0, enclosureCount: 0 };
      if (!IS_DEMO) {
        info = await apiCall('docs.delete', { docId, previewOnly: true });
      } else {
        const d = state.docsList.find((x) => x.DocId === docId);
        if (d) info = { docNo: d.DocNo, subject: d.Subject, totalCount: 1, replyCount: 0, enclosureCount: 0 };
      }
      const msg = `Delete #${info.docNo} "${info.subject}"?\n\nThis will move ${info.totalCount} item(s) to the Drive bin (${info.replyCount} action letter(s), ${info.enclosureCount} enclosure(s)).\n\nNumber #${info.docNo} will never be reused.`;
      if (!window.confirm(msg)) return;
      if (IS_DEMO) {
        const d = state.docsList.find((x) => x.DocId === docId);
        if (d) d.IsDeleted = true;
        toast(`Deleted #${info.docNo} (Demo).`);
      } else {
        const res = await apiCall('docs.delete', { docId });
        toast(res.message || 'Deleted document.');
        await loadDocumentsList(true);
        loadPublicFeedLive();
      }
      renderDocuments();
    } catch (err) { toast(err.message); }
  }

  /* -------------------- View: My Letters Workflow (Phase 3) -------------------- */
  function emptyDemoLetters() {
    return { toDo: [], toReview: [], assignedByMe: [], done: [], toIssue: [], all: [], overdue: [], pendingByCoordinator: [], badgeCount: 0 };
  }

  async function loadLettersData(force) {
    if (IS_DEMO) {
      if (!state.lettersData) state.lettersData = emptyDemoLetters();
      state.lettersLoaded = true;
      return;
    }
    if (state.lettersLoaded && !force) return;
    try {
      const res = await apiCall('letters.list', {});
      state.lettersData = res || emptyDemoLetters();
      state.lettersLoaded = true;
      renderNav();
      if (state.view === 'letters') renderLetters();
    } catch (err) { toast(err.message); }
  }

  function renderLetters() {
    if (!state.lettersLoaded && !IS_DEMO) {
      $('mainContent').innerHTML = `<div class="view-head"><div><h1>My Letters</h1><p>Loading letters &amp; action queue…</p></div></div>`;
      loadLettersData(true);
      return;
    }
    const appRole = userAppRole();
    const isPubOrAdmin = appRole === 'Publisher' || appRole === 'Administrator';
    const data = state.lettersData || emptyDemoLetters();
    const tabs = [
      { id: 'toDo', label: 'To do', count: (data.toDo || []).length },
      { id: 'toReview', label: 'To review', count: (data.toReview || []).length },
      { id: 'assignedByMe', label: 'Assigned by me', count: (data.assignedByMe || []).length },
      { id: 'toIssue', label: 'To issue', count: (data.toIssue || []).length },
      { id: 'done', label: 'Done', count: (data.done || []).length }
    ];
    if (isPubOrAdmin) {
      tabs.push({ id: 'overdue', label: 'Overdue', count: (data.overdue || []).length });
      tabs.push({ id: 'all', label: 'All letters', count: (data.all || []).length });
      tabs.push({ id: 'pendingByCoordinator', label: 'By coordinator', count: (data.pendingByCoordinator || []).length });
    }
    if (!tabs.some((t) => t.id === state.lettersTab)) state.lettersTab = 'toDo';

    const curRows = data[state.lettersTab] || [];
    let bodyHtml = '';

    if (state.lettersTab === 'toIssue') {
      bodyHtml = curRows.length
        ? `<div class="doc-row-list">${curRows.map((d) => {
            const late = d.IssueByDate && d.IssueByDate < todayIso();
            return `<div class="doc-row">
              <div class="doc-row-head">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  ${d.DocNo ? `<span class="serial-stamp">#${esc(d.DocNo)}</span>` : ''}
                  <span class="badge ${d.Status === 'Ready to issue' ? 'b-sage' : 'b-amber'}">${esc(d.Status)}</span>
                  ${late ? '<span class="badge b-danger">Late</span>' : ''}
                </div>
                <span class="tiny muted">${d.IssueByDate ? `Issue by ${esc(fmtDate(d.IssueByDate))}` : ''}</span>
              </div>
              <div class="doc-row-title">${esc(d.Subject)}</div>
              <div class="doc-row-meta">
                <span>${esc(d.Priority)}</span>
                ${d.ApprovedBy ? `<span>Approved by ${esc(d.ApprovedBy)}</span>` : ''}
                ${d.DespatchNo ? `<span class="mono">Despatch ${esc(d.DespatchNo)}</span>` : '<span>Awaiting Despatch No.</span>'}
                ${d.LetterNo ? `<span class="mono">${esc(d.LetterNo)}</span>` : ''}
              </div>
              <div class="doc-row-actions">
                <button type="button" class="btn btn-xs" data-dsp-issue="${esc(d.DespatchId)}">Record issue</button>
                <button type="button" class="btn btn-secondary btn-xs" data-dsp-signed="${esc(d.DespatchId)}">Upload final letter</button>
                ${safeUrl(d.SoftCopyUrl) ? `<a class="btn btn-ghost btn-xs" href="${esc(safeUrl(d.SoftCopyUrl))}" target="_blank" rel="noopener">Soft copy</a>` : ''}
                ${safeUrl(d.SignedUrl) ? `<a class="btn btn-ghost btn-xs" href="${esc(safeUrl(d.SignedUrl))}" target="_blank" rel="noopener">Signed copy</a>` : ''}
              </div>
            </div>`;
          }).join('')}</div>`
        : `<div class="empty-state">No letters waiting to be issued right now.</div>`;
    } else if (state.lettersTab === 'pendingByCoordinator') {
      bodyHtml = curRows.length
        ? `<div class="doc-row-list">${curRows.map((c) => `
            <div class="doc-row">
              <div class="doc-row-head">
                <strong>${esc(c.name)}</strong>
                <span class="tiny muted">${esc(c.email)}</span>
              </div>
              <div class="doc-row-meta">
                <span>To act: <strong>${c.toAct}</strong></span>
                <span style="${c.overdue ? 'color:var(--danger);font-weight:700' : ''}">Overdue: ${c.overdue}</span>
                <span>Waiting review: <strong>${c.waitingReview}</strong></span>
              </div>
            </div>
          `).join('')}</div>`
        : `<div class="empty-state">All caught up — no pending letters by coordinator.</div>`;
    } else {
      bodyHtml = curRows.length
        ? `<div class="doc-row-list">${curRows.map((a) => {
            const stCls = DM_LET ? DM_LET.stateBadgeClass(a.State) : 'b-neutral';
            const canAct = a.State === 'Assigned' || a.State === 'Returned';
            const canReassign = a.State === 'Not my subject' && (isPubOrAdmin || String(a.AssignedByEmail).toLowerCase() === String(state.user.email).toLowerCase());
            const canReview = a.State === 'Action taken' && (isPubOrAdmin || String(a.AssignedByEmail).toLowerCase() === String(state.user.email).toLowerCase());
            return `<div class="doc-row">
              <div class="doc-row-head">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  ${a.DocNo ? `<span class="serial-stamp">#${esc(a.DocNo)}</span>` : ''}
                  ${a.DiaryNo ? `<span class="badge b-neutral mono">Diary ${esc(a.DiaryNo)}</span>` : ''}
                  <span class="badge ${stCls}">${esc(a.State)}</span>
                  <span class="badge b-neutral">${esc(a.Priority)}</span>
                  ${a.overdue ? '<span class="badge b-danger">Overdue</span>' : ''}
                  ${String(a.IsDO) === 'TRUE' ? '<span class="badge badge-new">D.O.</span>' : ''}
                </div>
                <span class="tiny muted">${a.DueDate ? `Due ${esc(fmtDate(a.DueDate))}` : ''}</span>
              </div>
              <div class="doc-row-title" data-let-hist="${esc(a.ActionId)}">${esc(a.Subject)}</div>
              <div class="doc-row-meta">
                <span>To: ${esc(a.CoordinatorName)}</span>
                <span>From: ${esc(a.AssignedByName)}</span>
                ${a.AttachedDocNos ? `<span>Attached: ${esc(a.AttachedDocNos)}</span>` : ''}
              </div>
              ${a.ReceiptWarning ? `<div class="field-warn" style="margin:2px 0">Warning: ${esc(a.ReceiptWarning)}${a.ReceiptWarningNote ? ` — ${esc(a.ReceiptWarningNote)}` : ''}</div>` : ''}
              <div class="doc-row-actions">
                ${canAct ? `<button type="button" class="btn btn-xs" data-let-atr="${esc(a.ActionId)}">Report ATR</button>` : ''}
                ${canAct ? `<button type="button" class="btn btn-secondary btn-xs" data-let-prob="${esc(a.ActionId)}">Problem on receipt</button>` : ''}
                ${canReassign ? `<button type="button" class="btn btn-xs" data-let-reassign="${esc(a.ActionId)}">Reassign</button>` : ''}
                ${canReview ? `<button type="button" class="btn btn-sage btn-xs" data-let-review="${esc(a.ActionId)}">Review (Close / Return)</button>` : ''}
                <button type="button" class="btn btn-ghost btn-xs" data-let-hist="${esc(a.ActionId)}">History (${(a.history || []).length})</button>
              </div>
            </div>`;
          }).join('')}</div>`
        : `<div class="empty-state">Nothing in <strong>${esc((tabs.find((t) => t.id === state.lettersTab) || {}).label || '')}</strong> right now.</div>`;
    }

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>My Letters</h1>
          <p>Action tracking from assignment to ATR, review, close, and despatch.</p>
        </div>
        <div class="head-actions">
          ${isPubOrAdmin ? `<button type="button" class="btn btn-sm" id="letAssignBtn">+ Send for action</button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="letNewBtn">+ New letter</button>
          <button type="button" class="btn btn-secondary btn-sm" id="letDiaryQBtn">Diary queue</button>
          <button type="button" class="btn btn-ghost btn-sm" id="letRefreshBtn">Refresh</button>
        </div>
      </div>

      ${DM_LET ? DM_LET.renderWaPromptHtml(state.waPrompt, esc) : ''}

      <div class="chips" style="margin-bottom:14px">${tabs.map((t) => `
        <button type="button" class="chip${state.lettersTab === t.id ? ' active' : ''}" data-let-tab="${t.id}">${esc(t.label)}${t.count ? ` (${t.count})` : ''}</button>
      `).join('')}</div>

      ${bodyHtml}
    `;

    if ($('letAssignBtn')) $('letAssignBtn').addEventListener('click', () => openAssignLetterDrawer());
    $('letNewBtn').addEventListener('click', () => openNewLetterDrawer());
    $('letDiaryQBtn').addEventListener('click', () => openDiaryQueueDrawer());
    $('letRefreshBtn').addEventListener('click', () => loadLettersData(true));
    $('mainContent').querySelectorAll('[data-dsp-issue]').forEach((b) => b.addEventListener('click', () => openRecordIssueDrawer(b.dataset.dspIssue)));
    $('mainContent').querySelectorAll('[data-dsp-signed]').forEach((b) => b.addEventListener('click', () => openUploadSignedDrawer(b.dataset.dspSigned)));
    $('mainContent').querySelectorAll('[data-let-tab]').forEach((b) => b.addEventListener('click', () => { state.lettersTab = b.dataset.letTab; renderLetters(); }));
    $('mainContent').querySelectorAll('[data-let-atr]').forEach((b) => b.addEventListener('click', () => openReportAtrDrawer(b.dataset.letAtr)));
    $('mainContent').querySelectorAll('[data-let-prob]').forEach((b) => b.addEventListener('click', () => openReceiptProblemDrawer(b.dataset.letProb)));
    $('mainContent').querySelectorAll('[data-let-reassign]').forEach((b) => b.addEventListener('click', () => openReassignDrawer(b.dataset.letReassign)));
    $('mainContent').querySelectorAll('[data-let-review]').forEach((b) => b.addEventListener('click', () => openReviewLetterDrawer(b.dataset.letReview)));
    $('mainContent').querySelectorAll('[data-let-hist]').forEach((b) => b.addEventListener('click', () => openLetterHistoryDrawer(b.dataset.letHist)));
  }

  function findLetterAction(actionId) {
    const d = state.lettersData || {};
    const pool = [].concat(d.all || [], d.toDo || [], d.toReview || [], d.assignedByMe || [], d.done || []);
    return pool.find((x) => x.ActionId === actionId) || null;
  }

  function openAssignLetterDrawer() {
    const staff = state.data.officeStaff || [];
    const docs = (state.docsList || []).filter((d) => !d.IsDeleted && (d.RecordKind || 'Document') === 'Document');
    const defDue = DM_LET ? DM_LET.suggestedDueDate('Ordinary') : addDays(5);
    $('drawerTitle').textContent = 'Send letter for action';
    $('drawerBody').innerHTML = `
      <form id="assignLetForm" class="form-grid">
        <div class="field form-full"><label for="alDoc">Document (optional)</label>
          <select id="alDoc">
            <option value="">— No linked document —</option>
            ${docs.map((d) => `<option value="${esc(d.DocId)}" data-subj="${esc(d.Subject)}">#${esc(d.DocNo)} · ${esc(d.Subject.slice(0, 70))}</option>`).join('')}
          </select>
        </div>
        <div class="field form-full"><label for="alSubj">Subject *</label><input id="alSubj" required placeholder="Letter subject"></div>
        <div class="field form-full"><label for="alCoord">Coordinator *</label>
          <select id="alCoord" required>
            <option value="">Choose staff…</option>
            ${staff.map((s) => `<option value="${esc(s.email)}">${esc(s.fullName)} (${esc(s.email)})</option>`).join('')}
          </select>
        </div>
        <div class="field"><label for="alDiary">Diary No. (optional)</label><input id="alDiary" class="mono" placeholder="Manual paper register no."></div>
        <div class="field"><label for="alRecOn">Received on</label><input id="alRecOn" type="date" value="${todayIso()}"></div>
        <div class="field"><label for="alRecBy">Received by</label><select id="alRecBy">${(DM_LET ? DM_LET.RECEIVED_BY : ['Email', 'Post', 'By hand', 'Fax', 'Other']).map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select></div>
        <div class="field"><label for="alPri">Priority</label><select id="alPri">${PRIORITIES.map((p) => `<option value="${esc(p)}"${p === 'Ordinary' ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="field"><label for="alDue">Due date *</label><input id="alDue" type="date" required value="${defDue}"></div>
        <div class="field" style="justify-content:center"><label class="group-chk"><input id="alDO" type="checkbox"> D.O. letter</label></div>
        <div class="field form-full"><label for="alNote">Note / orders</label><textarea id="alNote" placeholder="Short instruction for the coordinator"></textarea></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="alCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="alSaveBtn">Send for action</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('alDoc').addEventListener('change', (e) => {
      const opt = e.target.selectedOptions[0];
      if (opt && opt.dataset.subj && !$('alSubj').value) $('alSubj').value = opt.dataset.subj;
    });
    $('alPri').addEventListener('change', (e) => {
      if (DM_LET && e.target.value !== 'Time-bound') $('alDue').value = DM_LET.suggestedDueDate(e.target.value);
    });
    $('alCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('assignLetForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('alSaveBtn'), async () => {
        try {
          if (IS_DEMO) {
            toast('Assigned letter (Demo mode).');
            $('drawerBackdrop').hidden = true;
            return;
          }
          const res = await apiCall('letters.assign', {
            docId: $('alDoc').value,
            subject: $('alSubj').value.trim(),
            coordinatorEmail: $('alCoord').value,
            diaryNo: $('alDiary').value.trim(),
            receivedOn: $('alRecOn').value,
            receivedBy: $('alRecBy').value,
            priority: $('alPri').value,
            dueDate: $('alDue').value,
            isDO: $('alDO').checked,
            note: $('alNote').value.trim()
          });
          state.waPrompt = res.whatsapp || [];
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'Letter assigned.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openReceiptProblemDrawer(actionId) {
    const a = findLetterAction(actionId);
    if (!a) return;
    $('drawerTitle').textContent = 'Problem on receipt';
    $('drawerBody').innerHTML = `
      <form id="probForm" class="form-grid">
        <div class="field form-full"><label for="pbType">Problem *</label><select id="pbType">${(DM_LET ? DM_LET.PROBLEMS : ['Not my subject', 'Enclosure missing', 'Not signed', 'Not legible']).map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select></div>
        <div class="field form-full"><label for="pbNote">Note (required for "Not my subject")</label><textarea id="pbNote"></textarea></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="pbCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="pbSaveBtn">Submit problem</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('pbCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('probForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('pbSaveBtn'), async () => {
        try {
          const res = await apiCall('letters.problem', { actionId, problem: $('pbType').value, note: $('pbNote').value.trim() });
          state.waPrompt = res.whatsapp || [];
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'Problem recorded.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openReassignDrawer(actionId) {
    const staff = state.data.officeStaff || [];
    $('drawerTitle').textContent = 'Mark to coordinator again';
    $('drawerBody').innerHTML = `
      <form id="reasForm" class="form-grid">
        <div class="field form-full"><label for="raCoord">New coordinator *</label><select id="raCoord" required>${staff.map((s) => `<option value="${esc(s.email)}">${esc(s.fullName)}</option>`).join('')}</select></div>
        <div class="field"><label for="raDue">Due date</label><input id="raDue" type="date" value="${addDays(5)}"></div>
        <div class="field form-full"><label for="raNote">Note / orders</label><textarea id="raNote"></textarea></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="raCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="raSaveBtn">Reassign</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('raCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('reasForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('raSaveBtn'), async () => {
        try {
          const res = await apiCall('letters.reassign', { actionId, coordinatorEmail: $('raCoord').value, dueDate: $('raDue').value, note: $('raNote').value.trim() });
          state.waPrompt = res.whatsapp || [];
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'Reassigned.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openReportAtrDrawer(actionId) {
    const a = findLetterAction(actionId);
    if (!a) return;
    $('drawerTitle').textContent = `Report ATR ${a.DocNo ? '· #' + a.DocNo : ''}`;
    $('drawerBody').innerHTML = `
      <p class="small muted" style="margin:0 0 12px">${esc(a.Subject)}${a.overdue ? ' · <strong style="color:var(--danger)">OVERDUE — delay reason is required</strong>' : ''}</p>
      <form id="atrForm" class="form-grid">
        <div class="field form-full"><label for="atSummary">What was done (ATR) *</label><textarea id="atSummary" maxlength="2000" required placeholder="Describe the action taken…"></textarea></div>
        <div class="field form-full"><label for="atVerbal">Verbal orders followed (one line)</label><input id="atVerbal" maxlength="300" placeholder="Optional"></div>
        <div class="field form-full"><label for="atDelay">Reason for delay${a.overdue ? ' * (required — overdue)' : ' (if overdue)'}</label><input id="atDelay" maxlength="600"${a.overdue ? ' required' : ''} placeholder="Why was this delayed?"></div>
        <div class="field form-full"><label for="atRanges">Attach existing documents by number (max 50)</label><input id="atRanges" class="mono" placeholder="e.g. #4, #7, #8-#11, 12-A"></div>
        <div class="field form-full"><label for="atFiles">Reply letter files (optional, up to 6)</label><input id="atFiles" type="file" multiple><span class="tiny muted">Saved as Private drafts (e.g. 4.1, 4.2) under this letter.</span></div>
        <div class="field form-full"><label class="group-chk"><input id="atNoLet" type="checkbox"> No letter to attach</label></div>
        <div class="field form-full"><label class="group-chk"><input id="atEmailDsp" type="checkbox" checked> Email the Despatch Clerk</label></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="atCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sage btn-sm" id="atSaveBtn">Submit ATR</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('atCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('atrForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('atSaveBtn'), async () => {
        try {
          const fileInputs = Array.from(($('atFiles').files || [])).slice(0, 6);
          const letterFiles = [];
          for (const f of fileInputs) {
            const b = await readFileAsBase64(f);
            letterFiles.push(Object.assign({}, b, { kind: 'Reply to the sender' }));
          }
          const res = await apiCall('letters.atr', {
            actionId,
            atrSummary: $('atSummary').value.trim(),
            verbalOrders: $('atVerbal').value.trim(),
            delayReason: $('atDelay').value.trim(),
            attachedDocNos: $('atRanges').value.trim(),
            noLetterToAttach: $('atNoLet').checked,
            emailDespatchClerk: $('atEmailDsp').checked,
            letterFiles
          });
          state.waPrompt = res.whatsapp || [];
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'ATR submitted.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openReviewLetterDrawer(actionId) {
    const a = findLetterAction(actionId);
    if (!a) return;
    $('drawerTitle').textContent = `Review ${a.DocNo ? '· #' + a.DocNo : ''}`;
    $('drawerBody').innerHTML = `
      <div class="snippet" style="margin-bottom:12px">
        <div><strong>${esc(a.Subject)}</strong></div>
        <div class="small muted">From ${esc(a.CoordinatorName)} · ATR: ${esc(a.AtrSummary)}</div>
        ${a.DelayReason ? `<div class="small" style="color:var(--danger)">Delay reason: ${esc(a.DelayReason)}</div>` : ''}
      </div>
      <form id="revForm" class="form-grid">
        <div class="field form-full"><label for="rvComment">Comment (required when returning)</label><textarea id="rvComment"></textarea></div>
        <div class="field form-full"><label for="rvVerbal">Verbal orders (optional one line)</label><input id="rvVerbal"></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-danger-outline btn-sm" id="rvReturnBtn">Return for correction</button>
          <button type="button" class="btn btn-sage btn-sm" id="rvCloseBtn">Close &amp; approve for despatch</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    const submitDecision = (decision, btn) => withBusy(btn, async () => {
      try {
        const res = await apiCall('letters.review', {
          actionId, decision, comment: $('rvComment').value.trim(), verbalOrders: $('rvVerbal').value.trim()
        });
        state.waPrompt = res.whatsapp || [];
        $('drawerBackdrop').hidden = true;
        toast(res.message || 'Review saved.');
        await loadLettersData(true);
      } catch (err) { toast(err.message); }
    });
    $('rvReturnBtn').addEventListener('click', () => submitDecision('Return', $('rvReturnBtn')));
    $('rvCloseBtn').addEventListener('click', () => submitDecision('Close', $('rvCloseBtn')));
  }

  function openNewLetterDrawer() {
    const reviewers = (state.data.officeStaff || []).filter((s) => ['Officer', 'Admin', 'Publisher', 'Administrator'].includes(s.role));
    const list = reviewers.length ? reviewers : (state.data.officeStaff || []);
    $('drawerTitle').textContent = 'New letter (for review in 3 days)';
    $('drawerBody').innerHTML = `
      <form id="newLetForm" class="form-grid">
        <div class="field form-full"><label for="nlSubj">Subject *</label><input id="nlSubj" required></div>
        <div class="field form-full"><label for="nlRev">Reviewer (Publisher / Administrator) *</label><select id="nlRev" required>${list.map((s) => `<option value="${esc(s.email)}">${esc(s.fullName)} (${esc(roleLabel(s.role))})</option>`).join('')}</select></div>
        <div class="field"><label for="nlPri">Priority</label><select id="nlPri">${PRIORITIES.map((p) => `<option value="${esc(p)}"${p === 'Ordinary' ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="field"><label for="nlAttach">Attach docs (e.g. #4, #8-#10)</label><input id="nlAttach" class="mono"></div>
        <div class="field form-full"><label for="nlFile">Draft file (optional)</label><input id="nlFile" type="file"></div>
        <div class="field form-full"><label for="nlNote">Note</label><textarea id="nlNote"></textarea></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="nlCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sm" id="nlSaveBtn">Send for review</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('nlCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('newLetForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('nlSaveBtn'), async () => {
        try {
          const f = $('nlFile').files && $('nlFile').files[0];
          const res = await apiCall('letters.newLetter', {
            subject: $('nlSubj').value.trim(),
            reviewerEmail: $('nlRev').value,
            priority: $('nlPri').value,
            attachedDocNos: $('nlAttach').value.trim(),
            note: $('nlNote').value.trim(),
            file: f ? await readFileAsBase64(f) : null
          });
          state.waPrompt = res.whatsapp || [];
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'New letter sent for review.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openLetterHistoryDrawer(actionId) {
    const a = findLetterAction(actionId);
    if (!a) return;
    $('drawerTitle').textContent = `Action History ${a.DocNo ? '· #' + a.DocNo : ''}`;
    $('drawerBody').innerHTML = `
      <h3 style="margin:0 0 8px">${esc(a.Subject)}</h3>
      <p class="small muted" style="margin:0 0 12px">State: <strong>${esc(a.State)}</strong> · Priority: ${esc(a.Priority)} · Due: ${esc(fmtDate(a.DueDate))}</p>
      ${DM_LET ? DM_LET.renderHistoryHtml(a.history || [], esc, fmtDate) : ''}
    `;
    $('drawerBackdrop').hidden = false;
  }

  function openRecordIssueDrawer(despatchId) {
    const d = ((state.lettersData && state.lettersData.toIssue) || []).find((x) => x.DespatchId === despatchId);
    if (!d) return;
    $('drawerTitle').textContent = `Record Issue ${d.DocNo ? '· #' + d.DocNo : ''}`;
    $('drawerBody').innerHTML = `
      <p class="small muted" style="margin:0 0 12px">${esc(d.Subject)}</p>
      <form id="recIssueForm" class="form-grid">
        <div class="field"><label for="riSender">Sender prefix</label>
          <select id="riSender">
            <option value="EDN-CHM-SS-">EDN-CHM-SS- (DPO SS, dark blue)</option>
            <option value="EDN-CHM-DIET-">EDN-CHM-DIET- (Principal DIET, dark red)</option>
          </select>
        </div>
        <div class="field"><label for="riNo">Despatch No. (manual) *</label><input id="riNo" class="mono" required placeholder="e.g. 412"></div>
        <div class="field form-full"><label for="riLetNo">Letter No. as signed *</label><input id="riLetNo" class="mono" required value="EDN-CHM-SS-"></div>
        <div class="field"><label for="riDate">Issued on *</label><input id="riDate" type="date" required value="${todayIso()}"></div>
        <div class="field"><label for="riMode">Mode *</label>
          <select id="riMode">${['Email', 'By hand', 'Post', 'Registered post', 'Speed post', 'Fax'].map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select>
        </div>
        <div class="field form-full"><label for="riSigned">Optional scanned signed letter (PDF / JPG / PNG)</label><input id="riSigned" type="file" accept=".pdf,image/*"></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="riCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sage btn-sm" id="riSaveBtn">Record issue</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    const syncAuto = () => {
      const p = $('riSender').value;
      const n = $('riNo').value.trim();
      if (/[-\/]$/.test(p)) $('riLetNo').value = p + n;
    };
    $('riSender').addEventListener('change', syncAuto);
    $('riNo').addEventListener('input', syncAuto);
    $('riCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('recIssueForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('riSaveBtn'), async () => {
        try {
          const sf = $('riSigned').files && $('riSigned').files[0];
          const res = await apiCall('despatch.issue', {
            despatchId,
            officePrefix: $('riSender').value,
            despatchNo: $('riNo').value.trim(),
            letterNo: $('riLetNo').value.trim(),
            issuedOn: $('riDate').value,
            mode: $('riMode').value,
            signedFile: sf ? await readFileAsBase64(sf) : null
          });
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'Issue recorded.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  function openUploadSignedDrawer(despatchId) {
    $('drawerTitle').textContent = 'Upload final signed letter';
    $('drawerBody').innerHTML = `
      <p class="small muted" style="margin:0 0 12px">The signed copy becomes the main file. Any unnumbered draft is kept privately.</p>
      <form id="upSigForm" class="form-grid">
        <div class="field form-full"><label for="usFile">Scanned signed letter *</label><input id="usFile" type="file" required accept=".pdf,image/*"></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="usCancelBtn">Cancel</button>
          <button type="submit" class="btn btn-sage btn-sm" id="usSaveBtn">Upload</button>
        </div>
      </form>
    `;
    $('drawerBackdrop').hidden = false;
    $('usCancelBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('upSigForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = $('usFile').files && $('usFile').files[0];
      if (!f) { toast('Choose a file first.'); return; }
      withBusy($('usSaveBtn'), async () => {
        try {
          const res = await apiCall('despatch.uploadSigned', { despatchId, file: await readFileAsBase64(f) });
          $('drawerBackdrop').hidden = true;
          toast(res.message || 'Signed copy uploaded.');
          await loadLettersData(true);
        } catch (err) { toast(err.message); }
      });
    });
  }

  async function openDiaryQueueDrawer() {
    $('drawerTitle').textContent = 'Unnumbered Diary Queue';
    $('drawerBody').innerHTML = '<p class="small muted">Loading queue…</p>';
    $('drawerBackdrop').hidden = false;
    try {
      const res = IS_DEMO ? { items: [] } : await apiCall('diary.queue', {});
      const items = res.items || [];
      if (!items.length) {
        $('drawerBody').innerHTML = '<div class="empty-state">No unnumbered letters waiting in the Diary Register.</div>';
        return;
      }
      $('drawerBody').innerHTML = `<div class="rcp-list">${items.map((it) => `
        <div class="rcp-row" style="flex-direction:column;align-items:stretch;gap:6px">
          <div><strong>${esc(it.Subject)}</strong><div class="tiny muted">Doc #${esc(it.DocNo)} · ${esc(it.FromSender || '')}</div></div>
          <div style="display:flex;gap:8px">
            <input type="text" class="mono" data-dq-input="${esc(it.DiaryId)}" placeholder="Diary No. from paper register" style="flex:1;padding:6px 8px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface)">
            <button type="button" class="btn btn-sm" data-dq-save="${esc(it.DiaryId)}">Save</button>
          </div>
        </div>
      `).join('')}</div>`;
      $('drawerBody').querySelectorAll('[data-dq-save]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.dqSave;
          const inp = $('drawerBody').querySelector(`[data-dq-input="${CSS.escape(id)}"]`);
          const val = inp ? inp.value.trim() : '';
          if (!val) { toast('Enter a Diary No.'); return; }
          withBusy(btn, async () => {
            try {
              const r = await apiCall('diary.assignNo', { diaryId: id, diaryNo: val });
              toast(r.message || 'Diary No. saved.');
              openDiaryQueueDrawer();
            } catch (err) { toast(err.message); }
          });
        });
      });
    } catch (err) {
      $('drawerBody').innerHTML = `<div class="field-warn">${esc(err.message)}</div>`;
    }
  }

  /* -------------------- Phase 5: Admin Drawers (Check Email, Category Requests, DEO Directory, Owner Tools) -------------------- */
  function openCheckEmailDrawer() {
    $('drawerTitle').textContent = 'Check Email Access';
    $('drawerBody').innerHTML = `
      <form id="chkEmForm" class="form-grid">
        <div class="field form-full"><label for="ceInput">Email address *</label><input id="ceInput" type="email" required placeholder="person@gmail.com"></div>
        <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
          <button type="submit" class="btn btn-sm" id="ceGoBtn">Check access</button>
        </div>
      </form>
      <div id="ceOut" style="margin-top:14px"></div>
    `;
    $('drawerBackdrop').hidden = false;
    $('chkEmForm').addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('ceGoBtn'), async () => {
        try {
          const res = await apiCall('auth.checkEmail', { email: $('ceInput').value.trim() });
          $('ceOut').innerHTML = `<div class="snippet">${esc(res.summary || '')}</div>`;
        } catch (err) {
          $('ceOut').innerHTML = `<div class="field-warn">${esc(err.message)}</div>`;
        }
      });
    });
  }

  async function openCatRequestsDrawer() {
    $('drawerTitle').textContent = 'Category Requests Queue';
    $('drawerBody').innerHTML = '<p class="small muted">Loading requests…</p>';
    $('drawerBackdrop').hidden = false;
    try {
      const res = IS_DEMO ? { requests: [] } : await apiCall('categoryRequests.list', {});
      const list = res.requests || [];
      if (!list.length) {
        $('drawerBody').innerHTML = '<div class="empty-state">No category requests waiting.</div>';
        return;
      }
      $('drawerBody').innerHTML = `<div class="rcp-list">${list.map((r) => `
        <div class="rcp-row" style="flex-direction:column;align-items:stretch;gap:6px">
          <div style="display:flex;justify-content:space-between;gap:8px"><strong>${esc(r.RequestedName)}</strong><span class="badge ${r.Status === 'Approved' ? 'b-sage' : (r.Status === 'Declined' ? 'b-danger' : 'b-amber')}">${esc(r.Status)}</span></div>
          <div class="tiny muted">Requested by ${esc(r.RequestedByEmail)}</div>
          ${r.Status === 'Pending' ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input type="text" data-cr-name="${esc(r.RequestId)}" value="${esc(r.RequestedName)}" style="flex:1;padding:6px 8px;border:1px solid var(--line-strong);border-radius:8px;background:var(--surface)">
              <button type="button" class="btn btn-sage btn-xs" data-cr-act="${esc(r.RequestId)}|Approve">Approve</button>
              <button type="button" class="btn btn-danger-outline btn-xs" data-cr-act="${esc(r.RequestId)}|Decline">Decline</button>
            </div>
          ` : ''}
        </div>
      `).join('')}</div>`;
      $('drawerBody').querySelectorAll('[data-cr-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const [id, decision] = btn.dataset.crAct.split('|');
          const inp = $('drawerBody').querySelector(`[data-cr-name="${CSS.escape(id)}"]`);
          withBusy(btn, async () => {
            try {
              const r = await apiCall('categoryRequests.resolve', { requestId: id, decision, resolvedName: inp ? inp.value.trim() : '' });
              toast(r.message || 'Resolved.');
              openCatRequestsDrawer();
            } catch (err) { toast(err.message); }
          });
        });
      });
    } catch (err) {
      $('drawerBody').innerHTML = `<div class="field-warn">${esc(err.message)}</div>`;
    }
  }

  function downloadDirectoryTemplateCsv() {
    const csv = 'Group,Name,SchoolOrOffice,Block,UDISE,WhatsAppNo,Email\nGSSS,Principal Name,GSSS Example,Chamba,02010100101,9816012345,example@gmail.com\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'DakMitra_Directory_Template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function parseSimpleCsv(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const split = (line) => {
      const out = [];
      let cur = '';
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') q = !q;
        else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const headers = split(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
    return lines.slice(1).map((line) => {
      const cols = split(line);
      const get = (keys) => {
        const idx = headers.findIndex((h) => keys.includes(h));
        return idx >= 0 ? (cols[idx] || '') : '';
      };
      return {
        group: get(['group']),
        fullName: get(['name', 'fullname']),
        schoolOrOffice: get(['schooloroffice', 'school', 'office']),
        block: get(['block']),
        udise: get(['udise', 'udisecode']),
        whatsAppNo: get(['whatsappno', 'whatsapp', 'phone', 'mobile']),
        email: get(['email'])
      };
    });
  }

  async function openDeoDirectoryDrawer() {
    $('drawerTitle').textContent = 'DEO Block Directory (15 blocks)';
    $('drawerBody').innerHTML = '<p class="small muted">Loading directory…</p>';
    $('drawerBackdrop').hidden = false;
    try {
      const res = IS_DEMO
        ? { entries: [], blocks: ['Banikhet', 'Bharmour', 'Chamba', 'Chowari', 'Garola', 'Gehra', 'Hardaspura', 'Kalhel', 'Kiani', 'Mehla', 'Pangi', 'Salooni', 'Sihunta', 'Sundla', 'Tissa'], restrictedBlock: '' }
        : await apiCall('directory.list', {});
      const blocks = res.blocks || [];
      const entries = res.entries || [];
      $('drawerBody').innerHTML = `
        ${res.restrictedBlock ? `<div class="offline-note">Block scope locked to <strong>${esc(res.restrictedBlock)}</strong>.</div>` : ''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <button type="button" class="btn btn-secondary btn-xs" id="dirTplBtn">Download CSV template</button>
          <label class="btn btn-secondary btn-xs" for="dirCsvFile" style="cursor:pointer">Import CSV (max 1,000 rows)</label>
          <input id="dirCsvFile" type="file" accept=".csv,text/csv" hidden>
        </div>
        <div id="dirImportOut"></div>
        <form id="dirAddForm" class="form-grid" style="margin-bottom:14px">
          <div class="field"><label for="drGrp">Group *</label><select id="drGrp">${['BEEOs', 'BPOs', 'GSSS', 'GHS', 'GMS', 'GPS'].map((g) => `<option value="${g}">${g}</option>`).join('')}</select></div>
          <div class="field"><label for="drBlk">Block *</label><select id="drBlk">${(res.restrictedBlock ? [res.restrictedBlock] : blocks).map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}</select></div>
          <div class="field"><label for="drName">Name *</label><input id="drName" required></div>
          <div class="field"><label for="drSch">School / Office</label><input id="drSch"></div>
          <div class="field"><label for="drUdise">UDISE (11 digits for schools)</label><input id="drUdise" class="mono"></div>
          <div class="field"><label for="drWa">WhatsApp number</label><input id="drWa" class="mono" placeholder="10 digits"></div>
          <div class="field form-full"><label for="drEm">Email *</label><input id="drEm" type="email" required></div>
          <div class="form-full" style="text-align:right"><button type="submit" class="btn btn-sm" id="drSaveBtn">Save entry</button></div>
        </form>
        <div class="tiny muted" style="margin-bottom:6px">${entries.length} directory entry(ies)</div>
        <div class="rcp-list">${entries.slice(0, 60).map((d) => `
          <div class="rcp-row">
            <span><strong>${esc(d.FullName)}</strong> · <span class="badge b-neutral">${esc(d.Group)}</span> ${esc(d.Block)}${d.UDISE ? ` · <span class="mono">${esc(d.UDISE)}</span>` : ''}<div class="tiny muted">${esc(d.Email)} · ${esc(d.AccessStatus || 'Synced')}</div></span>
            <button type="button" class="btn btn-danger-outline btn-xs" data-dir-del="${esc(d.EntryId)}">Remove</button>
          </div>
        `).join('')}</div>
      `;
      $('dirTplBtn').addEventListener('click', downloadDirectoryTemplateCsv);
      $('dirCsvFile').addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const rows = parseSimpleCsv(await f.text());
        if (!rows.length) { toast('No data rows found in CSV.'); return; }
        try {
          const imp = await apiCall('directory.import', { rows });
          $('dirImportOut').innerHTML = `<div class="snippet" style="margin-bottom:10px">${esc(imp.message || '')}${imp.errors && imp.errors.length ? '<br>' + imp.errors.slice(0, 15).map((x) => `Row ${x.row}: ${esc(x.reason)}`).join('<br>') : ''}</div>`;
          toast(imp.message || 'Import complete.');
        } catch (err) { toast(err.message); }
      });
      $('dirAddForm').addEventListener('submit', (e) => {
        e.preventDefault();
        withBusy($('drSaveBtn'), async () => {
          try {
            const r = await apiCall('directory.save', {
              group: $('drGrp').value, block: $('drBlk').value, fullName: $('drName').value.trim(),
              schoolOrOffice: $('drSch').value.trim(), udise: $('drUdise').value.trim(),
              whatsAppNo: $('drWa').value.trim(), email: $('drEm').value.trim()
            });
            toast(r.message || 'Saved.');
            openDeoDirectoryDrawer();
          } catch (err) { toast(err.message); }
        });
      });
      $('drawerBody').querySelectorAll('[data-dir-del]').forEach((btn) => {
        btn.addEventListener('click', () => withBusy(btn, async () => {
          try {
            await apiCall('directory.delete', { entryId: btn.dataset.dirDel });
            openDeoDirectoryDrawer();
          } catch (err) { toast(err.message); }
        }));
      });
    } catch (err) {
      $('drawerBody').innerHTML = `<div class="field-warn">${esc(err.message)}</div>`;
    }
  }

  async function openOwnerToolsDrawer() {
    $('drawerTitle').textContent = 'Owner Tools';
    $('drawerBody').innerHTML = '<p class="small muted">Loading owner tools…</p>';
    $('drawerBackdrop').hidden = false;
    try {
      const info = await apiCall('owner.links', {});
      $('drawerBody').innerHTML = `
        <div class="rcp-list" style="margin-bottom:14px">
          ${info.databaseUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(info.databaseUrl)}" target="_blank" rel="noopener">Open Database Sheet</a>` : ''}
          ${info.rootFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(info.rootFolderUrl)}" target="_blank" rel="noopener">Open Root Drive Folder</a>` : ''}
          ${info.publicFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(info.publicFolderUrl)}" target="_blank" rel="noopener">Public Folder</a>` : ''}
          ${info.privateFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(info.privateFolderUrl)}" target="_blank" rel="noopener">Private Folder</a>` : ''}
          ${info.backupsFolderUrl ? `<a class="btn btn-secondary btn-sm" href="${esc(info.backupsFolderUrl)}" target="_blank" rel="noopener">Backups Folder</a>` : ''}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px">
          <button type="button" class="btn btn-sm" id="owSyncBtn">Refresh access now</button>
          <button type="button" class="btn btn-secondary btn-sm" id="owTrigBtn">Install all timers</button>
          <button type="button" class="btn btn-secondary btn-sm" id="owBackupBtn">Run backup now</button>
        </div>
        <div class="field-warn" style="margin-bottom:8px"><strong>Danger zone</strong> — both actions save a backup copy first and require typing <code>DELETE ALL</code>.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-danger-outline btn-sm" id="owAfreshBtn">Start afresh</button>
          <button type="button" class="btn btn-danger-outline btn-sm" id="owClearLogsBtn">Clear logs</button>
        </div>
      `;
      $('owSyncBtn').addEventListener('click', () => withBusy($('owSyncBtn'), async () => { const r = await apiCall('owner.refreshAccess', {}); toast(`Synced ${r.synced || 0} directory, revoked ${r.revoked || 0} expired link(s).`); }));
      $('owTrigBtn').addEventListener('click', () => withBusy($('owTrigBtn'), async () => { await apiCall('owner.installTriggers', {}); toast('Installed all background triggers (5-min feed, 10-min inbox, 15-min access sync, 8 AM reminders, 2 AM backup).'); }));
      $('owBackupBtn').addEventListener('click', () => withBusy($('owBackupBtn'), async () => { await apiCall('owner.backupNow', {}); toast('Backup completed (keeping last 7 DB copies).'); }));
      $('owAfreshBtn').addEventListener('click', () => withBusy($('owAfreshBtn'), async () => {
        const conf = window.prompt('Type DELETE ALL to clear all documents, letters, and registers (a backup copy is saved first):');
        if (conf !== 'DELETE ALL') return;
        const r = await apiCall('owner.startAfresh', { confirmation: conf });
        toast(r.message || 'Reset complete.');
      }));
      $('owClearLogsBtn').addEventListener('click', () => withBusy($('owClearLogsBtn'), async () => {
        const conf = window.prompt('Type DELETE ALL to clear audit logs (a backup copy is saved first):');
        if (conf !== 'DELETE ALL') return;
        const r = await apiCall('owner.clearLogs', { confirmation: conf });
        toast(r.message || 'Logs cleared.');
      }));
    } catch (err) {
      $('drawerBody').innerHTML = `<div class="field-warn">${esc(err.message)}</div>`;
    }
  }

  /* -------------------- View: Saved (Device-Only Favourites) -------------------- */
  function renderSaved() {
    const ids = getSavedIds();
    const allDocs = publicDocuments();
    const savedDocs = ids.map((id) => allDocs.find((d) => String(d.id) === String(id))).filter(Boolean);
    const S = STR.SAVED || {};
    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${esc(S.TITLE || 'Saved on this device')}</h1>
          <p>${esc(S.SUB || 'Favourites are stored only on this phone or computer.')}</p>
        </div>
        ${savedDocs.length ? `<div class="head-actions"><button type="button" class="btn btn-secondary btn-sm" id="clearSavedBtn">Clear saved</button></div>` : ''}
      </div>
      ${savedDocs.length ? `
        <div class="cards-grid">${savedDocs.map((d) => `
          <article class="doc-card">
            <div class="doc-card-top">
              <span class="serial-stamp">${esc(d.serial)}</span>
              <span class="badge b-neutral">${esc(d.format)}</span>
            </div>
            <h3 data-open-pub="${esc(d.id)}">${esc(d.title)}</h3>
            <div class="doc-meta">
              <span>${esc(d.office)}</span>
              ${d.dateLabel ? `<span class="mono">${esc(d.dateLabel)}</span>` : ''}
            </div>
            <div class="doc-actions">
              <button type="button" class="btn btn-sm" data-open-pub="${esc(d.id)}">View details</button>
              <button type="button" class="btn btn-secondary btn-sm btn-saved saved" data-toggle-save="${esc(d.id)}">${icon('bookmarkFill', 'sm')}<span>Saved</span></button>
              <button type="button" class="btn btn-ghost btn-sm" data-wa-share="${esc(d.id)}">WhatsApp</button>
            </div>
          </article>`).join('')}</div>
      ` : `
        <div class="empty-state">
          <p style="margin:0 0 12px">${esc(S.EMPTY || 'Nothing saved yet. Tap Save on any public document to keep it here for quick offline access.')}</p>
          <button type="button" class="btn btn-sm" data-nav="public">Browse public documents</button>
        </div>
      `}
    `;
    const clr = $('clearSavedBtn');
    if (clr) {
      clr.addEventListener('click', () => {
        try { localStorage.setItem(SAVED_KEY, '[]'); } catch (e) {}
        renderAll();
        toast('Cleared saved documents on this device.');
      });
    }
  }

  /* -------------------- View: More Hub -------------------- */
  function renderMore() {
    const loggedIn = !!state.user;
    const N = STR.NAV || {};
    const theme = readThemePref();
    const curOff = loggedIn ? activeOffice() : null;
    const curMem = loggedIn ? state.memberships.find((m) => m.officeId === state.activeOfficeId) : null;

    $('mainContent').innerHTML = `
      <div class="view-head">
        <div>
          <h1>${esc(N.MORE || 'More')}</h1>
          <p>${loggedIn ? `${esc(state.user.fullName)} · ${esc(state.user.email)}${curOff ? ` · ${esc(curOff.ShortName)} (${esc(roleLabel(curMem && curMem.role))})` : ''}` : 'Samagra Shiksha · DIET Saru, Chamba (H.P.)'}</p>
        </div>
      </div>

      ${loggedIn ? `
        <div class="hub-list" style="margin-bottom:14px">
          <button type="button" class="hub-row" data-nav="verbal"><span class="hub-row-left">${icon('clock')}<span><strong>${esc(N.VERBAL || 'Verbal Directions')}</strong><div class="hub-row-sub">Quick capture: who, what, due date</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="draft"><span class="hub-row-left">${icon('edit')}<span><strong>${esc(N.DRAFT || 'Write a Letter')}</strong><div class="hub-row-sub">AI drafting &amp; official letterhead PDF</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="search"><span class="hub-row-left">${icon('search')}<span><strong>${esc(N.SEARCH || 'Search')}</strong><div class="hub-row-sub">Search numbers, subjects, and scanned text</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="admin"><span class="hub-row-left">${icon('users')}<span><strong>${esc(N.ADMIN || 'Staff & Offices')}</strong><div class="hub-row-sub">Office letterheads, interventions, and staff</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="public"><span class="hub-row-left">${icon('globe')}<span><strong>${esc(N.PUBLIC_SITE || 'Public Website')}</strong><div class="hub-row-sub">View published circulars as a visitor</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="saved"><span class="hub-row-left">${icon('bookmark')}<span><strong>${esc(N.SAVED || 'Saved')}</strong><div class="hub-row-sub">${getSavedIds().length} item(s) saved on this device</div></span></span>${icon('chevronRight', 'sm')}</button>
        </div>
      ` : `
        <div class="hub-list" style="margin-bottom:14px">
          <button type="button" class="hub-row" data-nav="_signin"><span class="hub-row-left">${icon('users')}<span><strong>${esc((STR.AUTH && STR.AUTH.SIGN_IN_GOOGLE) || 'Sign in with Google')}</strong><div class="hub-row-sub">Open your office desk and registers</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="public"><span class="hub-row-left">${icon('globe')}<span><strong>Public Circulars</strong><div class="hub-row-sub">Browse all published office documents</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-nav="saved"><span class="hub-row-left">${icon('bookmark')}<span><strong>${esc(N.SAVED || 'Saved')}</strong><div class="hub-row-sub">${getSavedIds().length} item(s) saved on this device</div></span></span>${icon('chevronRight', 'sm')}</button>
        </div>
      `}

      <div class="hub-list" style="margin-bottom:14px">
        <div class="hub-row hub-row-wrap" style="cursor:default">
          <span class="hub-row-left">${icon('sun')}<span><strong>Appearance</strong><div class="hub-row-sub">Follows your phone setting by default</div></span></span>
          <div class="theme-seg" role="group" aria-label="Theme">
            <button type="button" class="${theme === 'system' ? 'active' : ''}" data-theme-pick="system">Auto</button>
            <button type="button" class="${theme === 'light' ? 'active' : ''}" data-theme-pick="light">Light</button>
            <button type="button" class="${theme === 'dark' ? 'active' : ''}" data-theme-pick="dark">Dark</button>
          </div>
        </div>
        ${state.installPrompt ? `<button type="button" class="hub-row" data-install-app="1"><span class="hub-row-left">${icon('download')}<span><strong>Install DakMitra app</strong><div class="hub-row-sub">Opens full screen from your home screen</div></span></span>${icon('chevronRight', 'sm')}</button>` : ''}
      </div>

      ${loggedIn ? `
        <div class="hub-list">
          <button type="button" class="hub-row" data-switch-account="1"><span class="hub-row-left">${icon('users')}<span><strong>${esc(N.SWITCH_ACCOUNT || 'Switch account')}</strong><div class="hub-row-sub">Pick another Google account without leaving Gmail</div></span></span>${icon('chevronRight', 'sm')}</button>
          <button type="button" class="hub-row" data-exit-public="1"><span class="hub-row-left">${icon('logout')}<span><strong>${esc(N.EXIT_PUBLIC || 'Exit to website')}</strong><div class="hub-row-sub">Sign out and return to public circulars</div></span></span>${icon('chevronRight', 'sm')}</button>
        </div>
      ` : ''}
    `;
  }

  /* -------------------- Mobile Bottom Quick-Actions Sheet (+) -------------------- */
  function openActionSheet() {
    const A = STR.ACTIONS_SHEET || {};
    $('actionSheetTitle').textContent = A.TITLE || 'Quick actions';
    $('actionSheetList').innerHTML = [
      { id: 'upload', ico: 'upload', title: A.UPLOAD || 'Upload document', sub: A.UPLOAD_SUB || 'File a received letter or circular (PDF, image, Office)' },
      { id: 'scan', ico: 'camera', title: A.SCAN || 'Scan pages', sub: A.SCAN_SUB || 'Open camera to capture a letter scan' },
      { id: 'letter', ico: 'edit', title: A.NEW_LETTER || 'New letter', sub: A.NEW_LETTER_SUB || 'Write with AI in official HP format' },
      { id: 'send', ico: 'send', title: A.SEND_ACTION || 'Send a letter for action', sub: A.SEND_ACTION_SUB || 'Despatch a letter to blocks or offices' }
    ].map((it) => `
      <button type="button" class="sheet-item" data-sheet-action="${it.id}">
        <span class="sheet-item-icon">${icon(it.ico)}</span>
        <span>
          <div class="sheet-item-title">${esc(it.title)}</div>
          <div class="sheet-item-sub">${esc(it.sub)}</div>
        </span>
      </button>
    `).join('');
    $('actionSheet').hidden = false;
  }
  function closeActionSheet() { $('actionSheet').hidden = true; }

  /* -------------------- Router, Back Button History & Scroll Restore -------------------- */
  function navigateTo(target, opts) {
    const options = opts || {};
    if (state.view && state.view !== target) {
      state.scrollPositions[state.view] = window.scrollY || 0;
    }
    const prev = state.view;
    state.view = target;
    if (!options.fromPop) {
      const hState = { view: target };
      if (options.replace) history.replaceState(hState, '');
      else if (prev !== target) history.pushState(hState, '');
    }
    renderNav();
    renderView({ restoreScroll: !!options.fromPop });
  }

  function renderView(opts) {
    const options = opts || {};
    if (state.view === 'public') renderPublic();
    else if (state.view === 'search') renderSearch();
    else if (state.view === 'saved') renderSaved();
    else if (state.view === 'more') renderMore();
    else if (!state.user) {
      const intended = state.view;
      state.view = 'public';
      renderPublic();
      openAuthModal(intended);
      return;
    }
    else if (state.view === 'desk') renderDesk();
    else if (state.view === 'docs') renderDocuments();
    else if (state.view === 'inward') renderInward();
    else if (state.view === 'outward') renderOutward();
    else if (state.view === 'verbal') renderVerbal();
    else if (state.view === 'draft') renderDraft();
    else if (state.view === 'admin') renderAdmin();

    const targetY = options.restoreScroll ? (state.scrollPositions[state.view] || 0) : 0;
    window.scrollTo({ top: targetY, behavior: 'instant' });
  }
  function renderAll() { renderNav(); renderView(); }

  window.addEventListener('popstate', (ev) => {
    // Close any open sheet/modal/drawer first instead of leaving the app
    if ($('actionSheet') && !$('actionSheet').hidden) { closeActionSheet(); history.pushState({ view: state.view }, ''); return; }
    if ($('rcpModal') && !$('rcpModal').hidden) { $('rcpModal').hidden = true; history.pushState({ view: state.view }, ''); return; }
    if ($('drawerBackdrop') && !$('drawerBackdrop').hidden) { $('drawerBackdrop').hidden = true; history.pushState({ view: state.view }, ''); return; }
    if ($('authModal') && !$('authModal').hidden) { $('authModal').hidden = true; history.pushState({ view: state.view }, ''); return; }
    const target = (ev.state && ev.state.view) || (state.user ? 'desk' : 'public');
    navigateTo(target, { fromPop: true });
  });

  document.addEventListener('click', (e) => {
    const openSheetBtn = e.target.closest('[data-open-sheet]');
    if (openSheetBtn) { openActionSheet(); return; }

    const sheetAct = e.target.closest('[data-sheet-action]');
    if (sheetAct) {
      const act = sheetAct.dataset.sheetAction;
      closeActionSheet();
      if (act === 'upload') {
        state.docsTab = 'upload';
        state.wizard.step = 1;
        navigateTo('docs');
      } else if (act === 'scan') {
        state.docsTab = 'upload';
        state.wizard.step = 1;
        navigateTo('docs');
        setTimeout(() => { const f = $('wizScanInput'); if (f) f.click(); }, 150);
      } else if (act === 'letter') navigateTo('draft');
      else if (act === 'send') {
        navigateTo('letters');
        setTimeout(() => openAssignLetterDrawer(), 120);
      }
      return;
    }

    const shareBtn = e.target.closest('[data-smart-share]');
    if (shareBtn) {
      const doc = publicDocuments().find((d) => d.id === shareBtn.dataset.smartShare);
      smartShareDoc(doc);
      return;
    }

    const likeBtn = e.target.closest('[data-like-doc]');
    if (likeBtn) {
      handleToggleLike(likeBtn.dataset.likeDoc);
      return;
    }

    const saveBtn = e.target.closest('[data-toggle-save]');
    if (saveBtn) {
      const saved = toggleSavedDoc(saveBtn.dataset.toggleSave);
      toast(saved ? 'Saved on this device.' : 'Removed from saved.');
      renderAll();
      return;
    }

    const themeBtn = e.target.closest('[data-theme-pick]');
    if (themeBtn) {
      applyTheme(themeBtn.dataset.themePick);
      renderMore();
      return;
    }

    if (e.target.closest('[data-switch-account]')) { switchAccount(); return; }
    if (e.target.closest('[data-exit-public]')) { $('authBtn').click(); return; }
    if (e.target.closest('[data-install-app]')) {
      if (state.installPrompt) {
        state.installPrompt.prompt();
        state.installPrompt = null;
        $('installBtn').hidden = true;
        if (state.view === 'more') renderMore();
      }
      return;
    }

    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const target = nav.dataset.nav;
      if (target === '_signin') { openAuthModal('desk'); return; }
      navigateTo(target);
      return;
    }
    const pub = e.target.closest('[data-open-pub]');
    if (pub) { e.preventDefault(); openPublicDrawer(pub.dataset.openPub); return; }

    const copy = e.target.closest('[data-copy-link]');
    if (copy) {
      const url = `${location.origin}${location.pathname}?doc=${encodeURIComponent(copy.dataset.copyLink)}`;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('Link copied to clipboard!'));
      else toast(url);
      return;
    }
    const wa = e.target.closest('[data-wa-share]');
    if (wa) {
      const doc = publicDocuments().find((d) => d.id === wa.dataset.waShare);
      if (doc) {
        const url = `${location.origin}${location.pathname}?doc=${encodeURIComponent(doc.id)}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(`${doc.title}\n${doc.serial} · DakMitra\n${url}`)}`, '_blank', 'noopener');
      }
      return;
    }
    const vDraft = e.target.closest('[data-verbal-draft]');
    if (vDraft) {
      const item = (state.data.verbal || []).find((v) => v.DirectionId === vDraft.dataset.verbalDraft);
      if (item) {
        state.draftForm.format = 'Letter';
        state.draftForm.subject = item.What.slice(0, 120);
        state.draftForm.addresseeText = item.WhoName || state.draftForm.addresseeText;
        state.draftForm.interventionId = item.InterventionId || '';
        state.draftForm.keyPoints = item.What;
        state.draftForm.linkedInwardId = '';
        state.draftForm.linkedDispatchId = '';
        state.draftForm.refContext = '';
        state.draftForm.refFile = null;
        state.draftForm.draftId = '';
        state.draftForm.status = '';
        state.draftForm.bodyText = sampleDraftText('Letter', state.draftForm.subject, state.draftForm.addresseeText);
        state.view = 'draft';
        renderAll();
        toast('Opened AI Draft pre-filled from verbal direction.');
      }
      return;
    }
    const done = e.target.closest('[data-verbal-done]');
    if (done) {
      const id = done.dataset.verbalDone;
      withBusy(done, async () => {
        try {
          if (IS_DEMO) {
            const item = (state.data.verbal || []).find((v) => v.DirectionId === id);
            if (item) item.Status = 'Done';
            persistDemo();
          } else {
            await apiCall('verbal.status', { directionId: id, status: 'Done' });
            await refreshWorkspaceLive();
          }
          renderAll(); toast('Marked verbal direction done.');
        } catch (err) { toast(err.message); }
      });
      return;
    }
    const ver = e.target.closest('[data-verify-inw]');
    if (ver) {
      const id = ver.dataset.verifyInw;
      withBusy(ver, async () => {
        try {
          if (IS_DEMO) {
            const row = (state.data.inward || []).find((r) => r.EntryId === id);
            if (row) { row.OcrReviewedBy = state.user.email; row.OcrReviewedAt = todayIso(); }
            persistDemo();
          } else {
            await apiCall('inward.verifyOcr', { entryId: id });
            await refreshWorkspaceLive();
          }
          renderAll(); toast('OCR details verified.');
        } catch (err) { toast(err.message); }
      });
      return;
    }
    const incBtn = e.target.closest('[data-inc-action]');
    if (incBtn) {
      const [rowId, status] = incBtn.dataset.incAction.split('|');
      if (status === 'Replied') {
        const inc = incomingForActiveOffice().find((x) => x.rowId === rowId);
        $('drawerTitle').textContent = `Send Reply · ${inc ? inc.dispatchNo : ''}`;
        $('drawerBody').innerHTML = `
          <p class="small muted" style="margin:0 0 12px">${inc ? esc(inc.subject) : 'Attach your short reply note and optional scanned reply copy (saved in the intervention Drive folder).'}</p>
          <form id="replyForm" class="form-grid">
            <div class="field form-full">
              <label for="replyNote">Reply note / summary *</label>
              <textarea id="replyNote" required placeholder="Brief summary of action taken or compliance submitted..."></textarea>
            </div>
            <div class="field form-full">
              <label for="replyFile">Optional scanned reply (PDF / JPG / PNG)</label>
              <input id="replyFile" type="file" accept="image/*,application/pdf" capture="environment">
            </div>
            <div class="form-full" style="display:flex;justify-content:flex-end;gap:8px">
              <button type="button" class="btn btn-secondary btn-sm" id="cancelReplyBtn">Cancel</button>
              <button type="submit" class="btn btn-sage btn-sm" id="submitReplyBtn">Submit Reply</button>
            </div>
          </form>
        `;
        $('drawerBackdrop').hidden = false;
        $('cancelReplyBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
        $('replyForm').addEventListener('submit', (ev) => {
          ev.preventDefault();
          withBusy($('submitReplyBtn'), async () => {
            const note = $('replyNote').value.trim();
            const fileObj = $('replyFile').files && $('replyFile').files[0];
            try {
              if (IS_DEMO) {
                (state.data.outward || []).forEach((o) => {
                  const r = (o.recipients || []).find((x) => x.RowId === rowId);
                  if (r) { r.Status = 'Replied'; r.ReplyNote = note; r.RepliedAt = todayIso(); }
                });
                persistDemo();
              } else {
                const payload = { rowId, status: 'Replied', note };
                if (fileObj) payload.file = await readFileAsBase64(fileObj);
                await apiCall('outward.recipientStatus', payload);
                await refreshWorkspaceLive();
              }
              $('drawerBackdrop').hidden = true;
              renderAll(); toast('Reply submitted with note.');
            } catch (err) { toast(err.message); }
          });
        });
        return;
      }
      withBusy(incBtn, async () => {
        try {
          if (IS_DEMO) {
            (state.data.outward || []).forEach((o) => {
              const r = (o.recipients || []).find((x) => x.RowId === rowId);
              if (r) r.Status = status;
            });
            persistDemo();
          } else {
            await apiCall('outward.recipientStatus', { rowId, status });
            await refreshWorkspaceLive();
          }
          renderAll(); toast(`Marked incoming letter ${status}.`);
        } catch (err) { toast(err.message); }
      });
    }
  });

  document.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-rcp-status]');
    if (sel) {
      const [did, rid] = sel.dataset.rcpStatus.split('|');
      const status = sel.value;
      (async () => {
        try {
          if (IS_DEMO) {
            const out = (state.data.outward || []).find((o) => o.DispatchId === did);
            const rcp = out && (out.recipients || []).find((r) => r.RowId === rid);
            if (rcp) rcp.Status = status;
            persistDemo();
          } else {
            await apiCall('outward.recipientStatus', { rowId: rid, status });
            await refreshWorkspaceLive();
          }
          renderNav(); renderOutward();
          toast(`Updated status → ${status}`);
        } catch (err) { toast(err.message); }
      })();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('authModal').hidden = true; $('drawerBackdrop').hidden = true; $('rcpModal').hidden = true; }
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      const searchBox = $('pubQ') || $('arcQ');
      if (searchBox) { e.preventDefault(); searchBox.focus(); }
    }
  });

  document.addEventListener('DOMContentLoaded', async () => {
    state.data = IS_DEMO
      ? loadDemoState()
      : { offices: [], officeStaff: [], people: [], interventions: [], categories: [], inward: [], outward: [], incomingDispatches: [], verbal: [], drafts: [], recipientDirectory: [] };
    $('authBtn').addEventListener('click', async () => {
      if (state.user) {
        if (!IS_DEMO && state.session) { try { await apiCall('auth.signOut', {}); } catch (e) { /* ignore */ } }
        if (window.google && window.google.accounts && window.google.accounts.id) {
          try { window.google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
        }
        clearLiveSession();
        state.view = 'public';
        renderAll();
        toast('Signed out.');
      } else openAuthModal();
    });
    $('closeAuthBtn').addEventListener('click', () => { $('authModal').hidden = true; });
    $('googleDemoBtn').addEventListener('click', handleDemoGoogleSignIn);
    $('closeDrawerBtn').addEventListener('click', () => { $('drawerBackdrop').hidden = true; });
    $('drawerBackdrop').addEventListener('click', (e) => { if (e.target === $('drawerBackdrop')) $('drawerBackdrop').hidden = true; });

    $('closeRcpBtn').addEventListener('click', () => { $('rcpModal').hidden = true; });
    $('rcpModal').addEventListener('click', (e) => { if (e.target === $('rcpModal')) $('rcpModal').hidden = true; });
    $('rcpSearchInput').addEventListener('input', (e) => {
      rcpPicker.query = e.target.value;
      renderRecipientPicker();
    });
    $('rcpNumberedChk').addEventListener('change', (e) => { rcpPicker.numbered = e.target.checked; });
    $('rcpQuickGroups').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rcp-grp]');
      if (!btn) return;
      const grp = btn.dataset.rcpGrp;
      const buckets = getAllRecipientBuckets();
      const allBpoOn = buckets.bpos.length > 0 && buckets.bpos.every((n) => rcpPicker.selected.has(n));
      const allBeeoOn = buckets.beeos.length > 0 && buckets.beeos.every((n) => rcpPicker.selected.has(n));
      if (grp === 'ALL_BPO') {
        if (allBpoOn) {
          rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BPO);
          buckets.bpos.forEach((n) => rcpPicker.selected.delete(n));
        } else {
          rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BPO);
          buckets.bpos.forEach((n) => rcpPicker.selected.add(n));
        }
      } else if (grp === 'ALL_BEEO') {
        if (allBeeoOn) {
          rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BEEO);
          buckets.beeos.forEach((n) => rcpPicker.selected.delete(n));
        } else {
          rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BEEO);
          buckets.beeos.forEach((n) => rcpPicker.selected.add(n));
        }
      } else if (grp === 'BOTH') {
        const bothOn = allBpoOn && allBeeoOn;
        if (bothOn) {
          rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BPO);
          rcpPicker.selected.delete(RCP_GROUP_LABELS.ALL_BEEO);
          buckets.bpos.concat(buckets.beeos).forEach((n) => rcpPicker.selected.delete(n));
        } else {
          rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BPO);
          rcpPicker.selected.add(RCP_GROUP_LABELS.ALL_BEEO);
          buckets.bpos.concat(buckets.beeos).forEach((n) => rcpPicker.selected.add(n));
        }
      } else if (grp === 'HQ') {
        const allOn = buckets.hq.every((n) => rcpPicker.selected.has(n));
        buckets.hq.forEach((n) => { if (allOn) rcpPicker.selected.delete(n); else rcpPicker.selected.add(n); });
      }
      renderRecipientPicker();
    });
    $('rcpListBody').addEventListener('change', (e) => {
      const chk = e.target.closest('input[data-rcp-name]');
      if (!chk) return;
      const buckets = getAllRecipientBuckets();
      const name = chk.dataset.rcpName;
      if (name === RCP_GROUP_LABELS.ALL_BPO) {
        if (chk.checked) {
          rcpPicker.selected.add(name);
          buckets.bpos.forEach((n) => rcpPicker.selected.add(n));
        } else {
          rcpPicker.selected.delete(name);
          buckets.bpos.forEach((n) => rcpPicker.selected.delete(n));
        }
      } else if (name === RCP_GROUP_LABELS.ALL_BEEO) {
        if (chk.checked) {
          rcpPicker.selected.add(name);
          buckets.beeos.forEach((n) => rcpPicker.selected.add(n));
        } else {
          rcpPicker.selected.delete(name);
          buckets.beeos.forEach((n) => rcpPicker.selected.delete(n));
        }
      } else {
        if (chk.checked) rcpPicker.selected.add(name);
        else rcpPicker.selected.delete(name);
        syncRecipientGroupFlags(buckets);
      }
      renderRecipientPicker();
    });
    const addNewRecipientFromModal = () => withBusy($('rcpAddNewBtn'), async () => {
      const raw = $('rcpNewInput').value.trim();
      const clean = cleanRecipientLine(raw);
      if (!clean) { toast('Enter a valid recipient name.'); return; }
      try {
        await saveRecipientsToDirectory([clean], rcpPicker.target === 'copy');
        rcpPicker.selected.add(clean);
        $('rcpNewInput').value = '';
        renderRecipientPicker();
        toast(`Saved "${clean}" to DispatchRecipients.`);
      } catch (err) { toast(err.message); }
    });
    $('rcpAddNewBtn').addEventListener('click', addNewRecipientFromModal);
    $('rcpNewInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addNewRecipientFromModal(); } });
    $('rcpClearBtn').addEventListener('click', () => { rcpPicker.selected.clear(); renderRecipientPicker(); });
    $('rcpApplyBtn').addEventListener('click', () => {
      const ordered = buildAppliedRecipientLines(getAllRecipientBuckets());
      const formatted = formatSelectedRecipients(ordered, rcpPicker.numbered);
      if (rcpPicker.target === 'copy') state.draftForm.copyToText = formatted;
      else state.draftForm.addresseeText = formatted;
      $('rcpModal').hidden = true;
      renderDraft();
      toast(`Updated ${rcpPicker.target === 'copy' ? 'Copy to' : 'Addressee (To)'} (${ordered.length}).`);
    });

    $('officeSwitcher').addEventListener('change', async (e) => {
      const targetId = e.target.value;
      try {
        if (!IS_DEMO) {
          await apiCall('auth.switchOffice', { officeId: targetId });
          await refreshWorkspaceLive();
        } else {
          state.activeOfficeId = targetId;
        }
        state.ocrDraft = null;
        state.searchResultsLive = null;
        state.draftForm.signatoryName = '';
        state.draftForm.linkedInwardId = '';
        state.draftForm.linkedDispatchId = '';
        state.draftForm.refContext = '';
        state.draftForm.showAllOfficeLetters = false;
        state.draftForm.refFile = null;
        state.draftForm.draftId = '';
        state.draftForm.status = '';
        renderAll();
        toast(`Switched office to ${activeOffice().ShortName}`);
      } catch (err) { toast(err.message); }
    });
    $('brandHome').addEventListener('click', (e) => { e.preventDefault(); navigateTo(state.user ? 'desk' : 'public'); });
    $('closeSheetBtn').addEventListener('click', closeActionSheet);
    $('actionSheet').addEventListener('click', (e) => { if (e.target === $('actionSheet')) closeActionSheet(); });
    $('updateReloadBtn').addEventListener('click', () => {
      if (state.swWaiting) state.swWaiting.postMessage('SKIP_WAITING');
      else location.reload();
    });

    window.addEventListener('beforeinstallprompt', (ev) => {
      ev.preventDefault();
      state.installPrompt = ev;
      $('installBtn').hidden = false;
      if (state.view === 'more') renderMore();
    });
    $('installBtn').addEventListener('click', () => {
      if (!state.installPrompt) return;
      state.installPrompt.prompt();
      state.installPrompt = null;
      $('installBtn').hidden = true;
    });
    if ('serviceWorker' in navigator) {
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!swReloading && state.swWaiting) {
          swReloading = true;
          location.reload();
        }
      });
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then((reg) => {
          const showUpdate = (worker) => {
            state.swWaiting = worker;
            const U = STR.UPDATE || {};
            $('updateBannerText').textContent = U.AVAILABLE || 'A new version of DakMitra is available.';
            $('updateReloadBtn').textContent = U.RELOAD || 'Update';
            $('updateBanner').hidden = false;
          };
          if (reg.waiting && navigator.serviceWorker.controller) {
            showUpdate(reg.waiting);
          }
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                showUpdate(installing);
              }
            });
          });
        }).catch(() => {});
      });
    }

    if (!IS_DEMO) {
      loadPublicFeedLive();
      const savedSess = readLiveSession();
      if (savedSess) {
        state.session = savedSess;
        try {
          await refreshWorkspaceLive();
          startPolling();
          state.view = 'desk';
        } catch (e) { clearLiveSession(); }
      }
    }

    history.replaceState({ view: state.view }, '');
    renderAll();
    const docParam = new URLSearchParams(location.search).get('doc');
    if (docParam) openPublicDrawer(docParam);
  });
})();
