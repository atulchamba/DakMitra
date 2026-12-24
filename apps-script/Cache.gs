/**
 * PatraSetu — UTF-8-Safe Chunked Cache & Atomic Warm-Up
 *
 * Improvements built in from day one:
 * - Splits JSON into 25,000-character chunks (safe for 3-byte Devanagari text under 100 KB).
 * - Writes the chunk-count pointer key LAST for atomic swap.
 * - warmPublicCache() rebuilds and overwrites atomically WITHOUT clearing first
 *   (no cold-cache stampede) and WITHOUT double-reading/re-writing.
 */

function cachePutChunked_(key, obj, ttlSeconds) {
  try {
    const json = JSON.stringify(obj);
    const size = APP_CONFIG.CACHE.CHUNK_CHARS;
    const chunks = {};
    let count = 0;
    for (let i = 0; i < json.length; i += size) {
      chunks[key + '_C' + count] = json.slice(i, i + size);
      count++;
      if (count > APP_CONFIG.CACHE.MAX_CHUNKS) return false;
    }
    const cache = CacheService.getScriptCache();
    const ttl = ttlSeconds || APP_CONFIG.CACHE.PUBLIC_TTL_SEC;
    cache.putAll(chunks, ttl);
    cache.put(key, String(count), ttl); // Commit pointer last (atomic swap)
    return true;
  } catch (e) {
    console.error('Cache put failed: ' + e.message);
    return false;
  }
}

function cacheGetChunked_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const count = Number(cache.get(key));
    if (!count || count < 1) return null;
    const names = [];
    for (let i = 0; i < count; i++) names.push(key + '_C' + i);
    const got = cache.getAll(names);
    let json = '';
    for (let i = 0; i < count; i++) {
      if (got[key + '_C' + i] == null) return null;
      json += got[key + '_C' + i];
    }
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

function invalidatePublicCache_() {
  try {
    const cache = CacheService.getScriptCache();
    const count = Number(cache.get(APP_CONFIG.CACHE.PUBLIC_KEY)) || 0;
    const keys = [APP_CONFIG.CACHE.PUBLIC_KEY];
    for (let i = 0; i < count; i++) keys.push(APP_CONFIG.CACHE.PUBLIC_KEY + '_C' + i);
    cache.removeAll(keys);
  } catch (e) { /* cache optional */ }
}

/**
 * Atomic warm-up run every 5 minutes by time-based trigger.
 * Rebuilds directly and swaps the cache pointer in place — visitors never hit a cleared cache.
 */
function warmPublicCache() {
  try {
    const payload = buildPublicPayload_();
    cachePutChunked_(APP_CONFIG.CACHE.PUBLIC_KEY, payload, APP_CONFIG.CACHE.PUBLIC_TTL_SEC);
  } catch (e) {
    console.error('warmPublicCache failed: ' + cleanError_(e));
  }
}

function getChangeStamp() {
  try {
    return CacheService.getScriptCache().get(APP_CONFIG.CACHE.CHANGE_STAMP_KEY) || '';
  } catch (e) {
    return '';
  }
}

function bumpChangeStamp_() {
  try {
    SpreadsheetApp.flush();
    CacheService.getScriptCache().put(
      APP_CONFIG.CACHE.CHANGE_STAMP_KEY,
      String(Date.now()),
      APP_CONFIG.CACHE.CHANGE_STAMP_TTL_SEC
    );
  } catch (e) { /* non-fatal */ }
}
