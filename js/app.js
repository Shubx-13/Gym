/* ==========================================================================
   GYM 2027 — Fun, Focused, Mobile-First Game-HUD Controller (POCO F6 First)
   - Zero Why tab, crisp static IIM Indore + Kabir wallpaper
   - Dynamic scroll-reactive Liquid Glass + inline Look & Backup section
   - Hero / Primary / Secondary Plan calendar
   - Zero-timer plain-English Train sequence with POCO F6 fitted machine photos
   - Verbatim Resume sliding dock physics & heart burst
   ========================================================================== */

import {
  CYCLE_START, CYCLE_END,
  escapeHtml, getIstParts, addDaysToKey, formatShortDate, formatLongDate,
  getCycleStatus, computeChallengeState, getNextStrengthLetter,
  checkSchedulingConflicts, getSafeBusySubstitute, getMoveMuscleGroup
} from "./core.js";
import {
  openDb, dbGet, dbGetAll, dbPut, dbDelete,
  isPasscodeUnlocked, setPasscodeUnlocked, getStorageStatus,
  exportFullBackup, validateBackupObject, importBackupObject,
  deleteAllData, buildCsv, downloadTextFile
} from "./storage.js";
import { getMovementDiagramSvg } from "./diagrams.js";
import { initLiveWallpaper } from "./wallpaper.js";
import { renderProgressTab, openNavyCalcModalInline } from "./progress.js";

const PASSCODE = "13713";
const OFFLINE_CACHE_FLAG = "gym2027_offline_ready_v4";
const EXAM_TARGET_MS = Date.parse("2027-04-12T09:00:00+05:30");

const QUOTES = [
  { text: "Consistency is not a streak. It is the decision to return.", author: "Shubham" },
  { text: "Finish every set with two clean reps left in reserve.", author: "Rule" },
  { text: "Never mind failures; they are quite natural, they are the beauty of life.", author: "Swami Vivekananda" },
  { text: "सूरा सोई सराहिये, लड़े मुक्ति के हेत। पुर्जा पुर्जा कट पड़े, तो भी ना छाड़े खेत।।", author: "कबीर साहब" },
  { text: "Discipline beats motivation on the tired days.", author: "Daily Mindset" }
];

const DEFAULT_SETTINGS = {
  id: "app_settings",
  timeFormat: "24h",
  glassMode: "frosted",
  glassAlpha: 0.34,
  glassBlur: 14,
  favAlpha: 0.34,
  favBlur: 14,
  discretionMode: false,
  showBodyOnHome: false,
  lastBackupAt: null,
  quoteIdx: 0
};

const state = {
  calendar: null, training: null, equipment: null, profileSeed: null, profile: null,
  settings: { ...DEFAULT_SETTINGS },
  attendance: [], workouts: [], sets: [], planOverrides: {}, equipmentMeta: {},
  measurements: [], notes: [], photos: [],
  activeTab: "home",
  planMonth: "2027-01",
  chartMetric: "weight", chartRange: "full", chartMoveId: "seated_chest_press",
  quickWeightDraft: null, compareIdxA: 0, compareIdxB: null, comparePct: 50,
  machineSearch: "", machineCategory: "All",
  selectedTrainCode: null,
  seqState: null, // Active day exercise sequence completion state (no timers!)
  lastUndo: null,
  photoUrls: new Map(),
  timerInterval: 0
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function uid(prefix = "id") { return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`; }
function getTodayKey() { return getIstParts(Date.now()).dateKey; }
function getDisplayClock(nowMs = Date.now()) { const p = getIstParts(nowMs); return state.settings.timeFormat === "12h" ? p.time12 : p.time24; }
function formatLiveWatch(nowMs = Date.now()) {
  const p = getIstParts(nowMs);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const t = state.settings.timeFormat === "24h" ? p.time24 : p.time12.toLowerCase();
  return `${days[p.dow]}, ${formatShortDate(p.dateKey)} · ${t}`;
}
function getExamCountdownParts(nowMs = Date.now()) {
  const diff = Math.max(0, EXAM_TARGET_MS - nowMs);
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    mins: Math.floor((diff % 3600000) / 60000),
    secs: Math.floor((diff % 60000) / 1000)
  };
}
function getAutoTimeOfDay(nowMs = Date.now()) { return getIstParts(nowMs).hour >= 20 ? "night" : "morning"; }

function showToast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove("show"), 2500);
}

async function safeDbPut(store, rec) {
  try { await dbPut(store, rec); return true; }
  catch (err) { console.error(err); showToast(`Save error: ${err.message || "storage full"}`); return false; }
}

/* ==================== Dynamic Scroll Glass Glint ==================== */
function initDynamicScrollGlass() {
  let raf = 0;
  const update = () => {
    raf = 0;
    const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, window.scrollY / maxY));
    const glint = 14 + pct * 48;
    document.documentElement.style.setProperty("--glint-pos", `${glint.toFixed(1)}%`);
  };
  window.addEventListener("scroll", () => {
    if (!raf) raf = requestAnimationFrame(update);
  }, { passive: true });
}

/* ==================== Data Loading & Day 1 Seed ==================== */
async function loadSeedFiles() {
  const [cal, trn, eq, prof] = await Promise.all([
    fetch("data/calendar.json").then((r) => r.json()),
    fetch("data/training.json").then((r) => r.json()),
    fetch("data/equipment.json").then((r) => r.json()),
    fetch("data/profile.seed.json").then((r) => r.json())
  ]);
  state.calendar = cal; state.training = trn; state.equipment = eq; state.profileSeed = prof;
}

async function loadUserRecords() {
  await openDb();
  const [prof, set, att, wrk, sts, pov, eqm, meas, nts, ph, seqCp] = await Promise.all([
    dbGet("profile", "main_profile"), dbGet("settings", "app_settings"),
    dbGetAll("attendance"), dbGetAll("workouts"), dbGetAll("sets"),
    dbGetAll("planOverrides"), dbGetAll("equipmentMeta"), dbGetAll("measurements"),
    dbGetAll("notes"), dbGetAll("photos"), dbGet("checkpoint", "seq_draft_v1")
  ]);
  if (prof) state.profile = prof;
  else { state.profile = { id: "main_profile", ...structuredClone(state.profileSeed) }; await safeDbPut("profile", state.profile); }
  state.settings = { ...DEFAULT_SETTINGS, ...(set || {}) };
  state.attendance = att || [];
  state.workouts = wrk || [];

  // Pre-seed 1 Jan 2027 (Day 1) as already completed + 16/21 gym credit once
  const day1Seeded = await dbGet("settings", "day1_seeded_v1");
  if (!day1Seeded && state.workouts.length === 0 && state.attendance.length === 0) {
    const day1Workout = {
      id: "wrk_2027_01_01_seed", date: "2027-01-01", sessionCode: "R", durationMode: "regular",
      status: "completed", timeOfDay: "evening", completedSets: 4, elapsedSec: 2700, activeSec: 2400,
      note: "Day 1 completed (1 Jan 2027)", completedAt: "2027-01-01T18:00:00+05:30"
    };
    const day1Attendance = {
      date: "2027-01-01", gymConfirmed: true, note: "Day 16/21 confirmed (1 Jan 2027)"
    };
    await safeDbPut("workouts", day1Workout);
    await safeDbPut("attendance", day1Attendance);
    await safeDbPut("settings", { id: "day1_seeded_v1", done: true });
    state.workouts.push(day1Workout);
    state.attendance.push(day1Attendance);
  }

  state.sets = sts || [];
  state.planOverrides = Object.fromEntries((pov || []).map((r) => [r.date, r]));
  state.equipmentMeta = Object.fromEntries((eqm || []).map((r) => [r.id, r]));
  state.measurements = (meas || []).sort((a, b) => a.date.localeCompare(b.date));
  state.notes = (nts || []).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  state.photos = ph || [];
  state.seqState = seqCp || null;

  for (const url of state.photoUrls.values()) URL.revokeObjectURL(url);
  state.photoUrls.clear();
  for (const p of state.photos) {
    if (p.blob instanceof Blob) state.photoUrls.set(p.id, URL.createObjectURL(p.blob));
  }
}

function getDayMeta(dateKey) { return state.calendar.days.find((d) => d.date === dateKey) || null; }
function getEffectiveSlot(dateKey) { return state.planOverrides[dateKey]?.slot || getDayMeta(dateKey)?.plannedSlot || "REST"; }
function getSessionTitle(code) { return state.training.templates[code]?.title || (code === "REST" ? "Rest Day" : code); }

function getMachineObj(id) { return state.equipment.machines.find((x) => x.id === id) || null; }
function getMachinePhotoSrc(machineId, full = false) {
  const m = getMachineObj(machineId);
  if (!m) return "";
  const repUrl = state.photoUrls.get(`machine_${machineId}`);
  if (repUrl) return repUrl;
  return full ? m.full : m.thumb;
}
function getMachineMeta(id) {
  return { id, familiarity: 0, settings: "", userNotes: "", m15Status: "not_started", ...(state.equipmentMeta[id] || {}) };
}
function getLastSetForMove(moveId) {
  return state.sets.filter((s) => s.moveId === moveId).sort((a, b) => (b.loggedAt || "").localeCompare(a.loggedAt || ""))[0] || null;
}

function getPredeterminedDaySession(todayKey) {
  const completedToday = state.workouts.find((w) => w.date === todayKey && w.status === "completed");
  const todaySlot = getEffectiveSlot(todayKey);
  const nextLetter = getNextStrengthLetter(state.workouts);
  if (completedToday) {
    const tomorrowKey = addDaysToKey(todayKey, 1);
    const tomorrowSlot = getEffectiveSlot(tomorrowKey);
    const code = ["R", "L1", "L2", "A", "B", "C"].includes(tomorrowSlot) ? tomorrowSlot : nextLetter;
    return { todayDone: true, completedToday, targetDate: tomorrowKey, isRest: tomorrowSlot === "REST", sessionCode: code, label: `Next Up Tomorrow (${formatShortDate(tomorrowKey)})` };
  }
  const code = ["R", "L1", "L2", "A", "B", "C"].includes(todaySlot) ? todaySlot : nextLetter;
  return { todayDone: false, completedToday: null, targetDate: todayKey, isRest: todaySlot === "REST", sessionCode: code, label: todaySlot === "REST" ? "Today · Rest Day" : "Today's Workout" };
}

/* ==================== Glass Mode Engine ==================== */
function getDynamicGlass(now = new Date()) {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins >= 300 && mins < 720) return { alpha: 0.22, blur: 10, scrim: 0.20 };
  if (mins >= 720 && mins < 1020) return { alpha: 0.26, blur: 12, scrim: 0.24 };
  if (mins >= 1020 && mins < 1230) return { alpha: 0.32, blur: 14, scrim: 0.30 };
  return { alpha: 0.38, blur: 15, scrim: 0.36 };
}

function applyGlassVars() {
  const mode = state.settings.glassMode || "frosted";
  let a = state.settings.glassAlpha ?? 0.34, b = state.settings.glassBlur ?? 14;
  let sc = Math.max(0.14, Math.min(0.46, a * 0.9));
  if (mode === "dynamic") { const d = getDynamicGlass(); a = d.alpha; b = d.blur; sc = d.scrim; }
  else if (mode === "raw") sc = 0.14;
  document.body.dataset.glass = mode;
  document.documentElement.style.setProperty("--glass-alpha", String(a));
  document.documentElement.style.setProperty("--blur-px", `${b}px`);
  document.documentElement.style.setProperty("--scrim-alpha", String(sc));
  const lbl = $("#glass-mode-lbl");
  const labels = { dynamic: "Dynamic", raw: "Clear", clear: "Glass", frosted: "Frosted", fav: "★ Fav" };
  if (lbl) lbl.textContent = labels[mode] || "Frosted";
  $("#btn-glass-mode")?.classList.toggle("is-raw", mode === "raw");
}

function cycleGlassMode() {
  const order = ["dynamic", "clear", "raw", "frosted", "fav"];
  const cur = state.settings.glassMode || "frosted";
  const next = order[(order.indexOf(cur) + 1) % order.length];
  state.settings.glassMode = next;
  if (next === "raw") { state.settings.glassAlpha = 0.12; state.settings.glassBlur = 4; }
  if (next === "clear") { state.settings.glassAlpha = 0.24; state.settings.glassBlur = 8; }
  if (next === "frosted") { state.settings.glassAlpha = 0.36; state.settings.glassBlur = 14; }
  if (next === "fav") { state.settings.glassAlpha = state.settings.favAlpha ?? 0.34; state.settings.favBlur = state.settings.favBlur ?? 14; }
  applyGlassVars();
  safeDbPut("settings", state.settings);
  showToast(`Glass: ${next === "fav" ? "★ My Fav" : next}`);
}

/* ==================== One-Time Unlock (13713) & Fast Offline Sync ==================== */
function getPrecacheList() {
  const files = [
    "./", "index.html", "manifest.webmanifest",
    "css/tokens.css", "css/app.css",
    "js/core.js", "js/storage.js", "js/diagrams.js", "js/wallpaper.js", "js/progress.js", "js/app.js",
    "data/calendar.json", "data/training.json", "data/equipment.json", "data/profile.seed.json",
    "assets/iim-indore-portrait.jpg", "assets/icons/favicon.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png"
  ];
  for (let i = 1; i <= 25; i++) files.push(`assets/gym/M${String(i).padStart(2, "0")}-thumb.jpg`);
  return files;
}

async function runOfflinePreloader(onDone, force = false) {
  const loader = $("#gate-loader"), pinStage = $("#gate-pin-stage"), dlStage = $("#gate-dl-stage");
  const bar = $("#cl-bar-fill"), pctEl = $("#cl-pct"), mbEl = $("#cl-mb"), speedEl = $("#cl-speed"), etaEl = $("#cl-eta"), stageEl = $("#cl-stage");
  const retryBtn = $("#cl-retry-btn"), contBtn = $("#cl-continue-btn");

  document.documentElement.classList.add("needs-gate");
  loader.classList.add("is-active");
  pinStage.hidden = true; dlStage.hidden = false;
  retryBtn.classList.remove("show"); contBtn.classList.remove("show");

  if (!location.protocol.startsWith("http")) { finishLoader(onDone); return; }
  const files = getPrecacheList();
  if (!force && localStorage.getItem(OFFLINE_CACHE_FLAG) === "1") { finishLoader(onDone); return; }

  const shellCache = await caches.open("gym2027-shell-v4").catch(() => null);
  const mediaCache = await caches.open("gym2027-media-v4").catch(() => null);
  let done = 0, bytes = 0, failed = [];
  const t0 = performance.now();

  const updateUi = (label) => {
    bar.style.transform = `scaleX(${Math.max(0.03, done / files.length)})`;
    pctEl.textContent = `${Math.round((done / files.length) * 100)}%`;
    mbEl.textContent = `${done} / ${files.length} · ${(bytes / 1048576).toFixed(1)} MB`;
    const elapsed = Math.max(0.1, (performance.now() - t0) / 1000);
    const rate = bytes / elapsed;
    speedEl.textContent = rate > 0 ? `${(rate / 1048576).toFixed(2)} MB/s` : "—";
    etaEl.textContent = done >= files.length ? "Ready!" : `~${Math.max(1, Math.ceil((elapsed / Math.max(1, done)) * (files.length - done)))}s`;
    stageEl.textContent = label;
  };

  const downloadList = async (list) => {
    failed = [];
    const queue = list.slice();
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const path = queue.shift();
        try {
          const res = await fetch(path, { cache: "no-cache" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const clone = res.clone();
          bytes += (await res.arrayBuffer()).byteLength;
          const cache = /\.(jpe?g|webp|png|ico)$/i.test(path) ? mediaCache : shellCache;
          if (cache) await cache.put(new URL(path, location.href).href, clone).catch(() => {});
        } catch { failed.push(path); }
        done++; updateUi(path.split("/").pop());
      }
    }));
  };

  await downloadList(files);
  if (!failed.length) {
    try { localStorage.setItem(OFFLINE_CACHE_FLAG, "1"); } catch {}
    updateUi("Offline kit ready ✓");
    setTimeout(() => finishLoader(onDone), 260);
  } else {
    updateUi(`${failed.length} failed — retry or play.`);
    retryBtn.classList.add("show"); contBtn.classList.add("show");
    retryBtn.onclick = async () => {
      retryBtn.classList.remove("show"); contBtn.classList.remove("show");
      done = files.length - failed.length;
      await downloadList(failed.slice());
      if (!failed.length) {
        try { localStorage.setItem(OFFLINE_CACHE_FLAG, "1"); } catch {}
        setTimeout(() => finishLoader(onDone), 260);
      } else { retryBtn.classList.add("show"); contBtn.classList.add("show"); }
    };
    contBtn.onclick = () => finishLoader(onDone);
  }
}

function finishLoader(onDone) {
  const loader = $("#gate-loader");
  loader.classList.add("is-leaving");
  setTimeout(() => { loader.classList.remove("is-active", "is-leaving"); document.documentElement.classList.remove("needs-gate"); onDone?.(); }, 300);
}

function setupPasscodeGate(onUnlocked) {
  const loader = $("#gate-loader"), card = $("#gate-card"), pinStage = $("#gate-pin-stage"), dlStage = $("#gate-dl-stage");
  const input = $("#gate-pin-input"), dots = $$("#gate-dots .gate-dot"), errEl = $("#gate-error");
  document.documentElement.classList.add("needs-gate"); loader.classList.add("is-active");
  pinStage.hidden = false; dlStage.hidden = true;

  const paintDots = () => dots.forEach((d, i) => d.classList.toggle("is-filled", i < input.value.length));
  const submit = async () => {
    if (input.value.trim() === PASSCODE) {
      errEl.textContent = "";
      await setPasscodeUnlocked();
      runOfflinePreloader(onUnlocked, false);
    } else {
      errEl.textContent = "Try code 13713";
      input.value = ""; paintDots();
      card.classList.remove("is-shake"); void card.offsetWidth; card.classList.add("is-shake");
    }
  };
  input.oninput = () => { input.value = input.value.replace(/\D/g, "").slice(0, 5); paintDots(); if (input.value.length === 5) submit(); };
  input.onkeydown = (e) => { if (e.key === "Enter") submit(); };
  $$(".gate-key").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.key;
      if (k === "clear") input.value = "";
      else if (k === "enter") { submit(); return; }
      else if (input.value.length < 5) input.value += k;
      paintDots(); if (input.value.length === 5) submit();
    };
  });
}

/* ==================== Navigation & Verbatim Resume Dynamic Liquid Glass Dock ==================== */
function switchTab(tab, opts = {}) {
  state.activeTab = tab;
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
  $$(".desk-nav-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === tab));
  syncDock(tab);
  renderTab(tab);
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: "instant" });
}

let syncDock = () => {};
function initMobileDock() {
  const dock = $("#mobile-bottom-dock"), track = $("#mob-dock-track"), lens = $("#mob-dock-lens");
  if (!dock || !track || !lens) return;
  const items = Array.from(track.querySelectorAll(".mob-dock-item[data-dock-tab]"));
  if (!items.length) return;

  const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  let activeDockId = state.activeTab || items[0].dataset.dockTab;
  let dragState = null, hoveredScrubTab = null, suppressClickUntil = 0;
  let autoPanRaf = 0, lensClearTimer = 0, glideClearTimer = 0;
  let tabLefts = [], tabWidths = [], trackWidth = 0, trackScrollWidth = 0, maxTrackScroll = 0, centerBias = 0;

  const getTabIndex = (tabEl) => items.indexOf(tabEl);
  const refreshDockMetrics = () => {
    trackWidth = track.clientWidth;
    trackScrollWidth = track.scrollWidth;
    maxTrackScroll = Math.max(0, trackScrollWidth - trackWidth);
    tabLefts = items.map((t) => t.offsetLeft);
    tabWidths = items.map((t) => t.offsetWidth);
    const totalW = items.reduce((s, _, i) => s + (tabWidths[i] || 0), 0);
    centerBias = maxTrackScroll <= 1 && totalW < trackWidth ? (trackWidth - totalW) * 0.1 : 0;
  };
  const setLensRect = (x, width, skewX = 1, skewY = 1, instant = false) => {
    if (!Number.isFinite(width) || width <= 0) return;
    if (instant) lens.classList.add("is-instant");
    lens.style.width = `${width.toFixed(1)}px`;
    lens.style.setProperty("--lens-x", `${x.toFixed(1)}px`);
    lens.style.setProperty("--lens-sx", skewX.toFixed(3));
    lens.style.setProperty("--lens-sy", skewY.toFixed(3));
    lens.classList.add("is-ready");
    if (instant) {
      void lens.offsetWidth;
      requestAnimationFrame(() => lens.classList.remove("is-instant"));
    }
  };
  const positionLensToTab = (tabIndex, instant = false) => {
    if (tabIndex < 0) return;
    if (!tabWidths.length || !tabWidths[tabIndex]) refreshDockMetrics();
    const x = tabLefts[tabIndex], width = tabWidths[tabIndex];
    if (!width) return;
    setLensRect(x, width, 1, 1, instant);
    dock.classList.remove("is-gliding");
  };
  const findNearestTabByClientX = (clientX) => {
    const rect = track.getBoundingClientRect();
    const trackX = clientX - rect.left + track.scrollLeft;
    let bestTab = items[0], bestDist = Infinity;
    for (let i = 0; i < items.length; i++) {
      const center = (tabLefts[i] ?? items[i].offsetLeft) + ((tabWidths[i] ?? items[i].offsetWidth) / 2);
      const d = Math.abs(trackX - center);
      if (d < bestDist) { bestDist = d; bestTab = items[i]; }
    }
    return bestTab;
  };
  const setHoveredScrubTab = (tab) => {
    if (hoveredScrubTab === tab) return;
    if (hoveredScrubTab) hoveredScrubTab.classList.remove("is-lens-over");
    hoveredScrubTab = tab;
    if (hoveredScrubTab) {
      hoveredScrubTab.classList.add("is-lens-over");
      if (dragState?.scrubbing && navigator.vibrate) try { navigator.vibrate(5); } catch {}
    }
  };
  const stopAutoPan = () => { if (autoPanRaf) cancelAnimationFrame(autoPanRaf); autoPanRaf = 0; };
  const runAutoPan = () => {
    if (!dragState?.scrubbing) { stopAutoPan(); return; }
    const rect = track.getBoundingClientRect(), edgeZone = 28;
    const edgeGain = dragState.hasLeftEdge ? 1.0 : Math.min(1.0, Math.abs(dragState.clientX - dragState.startX) / 26);
    if (maxTrackScroll > 1 && edgeGain > 0.08) {
      let delta = 0;
      if (dragState.clientX < rect.left + edgeZone) delta = -((rect.left + edgeZone - dragState.clientX) / edgeZone) * 7.5 * edgeGain;
      else if (dragState.clientX > rect.right - edgeZone) delta = ((dragState.clientX - (rect.right - edgeZone)) / edgeZone) * 7.5 * edgeGain;
      if (Math.abs(delta) > 0.2) {
        const nextScroll = Math.max(0, Math.min(maxTrackScroll, track.scrollLeft + delta));
        if (Math.abs(nextScroll - track.scrollLeft) > 0.1) { track.scrollLeft = nextScroll; updateLensForPointer(dragState.clientX); }
      }
    }
    autoPanRaf = requestAnimationFrame(runAutoPan);
  };
  const updateLensForPointer = (clientX) => {
    const rect = track.getBoundingClientRect(), nearestTab = findNearestTabByClientX(clientX), nearestIdx = getTabIndex(nearestTab);
    const lensWidth = (tabWidths[nearestIdx] ?? nearestTab.offsetWidth) + 8;
    const rawX = clientX - rect.left + track.scrollLeft - lensWidth / 2;
    const clampedX = Math.max(0, Math.min(Math.max(0, trackScrollWidth - lensWidth), rawX));
    const dt = Math.max(4, performance.now() - (dragState?.lastTime || performance.now()));
    const dx = clientX - (dragState?.lastX ?? clientX);
    if (dragState) dragState.emaVx = 0.65 * (dragState.emaVx || 0) + 0.35 * (dx / dt);
    const speed = Math.min(Math.abs(dragState?.emaVx || 0), 1.6);
    setLensRect(clampedX, lensWidth, 1 + speed * 0.11, 1 - speed * 0.045, true);
    setHoveredScrubTab(nearestTab);
  };
  const beginScrubMode = (clientX) => {
    if (!dragState || dragState.scrubbing) return;
    clearTimeout(lensClearTimer); clearTimeout(glideClearTimer); refreshDockMetrics();
    const rect = track.getBoundingClientRect();
    dragState.scrubbing = true; dragState.moved = true; dragState.clientX = clientX;
    dragState.lastX = clientX; dragState.lastTime = performance.now();
    dragState.hasLeftEdge = Math.abs(clientX - rect.left) > 34 && Math.abs(rect.right - clientX) > 34;
    if (dragState.pressTab) dragState.pressTab.classList.remove("is-pressing");
    dock.classList.add("is-lifted", "is-scrubbing", "is-gliding");
    if (navigator.vibrate) try { navigator.vibrate(5); } catch {}
    updateLensForPointer(clientX);
    if (!autoPanRaf) autoPanRaf = requestAnimationFrame(runAutoPan);
  };
  const activateTabImmediate = (tab, triggerHaptic = true) => {
    if (!tab) return;
    const targetId = tab.dataset.dockTab;
    items.forEach((t) => t.classList.toggle("is-active", t === tab));
    activeDockId = targetId;
    if (triggerHaptic && navigator.vibrate) try { navigator.vibrate(5); } catch {}
    const idx = getTabIndex(tab); refreshDockMetrics();
    dock.classList.add("is-gliding"); clearTimeout(glideClearTimer);
    glideClearTimer = setTimeout(() => dock.classList.remove("is-gliding"), 340);
    positionLensToTab(idx, false);
    const targetScroll = Math.max(0, Math.min(maxTrackScroll, (tabLefts[idx] || 0) - (trackWidth - (tabWidths[idx] || 0)) / 2 + centerBias));
    if (maxTrackScroll > 1) {
      try { track.scrollTo({ left: targetScroll, behavior: prefersReducedMotion() ? "auto" : "smooth" }); } catch { track.scrollLeft = targetScroll; }
    }
    if (state.activeTab !== targetId) switchTab(targetId);
  };
  syncDock = (id) => {
    const tab = items.find((t) => t.dataset.dockTab === id) || items[0];
    if (!tab) return;
    activeDockId = tab.dataset.dockTab;
    items.forEach((t) => t.classList.toggle("is-active", t === tab));
    requestAnimationFrame(() => {
      refreshDockMetrics();
      const idx = getTabIndex(tab); positionLensToTab(idx, false);
      if (maxTrackScroll > 1) {
        const targetScroll = Math.max(0, Math.min(maxTrackScroll, (tabLefts[idx] || 0) - (trackWidth - (tabWidths[idx] || 0)) / 2));
        try { track.scrollTo({ left: targetScroll, behavior: "smooth" }); } catch { track.scrollLeft = targetScroll; }
      }
    });
  };
  const finishDockPointer = (activateHovered = true, clientX = null, deltaX = 0) => {
    if (!dragState) return;
    const wasScrubbing = dragState.scrubbing, pressTab = dragState.pressTab, finalVx = dragState.emaVx || 0;
    let targetTab = hoveredScrubTab;
    stopAutoPan(); items.forEach((t) => t.classList.remove("is-pressing"));
    if (wasScrubbing && clientX !== null && Math.abs(finalVx) > 0.14) {
      targetTab = findNearestTabByClientX(clientX + Math.max(-85, Math.min(85, finalVx * 42)));
    }
    setHoveredScrubTab(null); dock.classList.remove("is-scrubbing");
    if (wasScrubbing) {
      suppressClickUntil = performance.now() + 450;
      if (activateHovered && targetTab) activateTabImmediate(targetTab, false);
      else syncDock(activeDockId);
    } else if (Math.abs(deltaX) < 10 && pressTab) {
      suppressClickUntil = performance.now() + 320;
      activateTabImmediate(pressTab, true);
    }
    lensClearTimer = setTimeout(() => dock.classList.remove("is-lifted", "is-gliding"), 180);
    dragState = null;
  };
  track.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    const pressed = e.target.closest(".mob-dock-item[data-dock-tab]");
    if (!pressed) return;
    refreshDockMetrics(); clearTimeout(lensClearTimer);
    pressed.classList.add("is-pressing"); dock.classList.add("is-lifted");
    dragState = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, clientX: e.clientX, lastX: e.clientX, lastTime: performance.now(), emaVx: 0, scrubbing: false, moved: false, pressTab: pressed, hasLeftEdge: false };
    try { track.setPointerCapture?.(e.pointerId); } catch {}
  }, { passive: true });
  window.addEventListener("pointermove", (e) => {
    if (!dragState || (dragState.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;
    const dx = e.clientX - dragState.startX, dy = e.clientY - dragState.startY;
    if (!dragState.scrubbing) {
      if (Math.abs(dx) > 7 || (Math.abs(dy) > 10 && Math.abs(dx) > 3)) beginScrubMode(e.clientX);
      else return;
    }
    dragState.clientX = e.clientX; updateLensForPointer(e.clientX);
    dragState.lastX = e.clientX; dragState.lastTime = performance.now();
  }, { passive: true });
  track.addEventListener("touchmove", (e) => { if (dragState?.scrubbing && e.cancelable) e.preventDefault(); }, { passive: false });
  window.addEventListener("pointerup", (e) => { if (dragState && (dragState.pointerId === undefined || e.pointerId === dragState.pointerId)) finishDockPointer(true, e.clientX, e.clientX - dragState.startX); }, { passive: true });
  window.addEventListener("pointercancel", () => { if (dragState) finishDockPointer(false); }, { passive: true });
  items.forEach((tab) => { tab.addEventListener("click", (e) => { if (performance.now() < suppressClickUntil) { e.preventDefault(); return; } activateTabImmediate(tab, true); }); });
  window.addEventListener("resize", () => syncDock(state.activeTab), { passive: true });
}

function openModal(html, onBind) {
  const bd = $("#modal-backdrop"), sh = $("#modal-sheet");
  sh.innerHTML = html; bd.classList.add("open");
  bd.onclick = (e) => { if (e.target === bd) closeModal(); };
  onBind?.(sh);
}
function closeModal() { $("#modal-backdrop").classList.remove("open"); }

function renderTab(tab) {
  if (tab === "home") renderHome();
  else if (tab === "plan") renderPlan();
  else if (tab === "train") renderTrain();
  else if (tab === "progress") renderProgressTab($("#view-progress"), state, getProgressCtx());
  else if (tab === "machines") renderMachines();
}

function getProgressCtx() {
  return {
    getTodayKey, getDayMeta, openCheckInModal, openWorkoutDetailModal, triggerLocalPhotoUpload,
    openNavyCalcModal: () => openNavyCalcModalInline(openModal, closeModal, state.profile.baseline),
    launchHeartBurst, safeDbPut, dbDelete, showToast
  };
}

/* ==================== TAB 1: HOME (Hero + Top Quote + Mastery Rings + Focused Cards + Look & Backup) ==================== */
function renderHome() {
  const root = $("#view-home");
  const todayKey = getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const pred = getPredeterminedDaySession(todayKey);
  const dayMeta = getDayMeta(todayKey);
  const challenge = computeChallengeState(state.attendance, todayKey, state.profile.challengeStartCredits || 15, state.profile.challengeTargetCredits || 21);
  const completedWorkouts = state.workouts.filter((w) => w.status === "completed");
  const strengthCnt = completedWorkouts.filter((w) => w.sessionCode !== "R").length;
  const easyCnt = completedWorkouts.filter((w) => w.sessionCode === "R").length;
  const quote = QUOTES[(state.settings.quoteIdx || 0) % QUOTES.length];
  const cd = getExamCountdownParts(Date.now());

  const weekDays = dayMeta ? state.calendar.days.filter((d) => d.weekId === dayMeta.weekId) : [];
  const wkSet = new Set(weekDays.map((d) => d.date));
  const wkDone = new Set(completedWorkouts.filter((w) => wkSet.has(w.date)).map((w) => w.date)).size;
  const wkTarget = dayMeta ? (dayMeta.phase === 3 ? (dayMeta.flexWeekTarget || 3) : Math.max(1, weekDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length)) : 3;
  const actualWorkPct = Math.min(100, Math.round((completedWorkouts.length / 101) * 100));

  const rings = [
    { r: 72, color: "#fb923c", pct: cycle.fraction, label: "Cycle Days", val: `${cycle.dayNumber}/181`, sub: cycle.phaseLabel },
    { r: 58, color: "#fbbf24", pct: completedWorkouts.length / 101, label: "Workouts", val: `${completedWorkouts.length}/101`, sub: `${strengthCnt} strength · ${easyCnt} cardio` },
    { r: 44, color: "#f472b6", pct: Math.min(1, wkDone / wkTarget), label: "This Week", val: `${wkDone}/${wkTarget}`, sub: `${Math.max(0, wkTarget - wkDone)} remaining` },
    { r: 30, color: "#38bdf8", pct: challenge.creditedCount / challenge.targetCredits, label: "21-Day Pass", val: `${challenge.creditedCount}/21`, sub: challenge.completed ? "Unlocked ✓" : `${challenge.remaining} left (7 Jan)` }
  ];
  const svgRings = rings.map((rg) => {
    const c = 2 * Math.PI * rg.r;
    return `<circle class="ring-track" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9"/>
            <circle class="ring-prog" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - Math.max(0.02, rg.pct))).toFixed(2)}"/>`;
  }).join("");

  const sessionTitle = getSessionTitle(pred.sessionCode);
  const stampGrid = Array.from({ length: 21 }, (_, idx) => {
    const n = idx + 1;
    const isDone = n <= challenge.creditedCount;
    const isNext = n === challenge.creditedCount + 1;
    return `<div class="pass-stamp ${isDone ? "done" : (isNext ? "next" : "")}">${isDone ? "✓" : n}</div>`;
  }).join("");

  const s = state.settings;
  root.innerHTML = `
    <!-- Clean Punchy Hero -->
    <div class="today-hero">
      <div>
        <div class="today-hero-top">
          <div class="live-clock-row">
            <span class="dot-pulse" aria-hidden="true"></span>
            <span>LIVE NOW · <span id="today-live-clock" class="tabular">${formatLiveWatch()}</span></span>
          </div>
          <span class="badge orange tabular">Day ${cycle.dayNumber} / 181</span>
        </div>
        <h1 class="hero-greet">Hey Shub, ready? <span class="heart">♥</span></h1>
        <p class="hero-sub">${pred.todayDone ? `✓ ${formatShortDate(todayKey)} done! Tomorrow (${formatShortDate(pred.tomorrowKey || addDaysToKey(todayKey, 1))}): ${escapeHtml(sessionTitle)}.` : `${pred.isRest ? "Rest & recover today." : `Next in sequence: ${escapeHtml(sessionTitle)}.`}`}</p>
      </div>
      <div class="live-countdown" aria-label="Countdown to IIM Indore exam">
        <div class="cd-grid">
          <div class="cd-unit"><div class="num" data-cd-d>${cd.days}</div><div class="lbl">DAYS</div></div>
          <div class="cd-unit"><div class="num" data-cd-h>${String(cd.hours).padStart(2, "0")}</div><div class="lbl">HRS</div></div>
          <div class="cd-unit"><div class="num" data-cd-m>${String(cd.mins).padStart(2, "0")}</div><div class="lbl">MIN</div></div>
          <div class="cd-unit"><div class="num" data-cd-s>${String(cd.secs).padStart(2, "0")}</div><div class="lbl">SEC</div></div>
        </div>
        <div class="cd-caption">BEFORE 12 APRIL 2027 · IIM INDORE</div>
      </div>
    </div>

    <!-- Quote at Top -->
    <div class="quote-bar glass">
      <span class="qm">“</span>
      <div><blockquote>${escapeHtml(quote.text)}</blockquote><cite>— ${escapeHtml(quote.author)}</cite></div>
      <button type="button" class="icon-circle" id="btn-next-q" aria-label="Next quote">↻</button>
    </div>

    <!-- Mastery Rings -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
        <h3 style="font-size:17px;">Mastery Rings</h3>
        <span class="tabular" style="font-size:22px;font-weight:850;color:#fde68a;">${actualWorkPct}%</span>
      </div>
      <div class="rings-body">
        <div class="rings-svg-wrap">
          <svg viewBox="0 0 168 168" aria-label="Mastery Rings">${svgRings}</svg>
          <div class="rings-center"><div class="big tabular">${actualWorkPct}%</div><div class="cap">DONE</div></div>
        </div>
        <div class="ring-legend">
          ${rings.map((rg) => `<div class="legend-item"><span class="legend-dot" style="background:${rg.color}"></span><div style="flex:1;min-width:0;"><div class="legend-top"><span>${rg.label}</span><span class="tabular" style="color:${rg.color}">${rg.val}</span></div><div class="legend-sub">${escapeHtml(rg.sub)}</div></div></div>`).join("")}
        </div>
      </div>
    </div>

    <!-- Focused Next Workout -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <div class="kicker orange" style="margin:0;">${escapeHtml(pred.label)}</div>
        ${pred.todayDone ? `<span class="badge emerald">✓ Today Done</span>` : `<span class="badge orange">${wkDone}/${wkTarget} This Week</span>`}
      </div>
      <h2 style="margin-bottom:10px;">${escapeHtml(sessionTitle)}</h2>
      <button type="button" class="btn btn-primary btn-block" id="home-open-train">${pred.todayDone ? `Preview ${escapeHtml(sessionTitle)} →` : `Start ${escapeHtml(sessionTitle)} →`}</button>
    </div>

    <!-- Focused 21-Day Attendance Pass -->
    <div class="card panel-solid" style="border-color:rgba(56,189,248,0.40);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div class="kicker sky" style="margin:0;">21-Day Attendance Pass</div>
        <span class="badge sky tabular">${challenge.creditedCount} / 21 Days</span>
      </div>
      <div class="pass-stamps">${stampGrid}</div>
      ${!challenge.completed ? `
        <button type="button" class="btn btn-sky btn-block btn-sm" id="home-stamp-today">✓ Stamp Today Present (+1)</button>
      ` : `<div class="small" style="color:var(--meadow-emerald);font-weight:750;">🏆 21-Day Pass Complete (${challenge.totalVisitsConfirmed} visits logged)</div>`}
    </div>

    <!-- Inline Visible Look & Backup Section (No Cluttered Settings Popup) -->
    <div class="card panel-solid" id="look-backup-section">
      <div class="kicker orange">Look &amp; Backup</div>
      <div class="chip-row" style="margin-bottom:8px;">
        ${[["frosted","Frosted"],["clear","Glass"],["raw","Clear"],["dynamic","Dynamic"],["fav","★ My Fav"]].map(([k,l]) => `<button type="button" class="chip ${s.glassMode===k?"is-active":""}" data-gmode="${k}">${l}</button>`).join("")}
      </div>
      <div class="field-grid-2">
        <div><label class="field-label" for="hm-opacity">Glass Opacity (<span id="hm-op-val">${Math.round(s.glassAlpha * 100)}</span>%)</label><input id="hm-opacity" type="range" min="10" max="85" value="${Math.round(s.glassAlpha * 100)}" style="width:100%;accent-color:var(--accent-bright);" /></div>
        <div><label class="field-label" for="hm-blur">Glass Blur (<span id="hm-bl-val">${s.glassBlur}</span>px)</label><input id="hm-blur" type="range" min="0" max="24" value="${s.glassBlur}" style="width:100%;accent-color:var(--accent-bright);" /></div>
      </div>
      <div class="toggle-row" style="margin-top:4px;"><span>24-hour clock</span><label class="switch"><input type="checkbox" id="hm-24h" ${s.timeFormat==="24h"?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-sm" id="hm-save-fav">★ Save Fav</button>
        <button type="button" class="btn btn-primary btn-sm" id="hm-backup-json">Save Backup</button>
        <button type="button" class="btn btn-sm" id="hm-restore-json">Restore</button>
        <button type="button" class="btn btn-sm" id="hm-csv">CSV</button>
      </div>
      <details style="margin-top:8px;">
        <summary class="small" style="cursor:pointer;color:var(--text-muted);">Refresh Cache / Reset ▾</summary>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn btn-sm" id="hm-redl">Re-sync Offline Kit</button>
          <button type="button" class="btn btn-danger btn-sm" id="hm-wipe">Erase Data</button>
        </div>
      </details>
    </div>
  `;

  $("#btn-next-q").onclick = () => { state.settings.quoteIdx = ((state.settings.quoteIdx || 0) + 1) % QUOTES.length; safeDbPut("settings", state.settings); renderHome(); };
  $("#home-open-train").onclick = () => { state.selectedTrainCode = pred.sessionCode; switchTab("train"); };
  $("#home-stamp-today")?.addEventListener("click", async () => {
    const exists = state.attendance.find((a) => a.date === todayKey && a.gymConfirmed);
    if (exists) { showToast("Today is already stamped!"); return; }
    const dt = getDayMeta(todayKey);
    if (dt?.weekday === "Sun") { showToast("Sundays are excluded from the 21-day pass."); return; }
    const rec = { date: todayKey, gymConfirmed: true, note: "Stamped from Home", updatedAt: new Date().toISOString() };
    await safeDbPut("attendance", rec);
    state.attendance = state.attendance.filter((a) => a.date !== todayKey);
    state.attendance.push(rec);
    launchHeartBurst();
    showToast("Stamped! +1 day toward 21-Day Pass");
    renderHome();
  });

  // Inline Look & Backup bindings
  $$("[data-gmode]").forEach((b) => {
    b.onclick = async () => {
      const m = b.dataset.gmode;
      state.settings.glassMode = m;
      if (m === "raw") { state.settings.glassAlpha = 0.12; state.settings.glassBlur = 4; }
      if (m === "clear") { state.settings.glassAlpha = 0.24; state.settings.glassBlur = 8; }
      if (m === "frosted") { state.settings.glassAlpha = 0.36; state.settings.glassBlur = 14; }
      if (m === "fav") { state.settings.glassAlpha = state.settings.favAlpha ?? 0.34; state.settings.glassBlur = state.settings.favBlur ?? 14; }
      applyGlassVars();
      await safeDbPut("settings", state.settings);
      renderHome();
    };
  });
  $("#hm-opacity").oninput = (e) => {
    state.settings.glassAlpha = Number(e.target.value) / 100;
    state.settings.glassMode = "custom";
    $("#hm-op-val").textContent = e.target.value;
    applyGlassVars();
  };
  $("#hm-opacity").onchange = () => safeDbPut("settings", state.settings);
  $("#hm-blur").oninput = (e) => {
    state.settings.glassBlur = Number(e.target.value);
    state.settings.glassMode = "custom";
    $("#hm-bl-val").textContent = e.target.value;
    applyGlassVars();
  };
  $("#hm-blur").onchange = () => safeDbPut("settings", state.settings);
  $("#hm-24h").onchange = async (e) => { state.settings.timeFormat = e.target.checked ? "24h" : "12h"; await safeDbPut("settings", state.settings); renderHome(); };
  $("#hm-save-fav").onclick = async () => { state.settings.favAlpha = state.settings.glassAlpha; state.settings.favBlur = state.settings.glassBlur; state.settings.glassMode = "fav"; applyGlassVars(); await safeDbPut("settings", state.settings); showToast("Saved ★ My Fav"); renderHome(); };
  $("#hm-backup-json").onclick = async () => { const bk = await exportFullBackup({ includeImages: true }); downloadTextFile(`gym2027-backup-${todayKey}.json`, JSON.stringify(bk)); state.settings.lastBackupAt = new Date().toISOString(); await safeDbPut("settings", state.settings); showToast("Backup downloaded!"); };
  $("#hm-csv").onclick = () => downloadTextFile("gym2027-workouts.csv", buildCsv(["date","sessionCode","status","completedSets","note"], state.workouts.map((w) => [w.date,w.sessionCode,w.status,w.completedSets,w.note])), "text/csv");
  $("#hm-restore-json").onclick = () => {
    const inp = $("#hidden-json-import"); inp.value = "";
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      try {
        const parsed = JSON.parse(await f.text()), check = validateBackupObject(parsed);
        if (!check.ok) { showToast(`Invalid: ${check.errors[0]}`); return; }
        await importBackupObject(parsed, "merge"); await loadUserRecords(); renderHome(); showToast("Backup restored ✓");
      } catch { showToast("Invalid JSON file."); }
    };
    inp.click();
  };
  $("#hm-redl").onclick = () => { localStorage.removeItem(OFFLINE_CACHE_FLAG); runOfflinePreloader(() => renderHome(), true); };
  $("#hm-wipe").onclick = async () => { if (confirm("Erase ALL local data and reset?") && confirm("Are you 100% sure?")) { await deleteAllData(); location.reload(); } };
}

/* ==================== TAB 2: PLAN (Clean Hero -> Primary -> Secondary Hierarchy) ==================== */
function renderPlan() {
  const root = $("#view-plan");
  const todayKey = getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const doneByDate = new Map();
  for (const w of state.workouts) if (!doneByDate.has(w.date) || w.status === "completed") doneByDate.set(w.date, w);

  // HERO: Current Week 7-day strip
  const todayMeta = getDayMeta(todayKey) || state.calendar.days[0];
  const weekDays = state.calendar.days.filter((d) => d.weekId === todayMeta.weekId);
  const wkDoneCount = weekDays.filter((d) => doneByDate.get(d.date)?.status === "completed").length;
  const wkTarget = todayMeta.phase === 3 ? (todayMeta.flexWeekTarget || 3) : Math.max(1, weekDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length);

  // PRIMARY: Selected month clean 7-col calendar grid
  const months = [
    { key: "2027-01", short: "Jan", label: "January 2027" },
    { key: "2027-02", short: "Feb", label: "February 2027" },
    { key: "2027-03", short: "Mar", label: "March 2027" },
    { key: "2027-04", short: "Apr", label: "April 2027" },
    { key: "2027-05", short: "May", label: "May 2027" },
    { key: "2027-06", short: "Jun", label: "June 2027" }
  ];
  const activeMonth = state.planMonth || "2027-01";
  const mDays = state.calendar.days.filter((d) => d.month === activeMonth);
  const firstDow = new Date(Date.UTC(Number(activeMonth.slice(0, 4)), Number(activeMonth.slice(5, 7)) - 1, 1)).getUTCDay();
  const leadingBlanks = (firstDow + 6) % 7; // Monday = 0

  const shortTag = (s) => s === "R" ? "Cardio" : (s === "L1" || s === "L2" ? "Lower" : (s === "REST" ? "Rest" : (s === "UNASSIGNED" ? "Flex" : s)));

  root.innerHTML = `
    <!-- HERO: This Week -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div class="kicker orange" style="margin:0;">Hero · This Week (${formatShortDate(weekDays[0].weekStart)} – ${formatShortDate(weekDays[weekDays.length - 1].weekEnd)})</div>
        <span class="badge orange tabular">${wkDoneCount} / ${wkTarget} Done</span>
      </div>
      <div class="pbar-track"><div class="pbar-fill emerald" style="width:${Math.min(100, Math.round((wkDoneCount / wkTarget) * 100))}%"></div></div>
      <div class="plan-week-strip">
        ${weekDays.map((d) => {
          const slot = getEffectiveSlot(d.date), done = doneByDate.get(d.date)?.status === "completed";
          return `
            <button type="button" class="wk-pill ${d.date === todayKey ? "is-today" : ""} ${done ? "is-done" : ""}" data-edit-day="${d.date}">
              <span class="d-name">${d.weekday.slice(0, 2)}</span>
              <span class="d-num">${Number(d.date.slice(8))}</span>
              <span class="d-tag">${done ? "✓" : escapeHtml(shortTag(slot))}</span>
            </button>`;
        }).join("")}
      </div>
    </div>

    <!-- PRIMARY: Visual Monthly Calendar -->
    <div class="card panel-solid">
      <div class="kicker orange">Primary · Monthly Calendar</div>
      <div class="chip-scroll">
        ${months.map((m) => `<button type="button" class="chip ${activeMonth === m.key ? "is-active" : ""}" data-pm="${m.key}">${m.short}</button>`).join("")}
      </div>
      <div class="cal-dow-row"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
      <div class="cal-grid">
        ${Array.from({ length: leadingBlanks }, () => `<div class="cal-cell is-empty"></div>`).join("")}
        ${mDays.map((d) => {
          const slot = getEffectiveSlot(d.date), done = doneByDate.get(d.date)?.status === "completed";
          const cls = done ? "is-done slot-done" : (slot === "R" ? "slot-cardio" : (["A","B","C","L1","L2"].includes(slot) ? "slot-lift" : "slot-rest"));
          return `
            <button type="button" class="cal-cell ${cls} ${d.date === todayKey ? "is-today" : ""}" data-edit-day="${d.date}">
              <span class="cn">${Number(d.date.slice(8))}</span>
              <span class="cd"></span>
            </button>`;
        }).join("")}
      </div>
      <div style="display:flex;justify-content:center;gap:12px;margin-top:10px;font-size:11px;color:var(--text-muted);">
        <span><span style="color:var(--meadow-emerald);">●</span> Done</span>
        <span><span style="color:var(--accent-bright);">●</span> Strength</span>
        <span><span style="color:var(--sky-cyan);">●</span> Cardio</span>
        <span><span>●</span> Rest</span>
      </div>
    </div>

    <!-- SECONDARY: Clean 3-Phase Roadmap -->
    <div class="card panel-solid">
      <div class="kicker sky">Secondary · 6-Month Phases</div>
      <div class="phase-roadmap">
        <div class="phase-tile ${cycle.phase <= 1 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--accent-bright);">Phase 1 · 1–10 Jan</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">Foundation &amp; 21-Day Pass</div>
          <div class="small">Lower Body &amp; Cardio every alternate day.</div>
        </div>
        <div class="phase-tile ${cycle.phase === 2 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--marigold);">Phase 2 · 11 Jan–28 Feb</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">Full Body A / B / C Rhythm</div>
          <div class="small">3 lifts + 2 cardio days. M15 optional on 10 &amp; 24 Feb.</div>
        </div>
        <div class="phase-tile ${cycle.phase === 3 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--sky-cyan);">Phase 3 · 1 Mar–30 Jun</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">Exam-Flex (3 / 4 Alternation)</div>
          <div class="small">Pick any days keeping 1 non-strength day between lifts.</div>
        </div>
      </div>
    </div>
  `;

  $$("[data-pm]").forEach((b) => { b.onclick = () => { state.planMonth = b.dataset.pm; renderPlan(); }; });
  $$("[data-edit-day]").forEach((b) => { b.onclick = () => openDayPlanModal(b.dataset.editDay); });
}

function openDayPlanModal(dateKey) {
  const curSlot = getEffectiveSlot(dateKey);
  const warnings = checkSchedulingConflicts(dateKey, curSlot, state.workouts, state.planOverrides);
  const done = state.workouts.some((w) => w.date === dateKey && w.status === "completed");
  const slots = [
    ["A", "1. Chest & Leg Press (A)"],
    ["B", "2. Pulldown & Squat (B)"],
    ["C", "3. Row & Chest Press (C)"],
    ["L1", "Lower Body & Core"],
    ["R", "Cardio & Mobility"],
    ["REST", "Rest Day"]
  ];
  openModal(`
    <div class="modal-head"><h3>${formatLongDate(dateKey)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small" style="margin-bottom:8px;">Current: <strong>${escapeHtml(getSessionTitle(curSlot))}</strong> ${done ? '<span class="badge emerald">✓ Completed</span>' : ""}</p>
    ${warnings.length ? `<div class="small" style="color:var(--marigold);margin-bottom:8px;">⚠ ${escapeHtml(warnings[0])}</div>` : ""}
    <select id="plan-slot-sel" class="input">
      ${slots.map(([c, l]) => `<option value="${c}" ${curSlot === c || (c === "L1" && curSlot === "L2") ? "selected" : ""}>${escapeHtml(l)}</option>`).join("")}
    </select>
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="plan-save-btn">Save Change</button>
      ${curSlot !== "REST" ? `<button type="button" class="btn btn-sky" id="plan-go-train">Open in Train →</button>` : ""}
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#plan-save-btn").onclick = async () => {
      const val = sh.querySelector("#plan-slot-sel").value;
      const rec = { date: dateKey, slot: val, status: "planned", updatedAt: new Date().toISOString() };
      state.planOverrides[dateKey] = rec;
      await safeDbPut("planOverrides", rec);
      closeModal(); showToast("Updated!"); renderPlan();
    };
    sh.querySelector("#plan-go-train")?.addEventListener("click", () => {
      const val = sh.querySelector("#plan-slot-sel").value;
      state.selectedTrainCode = val === "REST" ? "A" : val;
      closeModal(); switchTab("train");
    });
  });
}

/* ==================== TAB 3: TRAIN (Zero Timer, Plain Names, Step Sequence, POCO F6 Photos) ==================== */
function getSequenceItemsForCode(code) {
  if (code === "R") {
    return [
      { key: "tm", step: "01", title: "Treadmill Easy Walk (10 min max)", target: "Comfortable pace · M24", machineId: "M24", moveId: "easy_flat_walk", bodyweight: true, defaultWeight: 0, defaultReps: 10 },
      { key: "glute", step: "02", title: "Floor Glute Bridge + Heel Taps", target: "2 × 12 light control", machineId: null, moveId: "floor_glute_bridge", bodyweight: true, defaultWeight: 0, defaultReps: 12 },
      { key: "tech", step: "03", title: "Light Machine Practice (Seated Leg Curl / Calf)", target: "Unloaded practice · M06", machineId: "M06", moveId: "seated_leg_curl", bodyweight: true, defaultWeight: 0, defaultReps: 10 },
      { key: "bike", step: "04", title: "Light Stationary Bike Spin & Mobility", target: "Easy spin · M04", machineId: "M04", moveId: "easy_flat_walk", bodyweight: true, defaultWeight: 0, defaultReps: 10 }
    ];
  }
  const tmpl = state.training.templates[code] || state.training.templates.A;
  return tmpl.slots.map((moveId, idx) => {
    const move = state.training.movements[moveId];
    const last = getLastSetForMove(moveId);
    return {
      key: `${code}_${idx}_${moveId}`,
      step: String(idx + 1).padStart(2, "0"),
      moveId,
      title: move?.name || moveId,
      target: `${tmpl.defaultSets || 2} sets × ${move?.repsText || "8–10"} reps`,
      machineId: move?.machineId || null,
      bodyweight: Boolean(move?.unloadedDefault),
      defaultWeight: last?.weight != null ? Number(last.weight) : (move?.unloadedDefault ? 0 : 10),
      defaultReps: last?.reps != null ? Number(last.reps) : (move?.repMin || 10)
    };
  });
}

function renderTrain() {
  const root = $("#view-train");
  const todayKey = getTodayKey();
  const pred = getPredeterminedDaySession(todayKey);
  const code = state.selectedTrainCode || pred.sessionCode || "A";
  const items = getSequenceItemsForCode(code);

  if (!state.seqState || state.seqState.code !== code || state.seqState.date !== todayKey) {
    state.seqState = {
      id: "seq_draft_v1", date: todayKey, code,
      overrides: {}, values: {}, doneKeys: []
    };
  }
  const doneSet = new Set(state.seqState.doneKeys || []);
  const doneCount = items.filter((it) => doneSet.has(it.key)).length;
  const pct = Math.round((doneCount / Math.max(1, items.length)) * 100);
  const allDone = doneCount === items.length;

  const sessionChoices = [
    ["A", "1. Chest & Legs (A)"],
    ["B", "2. Pulldown & Squat (B)"],
    ["C", "3. Row & Chest (C)"],
    ["L1", "Lower Body & Core"],
    ["R", "Cardio & Mobility"]
  ];

  root.innerHTML = `
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div class="kicker orange" style="margin:0;">${escapeHtml(pred.todayDone ? "Next Workout Sequence" : "Today's Workout Sequence")}</div>
        <span class="badge ${allDone ? "emerald" : "orange"} tabular" id="tr-count-badge">${doneCount} / ${items.length} Done</span>
      </div>
      <h2 style="margin:4px 0 6px;">${escapeHtml(getSessionTitle(code))}</h2>
      <div class="pbar-track"><div class="pbar-fill ${allDone ? "emerald" : ""}" id="tr-prog-bar" style="width:${Math.max(4, pct)}%"></div></div>

      <div class="chip-scroll" style="margin-top:8px;">
        ${sessionChoices.map(([c, lbl]) => `<button type="button" class="chip ${c === "R" ? "sky" : ""} ${code === c || (c === "L1" && code === "L2") ? "is-active" : ""}" data-tr-code="${c}">${escapeHtml(lbl)}</button>`).join("")}
      </div>
    </div>

    <div id="tr-complete-banner">
    ${allDone ? `
      <div class="card panel-solid" style="border-color:rgba(52,211,153,0.65);background:rgba(16,40,30,0.72);">
        <h3 style="color:var(--meadow-emerald);">✓ Workout Complete!</h3>
        <p class="small" style="margin:4px 0 10px;">Every step in your sequence is saved cleanly to Progress &amp; Calendar.</p>
        <button type="button" class="btn btn-emerald btn-sm" id="tr-reset-seq">Start Another Sequence</button>
      </div>
    ` : ""}
    </div>

    <div class="seq-list">
      ${items.map((it) => {
        const effMoveId = state.seqState.overrides[it.key] || it.moveId;
        const moveObj = state.training.movements[effMoveId];
        const mId = state.seqState.overrides[it.key] ? moveObj?.machineId : it.machineId;
        const eq = mId ? getMachineObj(mId) : null;
        const photoUrl = mId ? getMachinePhotoSrc(mId, true) : "";
        const val = state.seqState.values[it.key] || { weight: it.defaultWeight, reps: it.defaultReps };
        const isDone = doneSet.has(it.key);
        const area = getMoveMuscleGroup(effMoveId).primary;
        const visual = photoUrl
          ? `<img src="${photoUrl}" alt="${escapeHtml(moveObj?.name || it.title)}" loading="lazy" />`
          : getMovementDiagramSvg(moveObj?.diagram || "walk");

        return `
          <div class="seq-card ${isDone ? "is-done" : ""}" data-seq-card="${it.key}">
            <div class="seq-media ${eq?.isLabelPhoto ? "is-label" : ""}" ${photoUrl ? `data-zoom-img="${photoUrl}" data-zoom-title="${escapeHtml(moveObj?.name || it.title)}"` : ""}>
              ${visual}
              <span class="seq-step-badge">Step ${it.step}</span>
              ${mId ? `<span class="seq-station-badge">${mId} · ${escapeHtml(area)}</span>` : `<span class="seq-station-badge">${escapeHtml(area)}</span>`}
            </div>
            <div class="seq-body">
              <div class="seq-head">
                <div>
                  <h3 style="font-size:17px;">${escapeHtml(state.seqState.overrides[it.key] ? (moveObj?.name || it.title) : it.title)}</h3>
                  <div class="small">${escapeHtml(it.target)} · ${escapeHtml(moveObj?.keyCue || "Move smoothly without pain.")}</div>
                </div>
                ${code !== "R" ? `<button type="button" class="pill-btn" data-swap-key="${it.key}" data-move-id="${effMoveId}">Swap</button>` : ""}
              </div>

              ${!it.bodyweight ? `
                <div class="seq-controls">
                  <div class="mini-stepper">
                    <button type="button" data-sq="${it.key}" data-f="weight" data-d="-2.5">−</button>
                    <span data-sq-disp="${it.key}:weight">${val.weight} kg</span>
                    <button type="button" data-sq="${it.key}" data-f="weight" data-d="2.5">+</button>
                  </div>
                  <div class="mini-stepper">
                    <button type="button" data-sq="${it.key}" data-f="reps" data-d="-1">−</button>
                    <span data-sq-disp="${it.key}:reps">${val.reps} reps</span>
                    <button type="button" data-sq="${it.key}" data-f="reps" data-d="1">+</button>
                  </div>
                </div>
              ` : `<div style="height:10px;"></div>`}

              <button type="button" class="btn btn-primary btn-block seq-done-btn" data-done-key="${it.key}" data-move-id="${effMoveId}" data-mach-id="${mId || ""}">
                ${isDone ? "✓ Completed (Tap to undo)" : "✓ Mark Done"}
              </button>
            </div>
          </div>`;
      }).join("")}
    </div>
  `;

  $$("[data-tr-code]").forEach((b) => {
    b.onclick = () => { state.selectedTrainCode = b.dataset.trCode; renderTrain(); };
  });
  const bindReset = () => $("#tr-reset-seq")?.addEventListener("click", async () => {
    state.seqState = { id: "seq_draft_v1", date: todayKey, code, overrides: {}, values: {}, doneKeys: [] };
    await safeDbPut("checkpoint", state.seqState);
    renderTrain();
  });
  bindReset();
  $$("[data-zoom-img]").forEach((el) => {
    el.onclick = () => openModal(`<div class="modal-head"><h3>${escapeHtml(el.dataset.zoomTitle)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div><img src="${el.dataset.zoomImg}" style="width:100%;max-height:72dvh;object-fit:contain;border-radius:16px;"/>`, (sh) => { sh.querySelector("#m-close").onclick = closeModal; });
  });
  $$("[data-sq]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.sq, f = btn.dataset.f, d = Number(btn.dataset.d);
      const item = items.find((x) => x.key === k);
      const cur = state.seqState.values[k] || { weight: item?.defaultWeight || 0, reps: item?.defaultReps || 10 };
      cur[f] = Math.max(0, Number((cur[f] + d).toFixed(1)));
      state.seqState.values[k] = cur;
      const disp = document.querySelector(`[data-sq-disp="${k}:${f}"]`);
      if (disp) disp.textContent = f === "weight" ? `${cur[f]} kg` : `${cur[f]} reps`;
      if (navigator.vibrate) try { navigator.vibrate(4); } catch {}
      safeDbPut("checkpoint", state.seqState);
    };
  });
  $$("[data-swap-key]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.swapKey, activeIds = items.map((x) => state.seqState.overrides[x.key] || x.moveId);
      const sub = getSafeBusySubstitute(btn.dataset.moveId, state.training, activeIds);
      state.seqState.overrides[k] = sub.moveId;
      safeDbPut("checkpoint", state.seqState);
      showToast(`Swapped to ${sub.name}`);
      renderTrain();
    };
  });
  $$("[data-done-key]").forEach((btn) => {
    btn.onclick = async () => {
      const k = btn.dataset.doneKey, moveId = btn.dataset.moveId, machId = btn.dataset.machId || null;
      const doneArr = new Set(state.seqState.doneKeys || []);
      const cardEl = document.querySelector(`[data-seq-card="${k}"]`);
      const wasDone = doneArr.has(k);

      if (wasDone) {
        doneArr.delete(k);
        state.seqState.doneKeys = Array.from(doneArr);
        cardEl?.classList.remove("is-done");
        btn.textContent = "✓ Mark Done";
      } else {
        doneArr.add(k);
        state.seqState.doneKeys = Array.from(doneArr);
        cardEl?.classList.add("is-done");
        btn.textContent = "✓ Completed (Tap to undo)";

        const item = items.find((x) => x.key === k);
        const val = state.seqState.values[k] || { weight: item?.defaultWeight || 0, reps: item?.defaultReps || 10 };
        if (!item?.bodyweight) {
          const setRec = {
            id: uid("set"), workoutId: `seq_${todayKey}_${code}`, date: todayKey, moveId,
            moveName: state.training.movements[moveId]?.name || item?.title || moveId,
            machineId: machId, setNum: 1, weight: val.weight, reps: val.reps, rir: 2,
            formControlled: true, loggedAt: new Date().toISOString()
          };
          await safeDbPut("sets", setRec);
          state.sets.push(setRec);
        }
        if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
      }

      const newCount = items.filter((it) => doneArr.has(it.key)).length;
      const newPct = Math.round((newCount / Math.max(1, items.length)) * 100);
      const isComplete = newCount === items.length;
      const badge = $("#tr-count-badge"), bar = $("#tr-prog-bar"), banner = $("#tr-complete-banner");
      if (badge) { badge.textContent = `${newCount} / ${items.length} Done`; badge.className = `badge ${isComplete ? "emerald" : "orange"} tabular`; }
      if (bar) { bar.style.width = `${Math.max(4, newPct)}%`; bar.className = `pbar-fill ${isComplete ? "emerald" : ""}`; }

      await safeDbPut("checkpoint", state.seqState);

      if (isComplete && !wasDone) {
        const wRec = {
          id: `seq_${todayKey}_${code}`, date: todayKey, sessionCode: code, durationMode: "regular",
          status: "completed", timeOfDay: getAutoTimeOfDay(), completedSets: items.length,
          note: `${getSessionTitle(code)} completed`, completedAt: new Date().toISOString()
        };
        await safeDbPut("workouts", wRec);
        state.workouts = state.workouts.filter((w) => w.id !== wRec.id);
        state.workouts.push(wRec);
        if (banner) {
          banner.innerHTML = `<div class="card panel-solid" style="border-color:rgba(52,211,153,0.65);background:rgba(16,40,30,0.72);"><h3 style="color:var(--meadow-emerald);">✓ Workout Complete!</h3><p class="small" style="margin:4px 0 10px;">Every step in your sequence is saved cleanly to Progress &amp; Calendar.</p><button type="button" class="btn btn-emerald btn-sm" id="tr-reset-seq">Start Another Sequence</button></div>`;
          bindReset();
        }
        launchHeartBurst();
        showToast("All done! Session saved 🎉");
      } else if (!isComplete && banner) {
        banner.innerHTML = "";
      }
    };
  });
}

/* ==================== TAB 4: MACHINES (Simple, Visual, Zero Text Wall) ==================== */
function renderMachineCardsHtml() {
  const q = state.machineSearch.trim().toLowerCase();
  const list = state.equipment.machines.filter((m) => (state.machineCategory === "All" || m.category === state.machineCategory) && (!q || `${m.id} ${m.name} ${m.trainedArea}`.toLowerCase().includes(q)));
  return list.map((m) => {
    const meta = getMachineMeta(m.id);
    return `
      <button type="button" class="machine-card" data-open-machine="${m.id}">
        <div class="machine-card-img ${m.isLabelPhoto ? "is-label" : ""}">
          <img src="${getMachinePhotoSrc(m.id, false)}" alt="${escapeHtml(m.name)}" loading="lazy" decoding="async" />
          <span class="seq-step-badge">${m.id}</span>
          ${meta.familiarity > 0 ? `<span class="seq-station-badge">Lvl ${meta.familiarity}/4</span>` : ""}
        </div>
        <div class="machine-card-info">
          <div style="min-width:0;">
            <div style="font-size:15px;font-weight:820;line-height:1.2;">${escapeHtml(m.name)}</div>
            <div class="small">${escapeHtml(m.trainedArea)}</div>
          </div>
          <span class="badge orange">Open</span>
        </div>
      </button>`;
  }).join("");
}

function renderMachines() {
  const root = $("#view-machines");
  const cats = ["All", ...state.equipment.categories];

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Gym Machines · M01–M25</div>
      <input id="eq-search" class="input" placeholder="Search chest, leg, cable, M15…" value="${escapeHtml(state.machineSearch)}" />
      <div class="chip-scroll" style="margin-top:8px;">
        ${cats.map((c) => `<button type="button" class="chip ${state.machineCategory === c ? "is-active" : ""}" data-eq-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
      </div>
    </div>

    <div class="machine-grid" id="eq-grid-list">${renderMachineCardsHtml()}</div>
  `;
  const bindCards = () => $$("[data-open-machine]").forEach((b) => { b.onclick = () => openMachineModal(b.dataset.openMachine); });
  bindCards();
  $("#eq-search").oninput = (e) => { state.machineSearch = e.target.value; $("#eq-grid-list").innerHTML = renderMachineCardsHtml(); bindCards(); };
  $$("[data-eq-cat]").forEach((b) => { b.onclick = () => { state.machineCategory = b.dataset.eqCat; renderMachines(); }; });
}

function openMachineModal(id) {
  const m = getMachineObj(id); if (!m) return;
  const meta = getMachineMeta(id), fullSrc = getMachinePhotoSrc(id, true);
  openModal(`
    <div class="modal-head"><div><div class="kicker orange">${m.id} · ${escapeHtml(m.trainedArea)}</div><h3>${escapeHtml(m.name)}</h3></div><button type="button" class="icon-btn" id="m-close">×</button></div>
    <img src="${fullSrc}" alt="${escapeHtml(m.name)}" style="width:100%;max-height:300px;object-fit:contain;background:#120b0e;border-radius:16px;margin-bottom:10px;" />
    <p class="small" style="margin-bottom:10px;"><strong>Quick tip:</strong> ${escapeHtml(m.setupAction)}</p>
    <label class="field-label">Familiarity</label>
    <div class="chip-row">
      ${[0,1,2,3,4].map((v) => `<button type="button" class="chip ${Number(meta.familiarity) === v ? "is-active" : ""}" data-fam-v="${v}">${v === 0 ? "New" : `Lvl ${v}`}</button>`).join("")}
    </div>
    <label class="field-label" for="eq-seat" style="margin-top:8px;">Saved Weight / Pin / Seat Note</label>
    <input id="eq-seat" class="input" value="${escapeHtml(meta.settings || "")}" placeholder="e.g. Seat 4 · 15 kg" />
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="eq-save">Save</button>
      <button type="button" class="btn btn-sm" id="eq-rep-img">Replace Photo</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    let fam = Number(meta.familiarity) || 0;
    sh.querySelectorAll("[data-fam-v]").forEach((b) => {
      b.onclick = () => { fam = Number(b.dataset.famV); sh.querySelectorAll("[data-fam-v]").forEach((x) => x.classList.toggle("is-active", Number(x.dataset.famV) === fam)); };
    });
    sh.querySelector("#eq-save").onclick = async () => {
      const upd = { ...meta, id, familiarity: fam, settings: sh.querySelector("#eq-seat").value.trim() };
      state.equipmentMeta[id] = upd; await safeDbPut("equipmentMeta", upd);
      closeModal(); showToast(`${id} saved`); renderMachines();
    };
    sh.querySelector("#eq-rep-img").onclick = () => triggerLocalPhotoUpload(`machine_${id}`, "machine");
  });
}

function triggerLocalPhotoUpload(photoId, kind) {
  const inp = $("#hidden-photo-input"); inp.value = "";
  inp.onchange = async () => {
    const file = inp.files?.[0]; if (!file) return;
    const rec = { id: photoId, kind, date: getTodayKey(), blob: file, mime: file.type, updatedAt: new Date().toISOString() };
    await safeDbPut("photos", rec);
    state.photos = state.photos.filter((p) => p.id !== photoId); state.photos.push(rec);
    const oldUrl = state.photoUrls.get(photoId); if (oldUrl) URL.revokeObjectURL(oldUrl);
    state.photoUrls.set(photoId, URL.createObjectURL(file));
    showToast("Photo saved privately ✓");
    if (kind === "machine") openMachineModal(photoId.replace("machine_", ""));
    else renderProgressTab($("#view-progress"), state, getProgressCtx());
  };
  inp.click();
}

/* ==================== Shared Modals (Tape Measurements + Workout Detail) ==================== */
function openCheckInModal(dateKey, isMonthly) {
  openModal(`
    <div class="modal-head"><h3>Body &amp; Tape Log</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <div class="field-grid-2">
      <div><label class="field-label" for="ci-w">Weight (kg)</label><input id="ci-w" class="input" type="number" step="0.1" value="${state.quickWeightDraft || 79.1}"/></div>
      <div><label class="field-label" for="ci-navel">Navel Waist (cm)</label><input id="ci-navel" class="input" type="number" step="0.1" placeholder="98"/></div>
      <div><label class="field-label" for="ci-chest">Chest (cm)</label><input id="ci-chest" class="input" type="number" step="0.1"/></div>
      <div><label class="field-label" for="ci-sh">Shoulders (cm)</label><input id="ci-sh" class="input" type="number" step="0.1"/></div>
      <div><label class="field-label" for="ci-neck">Neck (cm)</label><input id="ci-neck" class="input" type="number" step="0.1"/></div>
      <div><label class="field-label" for="ci-arm">Upper Arm (cm)</label><input id="ci-arm" class="input" type="number" step="0.1"/></div>
    </div>
    <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="ci-save">Save Measurements ✓</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    const num = (sel) => { const v = sh.querySelector(sel).value.trim(); return v === "" ? null : Number(v); };
    sh.querySelector("#ci-save").onclick = async () => {
      const rec = {
        id: uid("meas"), date: dateKey, type: isMonthly ? "monthly" : "weekly",
        weightKg: num("#ci-w"), heightCm: state.profile.baseline.heightCm || 170,
        waistNavelCm: num("#ci-navel"), chestCm: num("#ci-chest"),
        shouldersCm: num("#ci-sh"), neckCm: num("#ci-neck"), upperArmCm: num("#ci-arm"),
        savedAt: new Date().toISOString()
      };
      await safeDbPut("measurements", rec); state.measurements.push(rec); state.measurements.sort((a, b) => a.date.localeCompare(b.date));
      closeModal(); showToast("Measurements saved!"); renderTab(state.activeTab);
    };
  });
}

function openWorkoutDetailModal(workoutId) {
  const w = state.workouts.find((x) => x.id === workoutId); if (!w) return;
  const sets = state.sets.filter((s) => s.workoutId === workoutId);
  openModal(`
    <div class="modal-head"><h3>${formatLongDate(w.date)} · ${escapeHtml(getSessionTitle(w.sessionCode))}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <div style="display:grid;gap:6px;">
      ${sets.length ? sets.map((s) => `<div style="padding:8px 10px;border-radius:12px;background:rgba(255,244,232,0.06);"><strong>${escapeHtml(s.moveName)}</strong> · ${s.weight ?? "BW"} kg × ${s.reps} reps</div>`).join("") : `<p class="small">${escapeHtml(w.note || "Session completed")}</p>`}
    </div>
    <button type="button" class="btn btn-danger btn-sm btn-block" style="margin-top:12px;" id="wrk-del">Delete Entry</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#wrk-del").onclick = async () => {
      if (!confirm("Delete this workout?")) return;
      await dbDelete("workouts", w.id); for (const s of sets) await dbDelete("sets", s.id);
      state.workouts = state.workouts.filter((x) => x.id !== w.id); state.sets = state.sets.filter((s) => s.workoutId !== w.id);
      closeModal(); showToast("Deleted"); renderTab(state.activeTab);
    };
  });
}

/* ==================== Verbatim Resume Heart Burst & Live Clock ==================== */
function launchHeartBurst() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  const burst = document.createElement("div");
  const heartColors = ["#ff684b", "#ff9770", "#f0eeee", "#f2a7a1"];
  burst.className = "heart-burst";
  for (let index = 0; index < 38; index += 1) {
    const heart = document.createElement("span");
    const angle = (Math.PI * 2 * index) / 38 + (Math.random() - 0.5) * 0.35;
    const distance = 150 + Math.random() * 720;
    heart.className = "heart-particle";
    heart.textContent = "♥";
    heart.style.setProperty("--heart-color", heartColors[index % heartColors.length]);
    heart.style.setProperty("--heart-size", `${14 + Math.random() * 28}px`);
    heart.style.setProperty("--heart-x", `${Math.cos(angle) * distance}px`);
    heart.style.setProperty("--heart-y", `${Math.sin(angle) * distance}px`);
    heart.style.setProperty("--heart-rotate", `${-180 + Math.random() * 360}deg`);
    heart.style.animationDelay = `${Math.random() * 0.13}s`;
    burst.appendChild(heart);
  }
  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), 1600);
}

function startClockLoop() {
  clearInterval(state.timerInterval);
  state.timerInterval = setInterval(() => {
    const now = Date.now(), tStr = getDisplayClock(now);
    const livePill = $("#today-live-clock"); if (livePill) livePill.textContent = formatLiveWatch(now);
    const ts = $("#top-clock-sub"); if (ts) ts.textContent = tStr.slice(0, 5);
    const cd = getExamCountdownParts(now);
    const dEl = document.querySelector("[data-cd-d]"), hEl = document.querySelector("[data-cd-h]"), mEl = document.querySelector("[data-cd-m]"), sEl = document.querySelector("[data-cd-s]");
    if (dEl) dEl.textContent = String(cd.days);
    if (hEl) hEl.textContent = String(cd.hours).padStart(2, "0");
    if (mEl) mEl.textContent = String(cd.mins).padStart(2, "0");
    if (sEl) sEl.textContent = String(cd.secs).padStart(2, "0");
  }, 1000);
}

async function boot() {
  await loadSeedFiles();
  await loadUserRecords();
  applyGlassVars();
  initLiveWallpaper();
  initDynamicScrollGlass();
  initMobileDock();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  $$(".desk-nav-btn").forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
  $("#brand-home").onclick = () => switchTab("home");
  $("#btn-glass-mode").onclick = cycleGlassMode;
  $("#btn-jump-look").onclick = () => {
    if (state.activeTab !== "home") switchTab("home", { keepScroll: true });
    setTimeout(() => document.getElementById("look-backup-section")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  $("#love-easter-egg").onclick = () => { launchHeartBurst(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  $("#back-to-top").onclick = () => { launchHeartBurst(); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const finishBoot = () => {
    renderHome(); syncDock("home"); startClockLoop();
  };
  if (!(await isPasscodeUnlocked())) setupPasscodeGate(finishBoot);
  else runOfflinePreloader(finishBoot, false);
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;inset:0;background:#130d10;color:#fff;padding:24px;z-index:999;"><h2>Startup error</h2><p>${escapeHtml(err.message)}</p></div>`);
});
