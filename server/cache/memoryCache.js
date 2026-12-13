const DEFAULT_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

// In-memory cache storing validated UI components by stuck field name
const store = new Map();
let hits = 0;
let misses = 0;

function buildCacheKey(fieldName) {
  if (typeof fieldName !== "string") {
    return "";
  }
  return fieldName.trim().toLowerCase();
}

function get(key) {
  const entry = store.get(key);
  if (!entry) {
    misses += 1;
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    misses += 1;
    return null;
  }

  hits += 1;
  return entry.value;
}

function set(key, value, ttlMs = DEFAULT_TTL_MS) {
  if (!key) {
    return false;
  }

  // Evict oldest entry when cache reaches capacity
  if (!store.has(key) && store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    store.delete(oldestKey);
  }

  store.set(key, {
    value: value,
    expiresAt: Date.now() + ttlMs
  });
  return true;
}

function clear() {
  store.clear();
  hits = 0;
  misses = 0;
}

function stats() {
  return {
    size: store.size,
    hits: hits,
    misses: misses
  };
}

module.exports = {
  buildCacheKey,
  get,
  set,
  clear,
  stats,
  DEFAULT_TTL_MS,
  MAX_CACHE_ENTRIES
};
