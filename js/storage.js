/* ==========================================================================
   GYM 2027 — IndexedDB v1 Private Storage, Backup, Restore, CSV & Optional
   User-Provided GitHub PAT Sync (NEVER hardcoded, stored locally only).
   ========================================================================== */

const DB_NAME = "gym2027_personal_db";
const DB_VERSION = 1;
const PASSCODE_KEY = "gym2027_passcode_unlocked_v1";

export const STORES = [
  "profile",
  "settings",
  "planOverrides",
  "attendance",
  "workouts",
  "sets",
  "equipmentMeta",
  "measurements",
  "notes",
  "photos",
  "reminders",
  "checkpoint"
];

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("profile")) db.createObjectStore("profile", { keyPath: "id" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "id" });
      if (!db.objectStoreNames.contains("planOverrides")) db.createObjectStore("planOverrides", { keyPath: "date" });
      if (!db.objectStoreNames.contains("attendance")) db.createObjectStore("attendance", { keyPath: "date" });
      if (!db.objectStoreNames.contains("workouts")) db.createObjectStore("workouts", { keyPath: "id" });
      if (!db.objectStoreNames.contains("sets")) db.createObjectStore("sets", { keyPath: "id" });
      if (!db.objectStoreNames.contains("equipmentMeta")) db.createObjectStore("equipmentMeta", { keyPath: "id" });
      if (!db.objectStoreNames.contains("measurements")) db.createObjectStore("measurements", { keyPath: "id" });
      if (!db.objectStoreNames.contains("notes")) db.createObjectStore("notes", { keyPath: "id" });
      if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("reminders")) db.createObjectStore("reminders", { keyPath: "id" });
      if (!db.objectStoreNames.contains("checkpoint")) db.createObjectStore("checkpoint", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open local database"));
  });
  return dbPromise;
}

export async function dbGet(store, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGetAll(store) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function dbPut(store, record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error || new Error(`Failed saving to ${store}`));
    tx.onabort = () => reject(tx.error || new Error(`Save aborted for ${store}`));
  });
}

export async function dbDelete(store, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function dbClearStore(store) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function isPasscodeUnlocked() {
  try {
    if (localStorage.getItem(PASSCODE_KEY) === "1") return true;
  } catch {}
  try {
    const rec = await dbGet("settings", "passcode_unlock");
    if (rec?.unlocked) {
      try { localStorage.setItem(PASSCODE_KEY, "1"); } catch {}
      return true;
    }
  } catch {}
  return false;
}

export async function setPasscodeUnlocked() {
  try { localStorage.setItem(PASSCODE_KEY, "1"); } catch {}
  await dbPut("settings", { id: "passcode_unlock", unlocked: true, unlockedAt: new Date().toISOString() });
}

export async function getStorageStatus() {
  let usage = 0, quota = 0;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      usage = est.usage || 0;
      quota = est.quota || 0;
    }
  } catch {}
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  return { usageBytes: usage, quotaBytes: quota, persisted };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const [meta, b64] = dataUrl.split(",");
  const mime = /data:([^;]+);/.exec(meta)?.[1] || "application/octet-stream";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Build a versioned, lossless JSON backup of all IndexedDB stores. */
export async function exportFullBackup({ includeImages = false } = {}) {
  const data = {};
  for (const store of STORES) {
    const items = await dbGetAll(store);
    if (store === "photos") {
      if (!includeImages) {
        data[store] = [];
        continue;
      }
      const serialized = [];
      for (const item of items) {
        const copy = { ...item };
        if (item.blob instanceof Blob) {
          copy.dataUrl = await blobToDataUrl(item.blob);
          delete copy.blob;
        }
        serialized.push(copy);
      }
      data[store] = serialized;
    } else {
      data[store] = items;
    }
  }
  return {
    app: "gym2027",
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    includeImages,
    stores: data
  };
}

/** Validate a backup object safely before allowing any import. */
export function validateBackupObject(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") return { ok: false, errors: ["File is not a valid JSON object."] };
  if (raw.app !== "gym2027") errors.push("Missing or mismatched app identifier (expected gym2027).");
  if (!raw.stores || typeof raw.stores !== "object") errors.push("Missing backup stores payload.");
  if (errors.length) return { ok: false, errors };

  let totalRecords = 0;
  const counts = {};
  const dates = [];
  for (const s of STORES) {
    const arr = raw.stores[s];
    if (arr === undefined) { counts[s] = 0; continue; }
    if (!Array.isArray(arr)) { errors.push(`Store "${s}" is not an array.`); continue; }
    counts[s] = arr.length;
    totalRecords += arr.length;
    for (const r of arr) {
      if (r && typeof r === "object" && typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
        dates.push(r.date);
      }
    }
  }
  dates.sort();
  return {
    ok: errors.length === 0,
    errors,
    exportedAt: raw.exportedAt || null,
    schemaVersion: raw.schemaVersion || 1,
    totalRecords,
    counts,
    dateRange: dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : "No dated records"
  };
}

/** Import validated backup with merge (no duplicates by primary key) or replace mode. */
export async function importBackupObject(raw, mode = "merge") {
  const check = validateBackupObject(raw);
  if (!check.ok) throw new Error(check.errors.join(" "));
  if (mode === "replace") {
    for (const s of STORES) await dbClearStore(s);
  }
  let imported = 0;
  let skippedDuplicates = 0;
  for (const s of STORES) {
    const items = raw.stores[s];
    if (!Array.isArray(items)) continue;
    const keyField = (s === "planOverrides" || s === "attendance") ? "date" : "id";
    const existing = mode === "merge" ? new Set((await dbGetAll(s)).map((r) => r[keyField])) : new Set();
    for (const item of items) {
      if (!item || typeof item !== "object" || item[keyField] == null) continue;
      if (mode === "merge" && existing.has(item[keyField]) && s !== "profile" && s !== "settings") {
        skippedDuplicates++;
        continue;
      }
      const record = { ...item };
      if (s === "photos" && record.dataUrl) {
        record.blob = dataUrlToBlob(record.dataUrl);
        delete record.dataUrl;
      }
      await dbPut(s, record);
      imported++;
    }
  }
  return { imported, skippedDuplicates };
}

export async function deleteAllData() {
  for (const s of STORES) await dbClearStore(s);
  try { localStorage.removeItem(PASSCODE_KEY); } catch {}
}

function csvCell(v) {
  const str = String(v ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildCsv(headers, rows) {
  return [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
}

export function downloadTextFile(filename, content, mimeType = "application/json") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 600);
}

/** Optional GitHub Contents API backup using user's OWN fine-grained token entered in Settings. */
export async function pushBackupToGitHub({ token, owner, repo, path = "gym-backup.json", backupObj }) {
  if (!token || !owner || !repo) throw new Error("Enter GitHub owner, private repo name, and fine-grained token.");
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json"
  };
  let sha = null;
  const checkRes = await fetch(apiUrl, { headers });
  if (checkRes.ok) {
    const existing = await checkRes.json();
    sha = existing.sha || null;
  } else if (checkRes.status !== 404) {
    throw new Error(`GitHub check failed (HTTP ${checkRes.status}). Verify repo name and token Contents write permission.`);
  }
  const text = JSON.stringify(backupObj, null, 2);
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const content = btoa(bin);

  const body = {
    message: `GYM backup ${new Date().toISOString()}`,
    content
  };
  if (sha) body.sha = sha;
  const putRes = await fetch(apiUrl, { method: "PUT", headers, body: JSON.stringify(body) });
  if (!putRes.ok) {
    throw new Error(`GitHub upload failed (HTTP ${putRes.status}). Check token expiry and permissions.`);
  }
  return putRes.json();
}
