/**
 * DakMitra — Core Helpers
 * Re-entrant script locking, crypto/session utilities, safe URL guards,
 * HTML escaping, and Asia/Kolkata date calculations.
 */

let PS_LOCK_DEPTH_ = 0;

/**
 * Acquires the shared script lock once per execution even if nested.
 * Always use this helper instead of calling LockService directly.
 */
function withLock_(fn, waitMs, busyFallback) {
  if (PS_LOCK_DEPTH_ > 0) return fn();
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(waitMs || 25000);
  if (!acquired) {
    if (arguments.length >= 3) return busyFallback;
    throw new Error('Another staff member is saving right now. Please wait a few seconds and try again.');
  }
  PS_LOCK_DEPTH_++;
  try {
    return fn();
  } finally {
    PS_LOCK_DEPTH_--;
    lock.releaseLock();
  }
}

function getProp_(key, fallback) {
  const val = PropertiesService.getScriptProperties().getProperty(key);
  return val == null || val === '' ? (fallback !== undefined ? fallback : '') : val;
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
}

function newId_(prefix) {
  return (prefix ? prefix + '-' : '') + Utilities.getUuid().slice(0, 8) + Date.now().toString(36).slice(-4);
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail_(email));
}

function normalizeText_(val) {
  return String(val == null ? '' : val).trim();
}

function normalizeRegNo_(val) {
  return String(val == null ? '' : val).trim().toUpperCase().replace(/\s+/g, ' ');
}

function escapeHtml_(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

function safeHttpsUrl_(url) {
  const s = normalizeText_(url);
  if (!s || s.length > 600) return '';
  if (!/^https:\/\/[^\s"'<>`]+$/i.test(s)) return '';
  const host = s.slice(8).split(/[/?#]/)[0];
  if (!host || host.indexOf('@') !== -1) return '';
  return s;
}

function safeDriveUrl_(url) {
  const s = safeHttpsUrl_(url);
  return /^https:\/\/(?:drive|docs)\.google\.com\//i.test(s) ? s : '';
}

function safeAssetUrl_(url) {
  const s = normalizeText_(url);
  if (!s) return '';
  if (/^icons\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(s)) return s;
  return safeHttpsUrl_(s);
}

function extractDriveFileId_(url) {
  const s = normalizeText_(url);
  if (!s) return '';
  const m1 = s.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m2 && /drive\.google\.com|docs\.google\.com/i.test(s)) return m2[1];
  return '';
}

function safeHexColor_(value, fallback) {
  const s = normalizeText_(value);
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : (fallback || '#132a2e');
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

function constantTimeEquals_(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i++) diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  return diff === 0;
}


function nowIso_() {
  return new Date().toISOString();
}

function todayDateIso_() {
  return Utilities.formatDate(new Date(), APP_CONFIG.TIME_ZONE, 'yyyy-MM-dd');
}

function currentYearStr_() {
  return Utilities.formatDate(new Date(), APP_CONFIG.TIME_ZONE, 'yyyy');
}

function formatDateDisplay_(iso) {
  if (!iso) return '';
  const d = iso instanceof Date ? iso : new Date(String(iso).length === 10 ? iso + 'T12:00:00+05:30' : iso);
  if (isNaN(d.getTime())) return String(iso);
  return Utilities.formatDate(d, APP_CONFIG.TIME_ZONE, 'dd MMM yyyy');
}

function addDaysIso_(isoDate, days) {
  const base = isoDate ? new Date(String(isoDate).slice(0, 10) + 'T12:00:00+05:30') : new Date();
  base.setDate(base.getDate() + Number(days || 0));
  return Utilities.formatDate(base, APP_CONFIG.TIME_ZONE, 'yyyy-MM-dd');
}

function isOverdue_(dueDateIso, status, closedStatuses) {
  if (!dueDateIso) return false;
  const closed = closedStatuses || ['Accepted', 'Done', 'Converted', 'Closed'];
  if (closed.indexOf(String(status || '')) !== -1) return false;
  return String(dueDateIso).slice(0, 10) < todayDateIso_();
}

function jsonOutput_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function cleanError_(err) {
  const msg = String(err && err.message ? err.message : err || 'Unexpected error.');
  if (/lock timeout|holding the lock/i.test(msg)) {
    return 'The register is busy saving another entry. Please retry in a few seconds.';
  }
  return msg;
}

function toBool_(value) {
  if (typeof value === 'boolean') return value;
  const s = String(value || '').trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1';
}

function assertInList_(value, allowed, fieldLabel) {
  if (allowed.indexOf(value) === -1) {
    throw new Error('Invalid ' + fieldLabel + ': "' + value + '". Allowed: ' + allowed.join(', '));
  }
  return value;
}

function parseJsonSafe_(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}

/**
 * Ensures uploaded base64 payload matches size and allowed MIME rules.
 */
function saveBase64ToFolder_(folderId, fileName, mimeType, base64Data) {
  const cleanMime = normalizeText_(mimeType).toLowerCase();
  if (APP_CONFIG.ALLOWED_MIMES.indexOf(cleanMime) === -1) {
    throw new Error('Unsupported file type: ' + cleanMime);
  }
  const b64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const bytes = Utilities.base64Decode(b64);
  if (!bytes || !bytes.length) throw new Error('Uploaded file appears empty.');
  if (bytes.length > APP_CONFIG.MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds 10 MB limit.');
  }
  const safeName = normalizeText_(fileName).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 140) || ('scan_' + Date.now());
  const blob = Utilities.newBlob(bytes, cleanMime, safeName);
  const folder = folderId ? DriveApp.getFolderById(folderId) : DriveApp.getFolderById(getProp_('ROOT_FOLDER_ID'));
  const file = folder.createFile(blob);
  return {
    fileId: file.getId(),
    fileName: file.getName(),
    fileUrl: 'https://drive.google.com/file/d/' + encodeURIComponent(file.getId()) + '/view'
  };
}
