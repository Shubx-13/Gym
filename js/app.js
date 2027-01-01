/* ==========================================================================
   GYM 2027 — Main SPA Controller (Burnt-Orange Study/Resume Theme)
   - One-time passcode (13713) + offline preloader
   - Live animated POCO_F6_IIM_Indore_Kabir_Wallpaper across ALL screens
   - Home, Plan, Train (simplified mobile-first + complete 59–94), Progress,
     Machines (PDF-clean), and Photo-only Why board.
   ========================================================================== */

import {
  CYCLE_START, CYCLE_END, TREADMILL_MAX_SEC,
  escapeHtml, getIstParts, addDaysToKey, formatShortDate, formatLongDate, formatMmSs,
  getCycleStatus, getMonthSegmentFractions, computeChallengeState,
  hasAttendanceDurationConflict, calculateNavyBodyFat, evaluateSafetyCheck,
  getNextStrengthLetter, checkSchedulingConflicts, buildSessionPlan,
  getSafeBusySubstitute, computeLiveTimer, suggestNextLoad,
  computeFixedAdherence, computeFlexibleWeekSummary, generateCheckInIcs,
  getMoveMuscleGroup
} from "./core.js";
import {
  openDb, dbGet, dbGetAll, dbPut, dbDelete,
  isPasscodeUnlocked, setPasscodeUnlocked, getStorageStatus,
  exportFullBackup, validateBackupObject, importBackupObject,
  deleteAllData, buildCsv, downloadTextFile, pushBackupToGitHub
} from "./storage.js";
import { getMovementDiagramSvg } from "./diagrams.js";
import { initLiveWallpaper } from "./wallpaper.js";
import { renderProgressTab } from "./progress.js";
import { enterWhy, leaveWhy } from "./why.js";

const PASSCODE = "13713";
const OFFLINE_CACHE_FLAG = "gym2027_offline_ready_v3";
const EXAM_TARGET_MS = Date.parse("2027-04-12T09:00:00+05:30");

const QUOTES = [
  { text: "Consistency is not a streak. It is the decision to return.", author: "Shubham" },
  { text: "Finish every set feeling two or three clean reps left in reserve.", author: "Safety Rule" },
  { text: "Never mind failures; they are quite natural, they are the beauty of life.", author: "Swami Vivekananda" },
  { text: "सूरा सोई सराहिये, लड़े मुक्ति के हेत। पुर्जा पुर्जा कट पड़े, तो भी ना छाड़े खेत।।", author: "कबीर साहब" },
  { text: "Protect sleep and IPMAT study energy; a challenge never overrides safety.", author: "Recovery Principle" }
];

const DEFAULT_SETTINGS = {
  id: "app_settings",
  timeFormat: "24h",
  glassMode: "frosted",
  glassAlpha: 0.34,
  glassBlur: 13,
  favAlpha: 0.34,
  favBlur: 13,
  discretionMode: false,
  showBodyOnHome: false,
  wakeLockEnabled: false,
  restVibrate: false,
  restBeep: false,
  silentMode: false,
  photoDiaryEnabled: true,
  studyFocusNoteEnabled: true,
  bodyFatCalcEnabled: true,
  ongoingMin45Rule: true,
  reminderTime: "08:00",
  lastBackupAt: null,
  previewDateOverride: null,
  expandedMonths: ["2027-01"],
  expandedWeeks: ["2027-01-01"],
  quoteIdx: 0,
  ghOwner: "Shubx-13",
  ghRepo: "",
  ghPath: "gym-backup.json",
  ghToken: ""
};

const state = {
  calendar: null, training: null, equipment: null, profileSeed: null, profile: null,
  settings: { ...DEFAULT_SETTINGS },
  attendance: [], workouts: [], sets: [], planOverrides: {}, equipmentMeta: {},
  measurements: [], notes: [], photos: [], reminders: [], checkpoint: null,
  activeAttendanceVisit: null, // Live Gym Entry/Exit stopwatch separate from workout
  activeTab: "home",
  progressSubTab: "overview",
  chartRange: "full",
  chartMoveId: "seated_chest_press",
  historyFilter: "", histFilterType: "ALL", histFilterArea: "ALL", histFilterMachine: "ALL",
  machineSearch: "", machineCategory: "All",
  trainDraft: {
    sessionCode: null, durationMode: "regular", m15TrialActive: false,
    safety: { painToday: "no", shoulderNormal: "yes", energy: "good", sleepHours: "6_to_8", stress: "normal", sore: "no", hardMma: "no", lateFollowedByEarly: "no", redFlags: [] }
  },
  lastUndo: null,
  photoUrls: new Map(),
  wakeLockSentinel: null,
  beepFiredForDeadline: 0,
  timerInterval: 0,
  actionBusy: false
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function uid(prefix = "id") { return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`; }
function getTodayKey() { return state.settings.previewDateOverride || getIstParts(Date.now()).dateKey; }
function getDisplayClock(nowMs = Date.now()) { const p = getIstParts(nowMs); return state.settings.timeFormat === "12h" ? p.time12 : p.time24; }
function getDisplayShortTime(ms) { const p = getIstParts(ms); return state.settings.timeFormat === "12h" ? p.time12.replace(/:\d{2}\s/, " ") : p.time24.slice(0, 5); }
function getAutoTimeOfDay(nowMs = Date.now()) { return getIstParts(nowMs).hour >= 20 ? "night" : "morning"; }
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

function showToast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove("show"), 2600);
}

async function safeDbPut(store, rec) {
  try { await dbPut(store, rec); return true; }
  catch (err) { console.error(err); showToast(`Save error (${store}): ${err.message || "storage unavailable"}`); return false; }
}

/* ==================== Data Loading & Persistence ==================== */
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
  const [prof, set, att, wrk, sts, pov, eqm, meas, nts, ph, rem, cp, attClock] = await Promise.all([
    dbGet("profile", "main_profile"), dbGet("settings", "app_settings"),
    dbGetAll("attendance"), dbGetAll("workouts"), dbGetAll("sets"),
    dbGetAll("planOverrides"), dbGetAll("equipmentMeta"), dbGetAll("measurements"),
    dbGetAll("notes"), dbGetAll("photos"), dbGetAll("reminders"),
    dbGet("checkpoint", "active_session"), dbGet("checkpoint", "active_attendance")
  ]);
  if (prof) state.profile = prof;
  else { state.profile = { id: "main_profile", ...structuredClone(state.profileSeed) }; await safeDbPut("profile", state.profile); }
  state.settings = { ...DEFAULT_SETTINGS, ...(set || {}) };
  state.attendance = att || [];
  state.workouts = wrk || [];

  // Pre-seed 1 Jan 2027 (Day 1) as already completed + 16/21 gym credit once on fresh installs
  const day1Seeded = await dbGet("settings", "day1_seeded_v1");
  if (!day1Seeded && state.workouts.length === 0 && state.attendance.length === 0) {
    const day1Workout = {
      id: "wrk_2027_01_01_seed", date: "2027-01-01", sessionCode: "R", durationMode: "recovery45",
      status: "completed", timeOfDay: "evening", lowEnergy: false, plannedSets: 1, completedSets: 0,
      skippedCount: 0, startedAtMs: Date.parse("2027-01-01T17:15:00+05:30"),
      endedAtMs: Date.parse("2027-01-01T18:00:00+05:30"), elapsedSec: 2700, activeSec: 2400,
      treadmillSec: 600, painReported: false, studyFocusRating: 4,
      note: "Day 1 completed (1 Jan 2027)", completedAt: "2027-01-01T18:00:00+05:30"
    };
    const day1Attendance = {
      date: "2027-01-01", entryMs: day1Workout.startedAtMs, exitMs: day1Workout.endedAtMs,
      elapsedSec: 2700, gymConfirmed: true, note: "Day 16/21 confirmed (1 Jan 2027)"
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
  state.reminders = rem || [];
  state.checkpoint = cp?.active ? cp : null;
  state.activeAttendanceVisit = attClock?.active ? attClock : null;

  for (const url of state.photoUrls.values()) URL.revokeObjectURL(url);
  state.photoUrls.clear();
  for (const p of state.photos) {
    if (p.blob instanceof Blob) state.photoUrls.set(p.id, URL.createObjectURL(p.blob));
  }
}

function getMachinePhotoSrc(machineId, full = false) {
  const m = state.equipment.machines.find((x) => x.id === machineId);
  if (!m) return "";
  const repUrl = state.photoUrls.get(`machine_${machineId}`);
  if (repUrl) return repUrl;
  return full ? m.full : m.thumb;
}
function getDayMeta(dateKey) { return state.calendar.days.find((d) => d.date === dateKey) || null; }
function getEffectiveSlot(dateKey) { return state.planOverrides[dateKey]?.slot || getDayMeta(dateKey)?.plannedSlot || "REST"; }
function getMachineMeta(id) {
  const m = state.equipment.machines.find((x) => x.id === id);
  return {
    id, familiarity: "unknown", settings: "", loadBasis: m?.defaultLoadBasis || "unknown",
    lastFormCheck: "", needTrainer: false, confirmedId: false, userNotes: "", m15Status: "not_started",
    ...(state.equipmentMeta[id] || {})
  };
}

function getComparableSessionsForMove(moveId) {
  const byWorkout = new Map();
  for (const s of state.sets) {
    if (s.moveId !== moveId) continue;
    const w = state.workouts.find((x) => x.id === s.workoutId);
    if (!w || w.status !== "completed") continue;
    if (!byWorkout.has(w.id)) byWorkout.set(w.id, { w, sets: [] });
    byWorkout.get(w.id).sets.push(s);
  }
  return Array.from(byWorkout.values())
    .sort((a, b) => a.w.date.localeCompare(b.w.date))
    .map(({ w, sets }) => ({
      date: w.date, isShort: w.durationMode !== "regular", isTour: Boolean(w.isTour),
      isSubstitution: sets.some((s) => s.swapped), painReported: Boolean(w.painReported) || sets.some((s) => s.pain),
      lowEnergy: Boolean(w.lowEnergy), loadBasis: sets[0]?.loadBasis || "unknown",
      allRegularSetsDone: sets.length >= (w.plannedSets || 1), formControlled: sets.every((s) => s.formControlled !== false),
      minReps: Math.min(...sets.map((s) => Number(s.reps) || 0)),
      minRir: Math.min(...sets.map((s) => (s.rir == null ? -1 : Number(s.rir)))),
      weight: sets[0]?.weight != null ? Number(sets[0].weight) : null
    }));
}

function getLastSetForMove(moveId) {
  const matching = state.sets.filter((s) => s.moveId === moveId).sort((a, b) => (b.loggedAt || "").localeCompare(a.loggedAt || ""));
  return matching[0] || null;
}

/* ==================== Glass Mode Engine ==================== */
function getDynamicGlass(now = new Date()) {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins >= 300 && mins < 720) return { alpha: 0.22, blur: 10, scrim: 0.22 };
  if (mins >= 720 && mins < 1020) return { alpha: 0.26, blur: 11, scrim: 0.26 };
  if (mins >= 1020 && mins < 1230) return { alpha: 0.32, blur: 13, scrim: 0.32 };
  return { alpha: 0.40, blur: 14, scrim: 0.40 };
}

function applyGlassVars() {
  const mode = state.settings.glassMode || "frosted";
  let a = state.settings.glassAlpha ?? 0.34, b = state.settings.glassBlur ?? 13;
  let sc = Math.max(0.14, Math.min(0.48, a * 0.9));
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
  if (next === "frosted") { state.settings.glassAlpha = 0.38; state.settings.glassBlur = 13; }
  if (next === "fav") { state.settings.glassAlpha = state.settings.favAlpha ?? 0.34; state.settings.favBlur = state.settings.favBlur ?? 13; }
  applyGlassVars();
  safeDbPut("settings", state.settings);
  showToast(`Glass mode: ${next === "fav" ? "★ My Fav" : next}`);
}

/* ==================== One-Time Passcode (13713) + Offline Preloader ==================== */
function getPrecacheList() {
  const files = [
    "./", "index.html", "manifest.webmanifest",
    "css/tokens.css", "css/app.css", "css/why.css",
    "js/core.js", "js/storage.js", "js/diagrams.js", "js/wallpaper.js", "js/progress.js", "js/why.js", "js/app.js",
    "data/calendar.json", "data/training.json", "data/equipment.json", "data/profile.seed.json",
    "assets/iim-indore-portrait.jpg", "assets/icons/favicon.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png",
    "assets/why/no-cap.mp3", "assets/why/wavy.mp3", "assets/why/villa.webp", "assets/why/mountain.webp",
    "assets/why/trophy.webp", "assets/why/foundation-day.webp", "assets/why/podium.webp",
    "assets/why/butterfly-effect.webp", "assets/why/flower-bicycle.webp", "assets/why/iim-badminton-1.webp", "assets/why/iim-badminton-2.webp"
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

  if (!location.protocol.startsWith("http")) {
    bar.style.transform = "scaleX(1)";
    pctEl.textContent = "Local preview";
    stageEl.textContent = "Offline service worker needs HTTP/HTTPS (GitHub Pages).";
    contBtn.classList.add("show"); contBtn.onclick = () => finishLoader(onDone);
    return;
  }
  const files = getPrecacheList();
  if (!force && localStorage.getItem(OFFLINE_CACHE_FLAG) === "1") { finishLoader(onDone); return; }

  const shellCache = await caches.open("gym2027-shell-v3").catch(() => null);
  const mediaCache = await caches.open("gym2027-media-v3").catch(() => null);
  let done = 0, bytes = 0, failed = [];
  const t0 = performance.now();

  const updateUi = (label) => {
    bar.style.transform = `scaleX(${Math.max(0.03, done / files.length)})`;
    pctEl.textContent = `${Math.round((done / files.length) * 100)}%`;
    mbEl.textContent = `${done} / ${files.length} · ${(bytes / 1048576).toFixed(1)} MB`;
    const elapsed = Math.max(0.1, (performance.now() - t0) / 1000);
    const rate = bytes / elapsed;
    speedEl.textContent = rate > 0 ? `${(rate / 1048576).toFixed(2)} MB/s` : "—";
    etaEl.textContent = done >= files.length ? "Done" : `~${Math.max(1, Math.ceil((elapsed / Math.max(1, done)) * (files.length - done)))}s left`;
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
          const cache = /\.(jpe?g|webp|png|mp3|ico)$/i.test(path) ? mediaCache : shellCache;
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
    setTimeout(() => finishLoader(onDone), 340);
  } else {
    updateUi(`${failed.length} file(s) failed — retry or continue.`);
    retryBtn.classList.add("show"); contBtn.classList.add("show");
    retryBtn.onclick = async () => {
      retryBtn.classList.remove("show"); contBtn.classList.remove("show");
      done = files.length - failed.length;
      await downloadList(failed.slice());
      if (!failed.length) {
        try { localStorage.setItem(OFFLINE_CACHE_FLAG, "1"); } catch {}
        updateUi("Offline kit ready ✓");
        setTimeout(() => finishLoader(onDone), 340);
      } else { retryBtn.classList.add("show"); contBtn.classList.add("show"); }
    };
    contBtn.onclick = () => finishLoader(onDone);
  }
}

function finishLoader(onDone) {
  const loader = $("#gate-loader");
  loader.classList.add("is-leaving");
  setTimeout(() => { loader.classList.remove("is-active", "is-leaving"); document.documentElement.classList.remove("needs-gate"); onDone?.(); }, 360);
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
      errEl.textContent = "Wrong passcode. Try again.";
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
  setTimeout(() => input.focus({ preventScroll: true }), 160);
}

/* ==================== Navigation & Liquid Glass Mobile Dock ==================== */
function switchTab(tab, opts = {}) {
  if (state.checkpoint && !state.checkpoint.minimized && state.activeTab === "train" && tab !== "train") {
    state.checkpoint.minimized = true;
    safeDbPut("checkpoint", state.checkpoint);
    showToast("Workout running in background — tap Train to resume.");
  }
  if (state.activeTab === "why" && tab !== "why") leaveWhy();
  state.activeTab = tab;
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tab}`));
  $$(".desk-nav-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === tab));
  document.body.classList.toggle("workout-focus-mode", Boolean(tab === "train" && state.checkpoint && !state.checkpoint.minimized));
  syncDock(tab);
  if (tab === "why") enterWhy(() => switchTab("home"));
  else { renderTab(tab); if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: "instant" }); }
}

let syncDock = () => {};
function initMobileDock() {
  const dock = $("#mobile-bottom-dock"), track = $("#mob-dock-track"), lens = $("#mob-dock-lens");
  if (!dock || !track || !lens) return;
  const items = Array.from(track.querySelectorAll(".mob-dock-item[data-dock-tab]"));
  if (!items.length) return;

  const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  let activeDockId = state.activeTab || items[0].dataset.dockTab;
  let dragState = null;
  let hoveredScrubTab = null;
  let suppressClickUntil = 0;
  let autoPanRaf = 0;
  let lensClearTimer = 0;
  let glideClearTimer = 0;

  let tabLefts = [];
  let tabWidths = [];
  let trackWidth = 0;
  let trackScrollWidth = 0;
  let maxTrackScroll = 0;
  let centerBias = 0;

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
    const x = tabLefts[tabIndex];
    const width = tabWidths[tabIndex];
    if (!width) return;
    setLensRect(x, width, 1, 1, instant);
    dock.classList.remove("is-gliding");
  };

  const findNearestTabByClientX = (clientX) => {
    const rect = track.getBoundingClientRect();
    const trackX = clientX - rect.left + track.scrollLeft;
    let bestTab = items[0];
    let bestDistance = Infinity;
    for (let i = 0; i < items.length; i++) {
      const center = (tabLefts[i] ?? items[i].offsetLeft) + ((tabWidths[i] ?? items[i].offsetWidth) / 2);
      const dist = Math.abs(trackX - center);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestTab = items[i];
      }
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

  const stopAutoPan = () => {
    if (autoPanRaf) cancelAnimationFrame(autoPanRaf);
    autoPanRaf = 0;
  };

  const runAutoPan = () => {
    if (!dragState?.scrubbing) { stopAutoPan(); return; }
    const rect = track.getBoundingClientRect();
    const edgeZone = 28;
    const edgeGain = dragState.hasLeftEdge ? 1.0 : Math.min(1.0, Math.abs(dragState.clientX - dragState.startX) / 26);
    if (maxTrackScroll > 1 && edgeGain > 0.08) {
      let delta = 0;
      if (dragState.clientX < rect.left + edgeZone) {
        delta = -((rect.left + edgeZone - dragState.clientX) / edgeZone) * 7.5 * edgeGain;
      } else if (dragState.clientX > rect.right - edgeZone) {
        delta = ((dragState.clientX - (rect.right - edgeZone)) / edgeZone) * 7.5 * edgeGain;
      }
      if (Math.abs(delta) > 0.2) {
        const nextScroll = Math.max(0, Math.min(maxTrackScroll, track.scrollLeft + delta));
        if (Math.abs(nextScroll - track.scrollLeft) > 0.1) {
          track.scrollLeft = nextScroll;
          updateLensForPointer(dragState.clientX);
        }
      }
    }
    autoPanRaf = requestAnimationFrame(runAutoPan);
  };

  const updateLensForPointer = (clientX) => {
    const rect = track.getBoundingClientRect();
    const nearestTab = findNearestTabByClientX(clientX);
    const nearestIdx = getTabIndex(nearestTab);
    const lensWidth = (tabWidths[nearestIdx] ?? nearestTab.offsetWidth) + 8;
    const maxLensX = Math.max(0, trackScrollWidth - lensWidth);
    const rawX = clientX - rect.left + track.scrollLeft - lensWidth / 2;
    const clampedX = Math.max(0, Math.min(maxLensX, rawX));

    const dt = Math.max(4, performance.now() - (dragState?.lastTime || performance.now()));
    const dx = clientX - (dragState?.lastX ?? clientX);
    const instVx = dx / dt;
    if (dragState) dragState.emaVx = 0.65 * (dragState.emaVx || 0) + 0.35 * instVx;
    const speed = Math.min(Math.abs(dragState?.emaVx || 0), 1.6);
    const stretch = 1 + speed * 0.11;
    const squash = 1 - speed * 0.045;

    setLensRect(clampedX, lensWidth, stretch, squash, true);
    setHoveredScrubTab(nearestTab);
  };

  const beginScrubMode = (clientX) => {
    if (!dragState || dragState.scrubbing) return;
    clearTimeout(lensClearTimer);
    clearTimeout(glideClearTimer);
    refreshDockMetrics();
    const rect = track.getBoundingClientRect();
    dragState.scrubbing = true;
    dragState.moved = true;
    dragState.clientX = clientX;
    dragState.lastX = clientX;
    dragState.lastTime = performance.now();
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
    const idx = getTabIndex(tab);
    refreshDockMetrics();
    dock.classList.add("is-gliding");
    clearTimeout(glideClearTimer);
    glideClearTimer = setTimeout(() => dock.classList.remove("is-gliding"), 340);
    positionLensToTab(idx, false);
    const targetScroll = Math.max(0, Math.min(maxTrackScroll, (tabLefts[idx] || 0) - (trackWidth - (tabWidths[idx] || 0)) / 2 + centerBias));
    if (maxTrackScroll > 1) {
      try { track.scrollTo({ left: targetScroll, behavior: prefersReducedMotion() ? "auto" : "smooth" }); }
      catch { track.scrollLeft = targetScroll; }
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
      const idx = getTabIndex(tab);
      positionLensToTab(idx, false);
      if (maxTrackScroll > 1) {
        const targetScroll = Math.max(0, Math.min(maxTrackScroll, (tabLefts[idx] || 0) - (trackWidth - (tabWidths[idx] || 0)) / 2));
        try { track.scrollTo({ left: targetScroll, behavior: "smooth" }); } catch { track.scrollLeft = targetScroll; }
      }
    });
  };

  const finishDockPointer = (activateHovered = true, clientX = null, deltaX = 0) => {
    if (!dragState) return;
    const wasScrubbing = dragState.scrubbing;
    const pressTab = dragState.pressTab;
    const finalVx = dragState.emaVx || 0;
    let targetTab = hoveredScrubTab;

    stopAutoPan();
    items.forEach((t) => t.classList.remove("is-pressing"));

    if (wasScrubbing && clientX !== null && Math.abs(finalVx) > 0.14) {
      const flingOffset = Math.max(-85, Math.min(85, finalVx * 42));
      targetTab = findNearestTabByClientX(clientX + flingOffset);
    }

    setHoveredScrubTab(null);
    dock.classList.remove("is-scrubbing");

    if (wasScrubbing) {
      suppressClickUntil = performance.now() + 450;
      if (activateHovered && targetTab) activateTabImmediate(targetTab, false);
      else syncDock(activeDockId);
    } else if (Math.abs(deltaX) < 10 && pressTab) {
      suppressClickUntil = performance.now() + 320;
      activateTabImmediate(pressTab, true);
    }

    lensClearTimer = setTimeout(() => {
      dock.classList.remove("is-lifted", "is-gliding");
    }, 180);
    dragState = null;
  };

  track.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    const pressed = e.target.closest(".mob-dock-item[data-dock-tab]");
    if (!pressed) return;
    refreshDockMetrics();
    clearTimeout(lensClearTimer);
    pressed.classList.add("is-pressing");
    dock.classList.add("is-lifted");
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      clientX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      emaVx: 0,
      scrubbing: false,
      moved: false,
      pressTab: pressed,
      hasLeftEdge: false
    };
    try { track.setPointerCapture?.(e.pointerId); } catch {}
  }, { passive: true });

  window.addEventListener("pointermove", (e) => {
    if (!dragState || (dragState.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.scrubbing) {
      if (Math.abs(dx) > 7 || (Math.abs(dy) > 10 && Math.abs(dx) > 3)) {
        beginScrubMode(e.clientX);
      } else {
        return;
      }
    }
    dragState.clientX = e.clientX;
    updateLensForPointer(e.clientX);
    dragState.lastX = e.clientX;
    dragState.lastTime = performance.now();
  }, { passive: true });

  track.addEventListener("touchmove", (e) => {
    if (dragState?.scrubbing && e.cancelable) e.preventDefault();
  }, { passive: false });

  window.addEventListener("pointerup", (e) => {
    if (!dragState || (dragState.pointerId !== undefined && e.pointerId !== dragState.pointerId)) return;
    finishDockPointer(true, e.clientX, e.clientX - dragState.startX);
  }, { passive: true });

  window.addEventListener("pointercancel", () => {
    if (!dragState) return;
    finishDockPointer(false);
  }, { passive: true });

  items.forEach((tab) => {
    tab.addEventListener("click", (e) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        return;
      }
      activateTabImmediate(tab, true);
    });
  });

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
    getTodayKey,
    getDayMeta,
    getComparableSessionsForMove,
    openBaselineEditor,
    openCheckInModal,
    openNavyCalcModal,
    openWorkoutDetailModal,
    triggerLocalPhotoUpload,
    safeDbPut,
    dbDelete,
    showToast,
    downloadTextFile
  };
}

/* ==================== TAB 1: HOME (Study Hero + Live Countdown + Mastery Rings + Challenge) ==================== */
function getPredeterminedDaySession(todayKey) {
  const completedToday = state.workouts.find((w) => w.date === todayKey && w.status === "completed");
  const todaySlot = getEffectiveSlot(todayKey);
  const nextLetter = getNextStrengthLetter(state.workouts);
  if (completedToday) {
    const tomorrowKey = addDaysToKey(todayKey, 1);
    const tomorrowSlot = getEffectiveSlot(tomorrowKey);
    const resolvedTomorrow = ["R", "L1", "L2", "A", "B", "C"].includes(tomorrowSlot) ? tomorrowSlot : nextLetter;
    return {
      todayDone: true,
      completedToday,
      tomorrowKey,
      tomorrowSlot,
      sessionCode: resolvedTomorrow,
      isRestTomorrow: tomorrowSlot === "REST",
      label: `Next up tomorrow (${formatShortDate(tomorrowKey)})`
    };
  }
  const resolvedToday = ["R", "L1", "L2", "A", "B", "C"].includes(todaySlot) ? todaySlot : (todaySlot === "REST" ? "REST" : nextLetter);
  return {
    todayDone: false,
    completedToday: null,
    tomorrowKey: addDaysToKey(todayKey, 1),
    sessionCode: resolvedToday === "REST" ? nextLetter : resolvedToday,
    isRestToday: todaySlot === "REST",
    label: todaySlot === "REST" ? "Rest Day Mode" : "Today's Scheduled Session"
  };
}

function renderHome() {
  const root = $("#view-home");
  const todayKey = getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const dayMeta = getDayMeta(todayKey);
  const slot = getEffectiveSlot(todayKey);
  const pred = getPredeterminedDaySession(todayKey);
  const challenge = computeChallengeState(state.attendance, todayKey, state.profile.challengeStartCredits || 15, state.profile.challengeTargetCredits || 21);
  const completedWorkouts = state.workouts.filter((w) => w.status === "completed");
  const strengthCnt = completedWorkouts.filter((w) => w.sessionCode !== "R").length;
  const easyCnt = completedWorkouts.filter((w) => w.sessionCode === "R").length;
  const nextLetter = getNextStrengthLetter(state.workouts);
  const quote = QUOTES[(state.settings.quoteIdx || 0) % QUOTES.length];
  const cd = getExamCountdownParts(Date.now());

  // Weekly & monthly progress
  const curMonth = todayKey >= CYCLE_START && todayKey <= CYCLE_END ? todayKey.slice(0, 7) : "2027-01";
  const monthDone = completedWorkouts.filter((w) => w.date.startsWith(curMonth)).length;
  const monthTarget = curMonth === "2027-01" ? 21 : (curMonth === "2027-02" ? 20 : 14);
  const weekDays = dayMeta ? state.calendar.days.filter((d) => d.weekId === dayMeta.weekId) : [];
  const wkSet = new Set(weekDays.map((d) => d.date));
  const wkDone = new Set(completedWorkouts.filter((w) => wkSet.has(w.date)).map((w) => w.date)).size;
  const wkTarget = dayMeta ? (dayMeta.phase === 3 ? (dayMeta.flexWeekTarget || 3) : Math.max(1, weekDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length)) : 3;
  const remainingTotal = Math.max(0, 101 - completedWorkouts.length);

  // Separate time elapsed vs actual workouts (19) & Study Mastery Rings
  const elapsedPct = Math.round(cycle.fraction * 100);
  const actualWorkPct = Math.min(100, Math.round((completedWorkouts.length / 101) * 100));
  const rings = [
    { r: 72, color: "#fb923c", pct: cycle.fraction, label: "Cycle Days", val: `${cycle.dayNumber}/181`, sub: cycle.phaseLabel },
    { r: 58, color: "#fbbf24", pct: completedWorkouts.length / 101, label: "Workouts", val: `${completedWorkouts.length}/101`, sub: `${strengthCnt} strength · ${easyCnt} easy` },
    { r: 44, color: "#f472b6", pct: Math.min(1, wkDone / wkTarget), label: "This Week", val: `${wkDone}/${wkTarget}`, sub: `${Math.max(0, wkTarget - wkDone)} remaining` },
    { r: 30, color: "#38bdf8", pct: challenge.creditedCount / challenge.targetCredits, label: "21-Day Pass", val: `${challenge.creditedCount}/21`, sub: challenge.completed ? "Challenge complete ✓" : `${challenge.remaining} left (7 Jan)` }
  ];
  const svgRings = rings.map((rg) => {
    const c = 2 * Math.PI * rg.r;
    return `<circle class="ring-track" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9"/>
            <circle class="ring-prog" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - Math.max(0.02, rg.pct))).toFixed(2)}"/>`;
  }).join("");

  // Primary action button (no decision friction)
  let actionLabel = "Start today's workout", actionClass = "btn-primary", actionKind = "start";
  const nextTmplTitle = state.training.templates[pred.sessionCode]?.shortTitle || pred.sessionCode;
  if (state.checkpoint) {
    actionLabel = "Resume unfinished workout"; actionKind = "resume";
  } else if (cycle.state === "after") {
    actionLabel = "Open 30 June review"; actionKind = "review";
  } else if (pred.todayDone) {
    actionLabel = pred.isRestTomorrow ? `✓ ${formatShortDate(todayKey)} Done · Rest Tomorrow` : `✓ ${formatShortDate(todayKey)} Done · Preview ${nextTmplTitle}`;
    actionClass = "btn-emerald"; actionKind = "preview_tomorrow";
  } else if (slot === "R") {
    actionLabel = "Start conditioning & technique (R · 45m)"; actionClass = "btn-sky";
  } else if (slot === "REST") {
    actionLabel = dayMeta?.weeklyCheckIn ? "Rest day · Log Sunday weight" : "Rest today · Open Progress";
    actionClass = "btn-sky"; actionKind = dayMeta?.weeklyCheckIn ? "checkin" : "progress";
  } else if (slot === "UNASSIGNED") {
    actionLabel = `Start scheduled lift (${nextLetter})`;
  } else {
    actionLabel = `▶ Start ${slot} · ${state.training.templates[slot]?.shortTitle || slot}`;
  }

  // Last 7 days consistency hearts
  const doneDateSet = new Set(completedWorkouts.map((w) => w.date));
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    return doneDateSet.has(getIstParts(d.getTime()).dateKey);
  });

  // Live Gym Entry/Exit clock status (49–54)
  const attVisit = state.activeAttendanceVisit;
  const attElapsedSec = attVisit ? Math.floor((Date.now() - attVisit.entryMs) / 1000) : 0;

  // Body privacy toggle (20)
  const latestW = state.measurements.filter((m) => m.weightKg != null).slice(-1)[0];
  const showBody = !state.settings.discretionMode && state.settings.showBodyOnHome;

  const heroSubText = pred.todayDone
    ? `✓ ${formatShortDate(todayKey)} (${pred.completedToday.sessionCode}) is logged. Next up on ${formatShortDate(pred.tomorrowKey)}: ${nextTmplTitle}.`
    : (slot === "REST"
      ? "Scheduled rest & recovery day — protect sleep and IPMAT focus."
      : `Today's preset: ${slot === "UNASSIGNED" ? nextLetter : slot} · 45 min max, steady reps & zero rushed progression.`);

  root.innerHTML = `
    <div class="today-hero">
      <div>
        <div class="today-hero-top">
          <div class="live-clock-row">
            <span class="dot-pulse" aria-hidden="true"></span>
            <span>LIVE NOW · <span id="today-live-clock" class="tabular">${formatLiveWatch()}</span></span>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="badge orange">${escapeHtml(cycle.phaseLabel)}</span>
            <button type="button" class="pill-btn" id="home-discretion-btn">${state.settings.discretionMode ? "Privacy ON" : "Privacy"}</button>
          </div>
        </div>
        <div class="hero-eyebrow">${formatShortDate(todayKey).toUpperCase()} 2027 · DAY ${cycle.dayNumber} / 181${state.settings.previewDateOverride ? " · PREVIEW" : ""}</div>
        <h1 class="hero-greet">Hey Shub, what's up? <span class="heart">♥</span></h1>
        <p class="hero-sub">${escapeHtml(heroSubText)}</p>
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

    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
        <h3 style="font-size:17px;">Mastery Rings</h3>
        <span class="tabular" style="font-size:23px;font-weight:850;color:#fde68a;">${actualWorkPct}%</span>
      </div>
      <div class="rings-body">
        <div class="rings-svg-wrap">
          <svg viewBox="0 0 168 168" aria-label="Study-style concentric Mastery Rings">${svgRings}</svg>
          <div class="rings-center"><div class="big tabular">${actualWorkPct}%</div><div class="cap">DONE</div></div>
        </div>
        <div class="ring-legend">
          ${rings.map((rg) => `<div class="legend-item"><span class="legend-dot" style="background:${rg.color}"></span><div style="flex:1;min-width:0;"><div class="legend-top"><span>${rg.label}</span><span class="tabular" style="color:${rg.color}">${rg.val}</span></div><div class="legend-sub">${escapeHtml(rg.sub)}</div></div></div>`).join("")}
        </div>
      </div>
    </div>

    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <div class="kicker orange" style="margin:0;">${escapeHtml(pred.label)}</div>
        ${pred.todayDone ? `<span class="badge emerald">✓ Today Completed</span>` : `<span class="badge orange">45 min cap</span>`}
      </div>
      <h2 style="margin-bottom:4px;">${escapeHtml(pred.isRestToday && !pred.todayDone ? "Rest & Recovery Day" : nextTmplTitle)}</h2>
      <p class="small" style="margin:0 0 10px;">${pred.todayDone ? `1 Jan is locked in! Tomorrow (${formatShortDate(pred.tomorrowKey)}) is ${escapeHtml(nextTmplTitle)}.` : `Predetermined automatically for ${formatShortDate(todayKey)} · zero guesswork.`}</p>
      <button type="button" class="btn ${actionClass} btn-block" id="home-primary-action">${escapeHtml(actionLabel)}</button>

      <div class="stats-row-4" style="margin-top:12px;">
        <div class="stat-box"><div class="stat-val tabular">${wkDone}/${wkTarget}</div><div class="stat-lbl">This week</div></div>
        <div class="stat-box"><div class="stat-val tabular">${monthDone}/${monthTarget}</div><div class="stat-lbl">This month</div></div>
        <div class="stat-box"><div class="stat-val tabular">${completedWorkouts.length}</div><div class="stat-lbl">Done total</div></div>
        <div class="stat-box"><div class="stat-val tabular">~${remainingTotal}</div><div class="stat-lbl">Remaining</div></div>
      </div>

      <div class="small" style="display:flex;justify-content:space-between;margin-top:4px;">
        <span>Calendar elapsed (${elapsedPct}%)</span><span>Workouts done (${actualWorkPct}%)</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="pbar-track"><div class="pbar-fill sky" style="width:${elapsedPct}%"></div></div>
        <div class="pbar-track"><div class="pbar-fill emerald" style="width:${actualWorkPct}%"></div></div>
      </div>
    </div>

    ${!challenge.completed ? `
      <div class="card panel-solid" style="border-color:rgba(56,189,248,0.42);">
        <div class="kicker sky">21-Day Attendance Challenge · Target 7 Jan 2027</div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong class="tabular">${escapeHtml(challenge.bannerText)}</strong>
          <span class="badge sky tabular">${challenge.creditedCount}/21 credits</span>
        </div>
        <div class="pbar-track"><div class="pbar-fill sky" style="width:${Math.round((challenge.creditedCount / challenge.targetCredits) * 100)}%"></div></div>
        <div class="btn-row" style="margin-top:8px;">
          <button type="button" class="btn btn-sm ${attVisit ? "btn-danger" : "btn-sky"}" id="home-att-clock">${attVisit ? `Gym Exit (${formatMmSs(attElapsedSec)})` : "⏱ Mark Gym Entry (45m)"}</button>
          <button type="button" class="btn btn-sm" id="home-log-att-btn">Confirm / Adjust</button>
        </div>
        <div class="small" style="margin-top:6px;">Sundays excluded. Separate 45-min attendance clock from active workout timer.</div>
      </div>
    ` : `
      <div class="card glass" style="border-color:rgba(52,211,153,0.40);">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="small"><strong style="color:var(--meadow-emerald);">✓ 21-Day Challenge Complete</strong> (${challenge.totalVisitsConfirmed} confirmed visits)</span>
          <button type="button" class="pill-btn" id="home-log-att-btn">Log visit</button>
        </div>
      </div>
    `}

    <div class="quote-bar glass">
      <span class="qm">“</span>
      <div><blockquote>${escapeHtml(quote.text)}</blockquote><cite>— ${escapeHtml(quote.author)}</cite></div>
      <button type="button" class="icon-circle" id="btn-next-q" aria-label="Next quote">↻</button>
    </div>

    <div class="heart-consistency glass">
      <span style="font-size:18px;color:#f472b6;">♥</span>
      <div><strong>Consistency Hearts</strong><div class="small">${last7.filter(Boolean).length}/7 days this week</div></div>
      <div class="heart-dots">${last7.map((lit) => `<span class="heart-dot ${lit ? "lit" : ""}">${lit ? "♥" : "·"}</span>`).join("")}</div>
    </div>

    ${showBody ? `
      <div class="card glass">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="small">Weight tracker: <strong>${latestW ? `${latestW.weightKg} kg (${formatShortDate(latestW.date)})` : `${state.profile.baseline.weightKg} kg baseline`}</strong></span>
          <button type="button" class="pill-btn" id="home-go-body">Track →</button>
        </div>
      </div>
    ` : ""}
  `;

  $("#home-discretion-btn").onclick = () => {
    state.settings.discretionMode = !state.settings.discretionMode;
    safeDbPut("settings", state.settings); renderHome();
  };
  $("#btn-next-q").onclick = () => { state.settings.quoteIdx = ((state.settings.quoteIdx || 0) + 1) % QUOTES.length; safeDbPut("settings", state.settings); renderHome(); };
  $("#home-go-body")?.addEventListener("click", () => { state.progressSubTab = "body"; switchTab("progress"); });
  $("#home-log-att-btn")?.addEventListener("click", () => openAttendanceModal(todayKey));
  $("#home-att-clock")?.addEventListener("click", async () => {
    if (!state.activeAttendanceVisit) {
      state.activeAttendanceVisit = { id: "active_attendance", active: true, date: todayKey, entryMs: Date.now() };
      await safeDbPut("checkpoint", state.activeAttendanceVisit);
      showToast("Gym entry clocked."); renderHome();
    } else {
      const exitMs = Date.now(), dur = Math.floor((exitMs - state.activeAttendanceVisit.entryMs) / 1000);
      const okTime = dur >= 2700;
      const att = { date: todayKey, entryMs: state.activeAttendanceVisit.entryMs, exitMs, elapsedSec: dur, gymConfirmed: okTime, note: okTime ? `Entry ${getDisplayShortTime(state.activeAttendanceVisit.entryMs)} – Exit ${getDisplayShortTime(exitMs)}` : `Short visit (${formatMmSs(dur)})` };
      await safeDbPut("attendance", att);
      state.attendance = state.attendance.filter((a) => a.date !== todayKey); state.attendance.push(att);
      await dbDelete("checkpoint", "active_attendance"); state.activeAttendanceVisit = null;
      showToast(okTime ? "45m+ visit clocked!" : "Exit clocked (under 45m — confirm manually if staff credited).");
      renderHome();
    }
  });
  $("#home-primary-action").onclick = () => {
    if (actionKind === "resume") { state.checkpoint.minimized = false; safeDbPut("checkpoint", state.checkpoint); switchTab("train"); }
    else if (actionKind === "review") { state.progressSubTab = "review"; switchTab("progress"); }
    else if (actionKind === "checkin") { state.progressSubTab = "body"; switchTab("progress"); }
    else if (actionKind === "progress") { switchTab("progress"); }
    else if (actionKind === "preview_tomorrow") { state.trainDraft.sessionCode = pred.sessionCode; switchTab("train"); }
    else { state.trainDraft.sessionCode = ["R", "L1", "L2", "A", "B", "C"].includes(slot) ? slot : nextLetter; switchTab("train"); }
  };
}

/* ==================== TAB 2: PLAN (Features 21–44) ==================== */
function renderPlan() {
  const root = $("#view-plan");
  const todayKey = getTodayKey();
  const months = [
    { key: "2027-01", label: "January 2027" }, { key: "2027-02", label: "February 2027" },
    { key: "2027-03", label: "March 2027" }, { key: "2027-04", label: "April 2027" },
    { key: "2027-05", label: "May 2027" }, { key: "2027-06", label: "June 2027" }
  ];
  const openMonths = new Set(state.settings.expandedMonths || []);
  const openWeeks = new Set(state.settings.expandedWeeks || []);
  const doneByDate = new Map();
  for (const w of state.workouts) if (!doneByDate.has(w.date) || w.status === "completed") doneByDate.set(w.date, w);
  const attByDate = new Map(state.attendance.map((a) => [a.date, a]));

  const monthHtml = months.map((m) => {
    const mDays = state.calendar.days.filter((d) => d.month === m.key);
    const weekIds = Array.from(new Set(mDays.map((d) => d.weekId)));
    const wkHtml = weekIds.map((wkId) => {
      const fullWeek = state.calendar.days.filter((d) => d.weekId === wkId);
      const isP3 = fullWeek[0]?.phase === 3;
      const doneCnt = fullWeek.filter((d) => doneByDate.get(d.date)?.status === "completed").length;
      const wkTarget = isP3 ? (fullWeek[0].flexWeekTarget || 3) : fullWeek.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length;
      const remCnt = Math.max(0, wkTarget - doneCnt);
      const wkLabel = `${formatShortDate(fullWeek[0].weekStart)} – ${formatShortDate(fullWeek[0].weekEnd)}`;

      const daysHtml = fullWeek.map((d) => {
        const slot = getEffectiveSlot(d.date), w = doneByDate.get(d.date), ov = state.planOverrides[d.date], att = attByDate.get(d.date);
        let badge = `<span class="badge orange">Planned</span>`;
        if (w?.status === "completed") badge = `<span class="badge emerald">✓ Done</span>`;
        else if (w?.status === "partial" || w?.status === "stopped") badge = `<span class="badge gold">◐ Partial</span>`;
        else if (ov?.status === "missed") badge = `<span class="badge coral">✕ Missed</span>`;
        else if (ov?.status === "skipped") badge = `<span class="badge gold">⏭ Skipped</span>`;
        else if (ov?.status === "exam_week") badge = `<span class="badge gold">⇄ Exam wk</span>`;
        else if (ov && ov.slot !== d.plannedSlot) badge = `<span class="badge orange">⇄ Moved</span>`;
        else if (slot === "REST") badge = `<span class="badge">💤 Rest</span>`;
        else if (slot === "R") badge = `<span class="badge sky">R · Easy</span>`;
        else if (slot === "UNASSIGNED") badge = `<span class="badge">Open</span>`;

        return `
          <div class="day-row ${d.date === todayKey ? "is-today" : ""}">
            <div class="day-meta">
              <div class="day-title">${d.weekday} ${formatShortDate(d.date)} · ${escapeHtml(slot === "UNASSIGNED" ? "Unassigned" : slot)} ${d.m15TrialOpportunity ? '<span class="badge gold">M15</span>' : ""}</div>
              <div class="day-sub">
                ${d.expectedChallengeDay ? `Challenge ${d.expectedChallengeDay}/21 · ` : ""}
                ${d.orientationPair?.length ? `Tour: ${d.orientationPair.join(" & ")} · ` : ""}
                ${d.monthlyCheckIn ? "Monthly check-in · " : (d.weeklyCheckIn ? "Sunday weight · " : "")}
                ${att?.gymConfirmed ? "Gym ✓ · " : ""}${ov?.reason ? escapeHtml(ov.reason) : ""}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              ${badge}
              <button type="button" class="pill-btn" data-edit-day="${d.date}">Edit</button>
            </div>
          </div>`;
      }).join("");

      return `
        <div class="week-card ${openWeeks.has(wkId) ? "is-open" : ""}" data-week="${wkId}">
          <button type="button" class="week-header" data-toggle-week="${wkId}">
            <span>${wkLabel}${isP3 ? ` · Wk ${fullWeek[0].flexWeekNumber}` : ""}</span>
            <span class="tabular small">${doneCnt}/${wkTarget} (${remCnt} left) ${openWeeks.has(wkId) ? "▾" : "▸"}</span>
          </button>
          <div class="week-days">${fullWeek[0].phase2Note ? `<div class="small" style="color:var(--sky-cyan);padding:2px 2px 6px;">${escapeHtml(fullWeek[0].phase2Note)}</div>` : ""}${daysHtml}</div>
        </div>`;
    }).join("");

    return `
      <div class="month-accordion panel-solid ${openMonths.has(m.key) ? "is-open" : ""}" data-month="${m.key}">
        <button type="button" class="month-header" data-toggle-month="${m.key}">
          <span>${m.label}</span>
          <span class="small">${mDays.length} days ${openMonths.has(m.key) ? "▾" : "▸"}</span>
        </button>
        <div class="month-body">${wkHtml}</div>
      </div>`;
  }).join("");

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">1 Jan – 30 Jun 2027 · 181 Days</div>
      <h2>Calendar &amp; Phases</h2>
      <p class="muted">Phase 1 (1–10 Jan) · Phase 2 (11 Jan–28 Feb) · Phase 3 (1 Mar–30 Jun flexible 3/4 alt). Editing future days keeps past workout history intact.</p>
      <div class="chip-scroll" style="margin-top:10px;">
        ${months.map((m) => `<button type="button" class="chip ${openMonths.has(m.key) ? "is-active" : ""}" data-jump-month="${m.key}">${m.label.slice(0, 3)}</button>`).join("")}
      </div>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-sm btn-primary" id="plan-jump-today">Today</button>
        <button type="button" class="btn btn-sm btn-sky" id="plan-jump-week">This week</button>
        <button type="button" class="btn btn-sm" id="plan-expand-all">Expand all</button>
        <button type="button" class="btn btn-sm" id="plan-collapse-all">Collapse</button>
      </div>
      ${state.lastUndo ? `<button type="button" class="btn btn-sm btn-gold btn-block" style="margin-top:8px;" id="plan-undo-btn">↺ Undo last schedule change</button>` : ""}
    </div>
    ${monthHtml}
  `;

  $$("[data-toggle-month]").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.toggleMonth, s = new Set(state.settings.expandedMonths || []);
      if (s.has(k)) s.delete(k); else s.add(k);
      state.settings.expandedMonths = Array.from(s); safeDbPut("settings", state.settings); renderPlan();
    };
  });
  $$("[data-toggle-week]").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.toggleWeek, s = new Set(state.settings.expandedWeeks || []);
      if (s.has(k)) s.delete(k); else s.add(k);
      state.settings.expandedWeeks = Array.from(s); safeDbPut("settings", state.settings); renderPlan();
    };
  });
  $$("[data-jump-month]").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.jumpMonth;
      state.settings.expandedMonths = Array.from(new Set([...(state.settings.expandedMonths || []), k]));
      safeDbPut("settings", state.settings); renderPlan();
      document.querySelector(`[data-month="${k}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
  });
  const jumpTarget = (weekOnly) => {
    const dm = getDayMeta(todayKey) || state.calendar.days[0];
    state.settings.expandedMonths = Array.from(new Set([...(state.settings.expandedMonths || []), dm.month]));
    state.settings.expandedWeeks = Array.from(new Set([...(state.settings.expandedWeeks || []), dm.weekId]));
    safeDbPut("settings", state.settings); renderPlan();
    setTimeout(() => (weekOnly ? document.querySelector(`[data-week="${dm.weekId}"]`) : document.querySelector(".day-row.is-today"))?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  $("#plan-jump-today").onclick = () => jumpTarget(false);
  $("#plan-jump-week").onclick = () => jumpTarget(true);
  $("#plan-expand-all").onclick = () => {
    state.settings.expandedMonths = months.map((m) => m.key);
    state.settings.expandedWeeks = Array.from(new Set(state.calendar.days.map((d) => d.weekId)));
    safeDbPut("settings", state.settings); renderPlan();
  };
  $("#plan-collapse-all").onclick = () => { state.settings.expandedMonths = []; state.settings.expandedWeeks = []; safeDbPut("settings", state.settings); renderPlan(); };
  $("#plan-undo-btn")?.addEventListener("click", async () => {
    const u = state.lastUndo; if (!u) return;
    if (u.prev) { state.planOverrides[u.date] = u.prev; await safeDbPut("planOverrides", u.prev); }
    else { delete state.planOverrides[u.date]; await dbDelete("planOverrides", u.date); }
    state.lastUndo = null; showToast("Schedule change undone."); renderPlan();
  });
  $$("[data-edit-day]").forEach((b) => { b.onclick = () => openDayPlanModal(b.dataset.editDay); });
}

function openDayPlanModal(dateKey) {
  const dm = getDayMeta(dateKey), curSlot = getEffectiveSlot(dateKey), ov = state.planOverrides[dateKey] || {};
  const warnings = checkSchedulingConflicts(dateKey, curSlot, state.workouts, state.planOverrides);

  openModal(`
    <div class="modal-head"><h3>${formatLongDate(dateKey)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    ${warnings.length ? `<div class="card-tight" style="background:rgba(251,191,36,0.14);border:1px solid rgba(251,191,36,0.45);margin-bottom:10px;">${warnings.map((w) => `<div class="small" style="color:#fde68a;">⚠ ${escapeHtml(w)}</div>`).join("")}</div>` : ""}
    <label class="field-label" for="plan-slot-sel">Session slot</label>
    <select id="plan-slot-sel" class="input">${["UNASSIGNED","REST","R","L1","L2","A","B","C"].map((c) => `<option value="${c}" ${curSlot===c?"selected":""}>${c}</option>`).join("")}</select>
    <div id="plan-conflict-live" class="small" style="color:var(--marigold);margin-top:6px;"></div>
    <label class="field-label" for="plan-status-sel" style="margin-top:8px;">Marker</label>
    <select id="plan-status-sel" class="input">
      <option value="planned" ${!ov.status||ov.status==="planned"?"selected":""}>Normal planned</option>
      <option value="exam_week" ${ov.status==="exam_week"?"selected":""}>Exam week (short/flexible)</option>
      <option value="skipped" ${ov.status==="skipped"?"selected":""}>Skipped</option>
      <option value="missed" ${ov.status==="missed"?"selected":""}>Missed</option>
    </select>
    <label class="field-label" for="plan-swap-date" style="margin-top:8px;">Or swap slots with another date (optional)</label>
    <input id="plan-swap-date" class="input" type="date" min="2027-01-01" max="2027-06-30" />
    <label class="field-label" for="plan-reason-inp" style="margin-top:8px;">Reason / note</label>
    <input id="plan-reason-inp" class="input" value="${escapeHtml(ov.reason || "")}" placeholder="e.g. Exam week, swapped with Thu" />
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="plan-save-btn">Save day</button>
      <button type="button" class="btn btn-sky" id="plan-start-btn">Train now</button>
    </div>
    ${dm?.plannedSlot !== curSlot ? `<button type="button" class="btn btn-sm btn-block" style="margin-top:8px;" id="plan-reset-btn">Reset to ${dm?.plannedSlot}</button>` : ""}
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    const sel = sh.querySelector("#plan-slot-sel"), live = sh.querySelector("#plan-conflict-live");
    sel.onchange = () => { live.textContent = checkSchedulingConflicts(dateKey, sel.value, state.workouts, state.planOverrides).join(" "); };
    sh.querySelector("#plan-save-btn").onclick = async () => {
      const swapWith = sh.querySelector("#plan-swap-date").value;
      const prev = state.planOverrides[dateKey] ? structuredClone(state.planOverrides[dateKey]) : null;
      if (swapWith && swapWith !== dateKey) {
        const otherSlot = getEffectiveSlot(swapWith);
        const recB = { date: swapWith, slot: sel.value, status: "planned", reason: `Swapped with ${dateKey}`, updatedAt: new Date().toISOString() };
        const recA = { date: dateKey, slot: otherSlot, status: sh.querySelector("#plan-status-sel").value, reason: `Swapped with ${swapWith}`, updatedAt: new Date().toISOString() };
        state.planOverrides[swapWith] = recB; state.planOverrides[dateKey] = recA;
        await safeDbPut("planOverrides", recB); await safeDbPut("planOverrides", recA);
      } else {
        const rec = { date: dateKey, slot: sel.value, status: sh.querySelector("#plan-status-sel").value, reason: sh.querySelector("#plan-reason-inp").value.trim(), updatedAt: new Date().toISOString() };
        state.planOverrides[dateKey] = rec; await safeDbPut("planOverrides", rec);
      }
      state.lastUndo = { type: "plan", date: dateKey, prev };
      closeModal(); showToast("Schedule updated."); renderPlan();
    };
    sh.querySelector("#plan-start-btn").onclick = () => {
      state.trainDraft.sessionCode = ["R","L1","L2","A","B","C"].includes(sel.value) ? sel.value : getNextStrengthLetter(state.workouts);
      closeModal(); switchTab("train");
    };
    sh.querySelector("#plan-reset-btn")?.addEventListener("click", async () => {
      state.lastUndo = { type: "plan", date: dateKey, prev: state.planOverrides[dateKey] ? structuredClone(state.planOverrides[dateKey]) : null };
      delete state.planOverrides[dateKey]; await dbDelete("planOverrides", dateKey);
      closeModal(); showToast("Reset to default."); renderPlan();
    });
  });
}

/* ==================== TAB 3: TRAIN (Predetermined Zero-Friction Mobile Flow) ==================== */
function renderTrain() {
  const root = $("#view-train");
  if (state.checkpoint) {
    state.checkpoint.minimized = false;
    document.body.classList.add("workout-focus-mode");
    renderActivePlayer(root);
    return;
  }
  document.body.classList.remove("workout-focus-mode");
  const todayKey = getTodayKey();
  const pred = getPredeterminedDaySession(todayKey);
  if (!state.trainDraft.sessionCode) state.trainDraft.sessionCode = pred.sessionCode;

  const d = state.trainDraft, dayMeta = getDayMeta(todayKey);
  const challenge = computeChallengeState(state.attendance, todayKey);
  const attConflict = hasAttendanceDurationConflict(d.durationMode, challenge.completed, state.settings.ongoingMin45Rule);
  const evalRes = evaluateSafetyCheck(d.safety);
  const previewPlan = buildSessionPlan(d.sessionCode, d.durationMode, state.training, {
    lowEnergy: d.safety.energy === "low",
    m15TrialActive: d.m15TrialActive && d.sessionCode === "B",
    tourPair: dayMeta?.orientationPair || []
  });
  const estEnd = getDisplayShortTime(Date.now() + previewPlan.totalSec * 1000);
  const tmpl = state.training.templates[d.sessionCode];

  root.innerHTML = `
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
        <div class="kicker orange" style="margin:0;">${pred.todayDone ? "Next Scheduled Session" : "Today's Predetermined Plan"}</div>
        <span class="badge orange tabular">Finishes ~${estEnd} IST</span>
      </div>
      <h2>${escapeHtml(`${d.sessionCode} · ${tmpl?.title || d.sessionCode}`)}</h2>
      <p class="muted">${Math.round(previewPlan.totalSec / 60)} min total · ${previewPlan.isRecovery ? "Real gym-floor conditioning & technique (10m treadmill max)" : `${previewPlan.blocks.filter((b) => b.kind === "exercise").length} stations · ${previewPlan.plannedSets} set(s)`}</p>

      <details style="margin:10px 0 8px;">
        <summary class="small" style="cursor:pointer;color:var(--sandstone);font-weight:750;">Switch workout (A / B / C / R / L1 / L2) or Express time ▾</summary>
        <div style="padding-top:8px;">
          <div class="chip-scroll">
            ${["A","B","C","R","L1","L2"].map((c) => `<button type="button" class="chip ${c==="R"?"sky":""} ${d.sessionCode===c?"is-active":""}" data-pick-sess="${c}">${c==="R"?"R · Cond":c}</button>`).join("")}
          </div>
          <div class="chip-row">
            <button type="button" class="chip ${d.durationMode==="regular"?"is-active":""}" data-pick-dur="regular">45 min Standard</button>
            <button type="button" class="chip ${d.durationMode==="short"?"is-active":""}" data-pick-dur="short">20 min Exam</button>
            <button type="button" class="chip ${d.durationMode==="express"?"is-active":""}" data-pick-dur="express">15 min Express</button>
          </div>
        </div>
      </details>

      ${attConflict ? `<div class="small" style="color:var(--marigold);margin-bottom:6px;">⚠ Under 45 min may not count toward 21-day attendance — confirm with staff.</div>` : ""}

      ${(dayMeta?.m15TrialOpportunity || (todayKey.startsWith("2027-02") && d.sessionCode === "B")) && d.sessionCode === "B" ? `
        <div class="toggle-row" style="margin-top:4px;">
          <span class="small"><strong>Optional M15 trial</strong> (replaces wall push-up if trainer approves)</span>
          <label class="switch"><input type="checkbox" id="toggle-m15-trial" ${d.m15TrialActive ? "checked" : ""}><span class="switch-slider"></span></label>
        </div>` : ""}

      <label class="field-label" style="margin-top:8px;">1-Tap Check-In</label>
      <div class="chip-row">
        <button type="button" class="chip ${d.safety.painToday==="no"&&d.safety.shoulderNormal==="yes"&&d.safety.energy==="good"?"is-active":""}" id="qs-ready">✓ Ready</button>
        <button type="button" class="chip sky ${d.safety.energy==="low"?"is-active":""}" id="qs-low">😴 Tired / Exam</button>
        <button type="button" class="chip coral ${d.safety.painToday==="yes_shoulder"?"is-active":""}" id="qs-pain">⚠ Pain</button>
      </div>

      <details style="margin:6px 0 10px;">
        <summary class="small" style="cursor:pointer;color:var(--text-muted);">More recovery / safety flags ▾</summary>
        <div style="padding-top:8px;">
          <div class="chip-row">
            <button type="button" class="chip ${d.safety.sleepHours==="over_7"?"is-active":""}" data-sf="sleepHours" data-val="over_7">7+ h sleep</button>
            <button type="button" class="chip ${d.safety.sleepHours==="6_to_8"?"is-active":""}" data-sf="sleepHours" data-val="6_to_8">6–7 h</button>
            <button type="button" class="chip coral ${d.safety.sleepHours==="under_6"?"is-active":""}" data-sf="sleepHours" data-val="under_6">&lt;6 h</button>
            <button type="button" class="chip coral ${d.safety.hardMma==="yes"?"is-active":""}" id="toggle-mma-btn">Hard MMA</button>
            <button type="button" class="chip coral ${d.safety.lateFollowedByEarly==="yes"?"is-active":""}" id="toggle-late-btn">Late → early</button>
          </div>
          <label class="field-label" style="color:var(--danger-coral);margin-top:6px;">Urgent red-flag symptoms (stops immediately)</label>
          <div class="chip-row">
            ${[["severe_shoulder","Severe shoulder pain"],["swelling","Swelling"],["no_motion","Can't move arm"],["numbness","Numbness"],["chest","Chest / fainting"]].map(([k,l]) => {
              const on = d.safety.redFlags.includes(k);
              return `<button type="button" class="chip ${on?"coral is-active":""}" data-redflag="${k}">${l}</button>`;
            }).join("")}
          </div>
        </div>
      </details>

      ${evalRes.status === "urgent" ? `
        <div class="urgent-banner" role="alert"><h3>${escapeHtml(evalRes.title)}</h3><p class="small" style="color:#ffd4d8;margin-top:4px;">${escapeHtml(evalRes.message)}</p></div>
      ` : (evalRes.status !== "clear" ? `
        <div class="card-tight" style="background:rgba(251,191,36,0.14);border:1px solid rgba(251,191,36,0.45);margin-bottom:10px;">
          <strong style="font-size:13.5px;">${escapeHtml(evalRes.title)}</strong>
          <div class="small">${escapeHtml(evalRes.message)}</div>
        </div>` : "")}

      <div class="btn-row" style="margin-top:10px;">
        ${evalRes.status === "urgent" ? `<button type="button" class="btn btn-danger btn-block" disabled>Seek urgent care · Disabled</button>`
        : (evalRes.status === "shoulder_caution" || evalRes.status === "rest" ? `
          <button type="button" class="btn btn-sky" id="btn-start-easy-walk">Easy walk only (R)</button>
          <button type="button" class="btn" id="btn-rest-today">Rest today</button>
        ` : `<button type="button" class="btn btn-primary btn-block" id="btn-start-session">▶ Start ${escapeHtml(d.sessionCode)} (${Math.round(previewPlan.totalSec/60)} min)</button>`)}
      </div>
    </div>

    <div class="card glass">
      <div class="kicker">Today's Blocks (${previewPlan.blocks.length})</div>
      ${previewPlan.blocks.map((b, i) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,240,224,0.08);font-size:13px;"><span>${i+1}. ${escapeHtml(b.title)}</span><span class="tabular small">${formatMmSs(b.durationSec)}</span></div>`).join("")}
      ${previewPlan.omittedByDesign.length ? `<div class="small" style="color:var(--marigold);margin-top:6px;">Omitted by design: ${previewPlan.omittedByDesign.map((o) => escapeHtml(o.name)).join(", ")}</div>` : ""}
    </div>
  `;

  $$("[data-pick-sess]").forEach((b) => { b.onclick = () => { d.sessionCode = b.dataset.pickSess; renderTrain(); }; });
  $$("[data-pick-dur]").forEach((b) => { b.onclick = () => { d.durationMode = b.dataset.pickDur; renderTrain(); }; });
  $("#toggle-m15-trial")?.addEventListener("change", (e) => { d.m15TrialActive = e.target.checked; renderTrain(); });
  $("#qs-ready").onclick = () => { d.safety = { ...d.safety, painToday: "no", shoulderNormal: "yes", energy: "good", redFlags: [] }; renderTrain(); };
  $("#qs-low").onclick = () => { d.safety = { ...d.safety, painToday: "no", shoulderNormal: "yes", energy: "low", redFlags: [] }; d.durationMode = "short"; renderTrain(); };
  $("#qs-pain").onclick = () => { d.safety = { ...d.safety, painToday: "yes_shoulder", shoulderNormal: "no" }; renderTrain(); };
  $$("[data-sf]").forEach((b) => { b.onclick = () => { d.safety[b.dataset.sf] = b.dataset.val; renderTrain(); }; });
  $("#toggle-mma-btn")?.addEventListener("click", () => { d.safety.hardMma = d.safety.hardMma === "yes" ? "no" : "yes"; renderTrain(); });
  $("#toggle-late-btn")?.addEventListener("click", () => { d.safety.lateFollowedByEarly = d.safety.lateFollowedByEarly === "yes" ? "no" : "yes"; renderTrain(); });
  $$("[data-redflag]").forEach((b) => {
    b.onclick = () => {
      const k = b.dataset.redflag, i = d.safety.redFlags.indexOf(k);
      if (i >= 0) d.safety.redFlags.splice(i, 1); else d.safety.redFlags.push(k);
      renderTrain();
    };
  });
  $("#btn-rest-today")?.addEventListener("click", () => { showToast("Rest selected."); switchTab("home"); });
  $("#btn-start-easy-walk")?.addEventListener("click", () => startWorkoutSession("R", "short", { painNote: "Shoulder caution — easy walk only" }));
  $("#btn-start-session")?.addEventListener("click", () => startWorkoutSession(d.sessionCode, d.durationMode, { lowEnergy: d.safety.energy === "low" }));
}

async function startWorkoutSession(sessionCode, durationMode, opts = {}) {
  if (state.actionBusy) return;
  state.actionBusy = true;
  try {
    const todayKey = getTodayKey(), dayMeta = getDayMeta(todayKey);
    const plan = buildSessionPlan(sessionCode, durationMode, state.training, {
      lowEnergy: opts.lowEnergy,
      m15TrialActive: state.trainDraft.m15TrialActive && sessionCode === "B",
      tourPair: dayMeta?.orientationPair || []
    });
    const nowMs = Date.now();
    state.checkpoint = {
      id: "active_session", active: true, minimized: false,
      workoutId: uid("wrk"), date: todayKey, sessionCode,
      durationMode: plan.durationMode, isRecovery: plan.isRecovery,
      timeOfDay: getAutoTimeOfDay(nowMs), lowEnergy: Boolean(opts.lowEnergy),
      painNote: opts.painNote || "", painReported: false, plan,
      blockIdx: 0, setNum: 1, phase: "work",
      loggedSets: [], skippedBlocks: [], undoStack: [],
      startedAtMs: nowMs, visitDeadlineMs: nowMs + plan.totalSec * 1000,
      isPaused: false, pausedAtMs: null, accumulatedPausedMs: 0, restDeadlineMs: null,
      treadmillAccumulatedSec: 0, treadmillSegmentStartedMs: null,
      loadMode: "standard", effortDraft: "solid"
    };
    await safeDbPut("checkpoint", state.checkpoint);
    if (state.settings.wakeLockEnabled) try { if ("wakeLock" in navigator) state.wakeLockSentinel = await navigator.wakeLock.request("screen"); } catch {}
    document.body.classList.add("workout-focus-mode");
    renderActivePlayer($("#view-train"));
  } finally { state.actionBusy = false; }
}

function playOptionalRestAlert() {
  if (state.settings.silentMode) return;
  if (state.settings.restVibrate && navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch {}
  if (state.settings.restBeep) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.frequency.value = 640; g.gain.value = 0.08;
      osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.16);
    } catch {}
  }
}

function renderActivePlayer(root) {
  const cp = state.checkpoint;
  if (!cp) { renderTrain(); return; }
  const block = cp.plan.blocks[cp.blockIdx] || cp.plan.blocks[cp.plan.blocks.length - 1];
  const live = computeLiveTimer(cp, Date.now());
  const isExercise = block.kind === "exercise";
  const move = isExercise ? state.training.movements[block.moveId] : null;
  const machineId = move?.machineId || null;
  const lastSet = move ? getLastSetForMove(move.id) : null;
  const eqMeta = machineId ? getMachineMeta(machineId) : null;
  const muscles = move ? getMoveMuscleGroup(move.id) : null;
  const remSets = isExercise ? Math.max(0, block.plannedSets - cp.setNum) : 0;

  // Blurred full-bleed ambient fill + crisp foreground image so ZERO black bars appear on POCO F6
  const fullImg = machineId ? getMachinePhotoSrc(machineId, true) : "";
  const visualHtml = isExercise && fullImg
    ? `<img class="move-visual-blur" src="${fullImg}" alt="" aria-hidden="true"/><img class="move-visual-fg" src="${fullImg}" alt="${escapeHtml(move.name)}" id="player-zoom-img"/>`
    : getMovementDiagramSvg(move?.diagram || "walk");

  const defaultW = cp.loadMode === "bw" ? "" : (lastSet?.weight ?? "");
  const defaultR = lastSet?.reps ?? move?.repMin ?? 8;
  const prog = move && eqMeta ? suggestNextLoad(getComparableSessionsForMove(move.id), move.repMax, eqMeta.loadBasis) : null;

  root.innerHTML = `
    <div class="timer-bar" aria-label="Session timer">
      <div>
        <div class="small">${escapeHtml(cp.sessionCode)} · ${cp.blockIdx + 1}/${cp.plan.blocks.length}${cp.isPaused ? ' · <span style="color:var(--marigold);">PAUSED</span>' : ""}</div>
        <div class="timer-big tabular" id="live-visit-rem" style="color:${live.visitExpired ? "var(--danger-coral)" : "#fde68a"};">${live.visitExpired ? "00:00" : formatMmSs(live.visitRemainingSec)}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
        <div class="small tabular">Elap <span id="live-visit-elap">${formatMmSs(live.visitElapsedSec)}</span> · TM <span id="live-tm-used">${formatMmSs(live.treadmillUsedSec)}</span>/15:00</div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm" id="pl-pause-btn">${cp.isPaused ? "▶ Resume" : "❚❚ Pause"}</button>
          <button type="button" class="btn btn-sm btn-danger" id="pl-stop-btn">Stop</button>
        </div>
      </div>
    </div>

    ${live.visitExpired ? `
      <div class="card-tight" style="background:rgba(251,113,133,0.18);border:1px solid var(--danger-coral);margin-bottom:10px;">
        <strong>Time window reached.</strong> <span class="small">Finish safely and save completed sets.</span>
        <button type="button" class="btn btn-primary btn-sm" style="margin-top:6px;" id="pl-finish-expired">Finish &amp; save</button>
      </div>` : ""}

    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
        <div>
          <div class="kicker ${isExercise ? "orange" : "sky"}">${isExercise ? `Set ${cp.setNum} / ${block.plannedSets} · ${remSets} left after this` : escapeHtml(block.kind)}</div>
          <h2>${escapeHtml(block.title)}</h2>
          ${move ? `<div class="small">${escapeHtml(muscles.primary)}${muscles.secondary ? ` + ${escapeHtml(muscles.secondary)}` : ""} · Target ${escapeHtml(move.repsText)} · ${escapeHtml(move.station)}</div>` : ""}
        </div>
        ${block.swapped ? `<span class="badge gold">Swapped</span>` : ""}
      </div>

      <div class="move-visual">${visualHtml}</div>

      ${cp.phase === "rest" ? `
        <div class="rest-panel">
          <div class="kicker sky">Rest countdown</div>
          <div class="rest-big tabular" id="live-rest-rem">${formatMmSs(live.restRemainingSec)}</div>
          <div class="small" style="margin:6px 0 12px;">Next: ${escapeHtml(getNextBlockLabel(cp))}</div>
          <div class="btn-row">
            <button type="button" class="btn btn-sky btn-sm" id="pl-rest-plus">+30 s</button>
            <button type="button" class="btn btn-primary btn-sm" id="pl-rest-done">Next →</button>
          </div>
        </div>
      ` : isExercise ? `
        ${lastSet ? `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
            <span class="small" style="color:var(--sky-cyan);">Last: <strong>${lastSet.weight != null ? `${lastSet.weight} kg` : escapeHtml(lastSet.loadMode || "BW")}</strong> × ${lastSet.reps}</span>
            <button type="button" class="pill-btn" id="pl-accept-last">Use last</button>
          </div>` : ""}
        ${prog?.suggestIncrease ? `<div class="badge gold" style="margin-bottom:8px;">💡 Ready to add smallest weight if form stays smooth</div>` : ""}

        <div class="chip-row" style="margin-top:0;">
          <button type="button" class="chip ${cp.loadMode==="standard"?"is-active":""}" data-lmode="standard">Weights (kg)</button>
          <button type="button" class="chip ${cp.loadMode==="bw"?"is-active":""}" data-lmode="bw">Bodyweight</button>
          <button type="button" class="chip ${cp.loadMode==="assisted"?"is-active":""}" data-lmode="assisted">Assisted</button>
        </div>

        <div class="field-grid-2">
          <div>
            <label class="field-label" for="pl-weight">${cp.loadMode === "bw" ? "Unloaded / BW" : (cp.loadMode === "assisted" ? "Assist kg" : "Weight (kg)")}</label>
            <div class="num-stepper">
              <button type="button" data-step="weight" data-delta="-1" aria-label="Decrease weight">−</button>
              <input id="pl-weight" type="number" inputmode="decimal" step="0.5" placeholder="${cp.loadMode === "bw" ? "BW" : "0"}" value="${defaultW}" />
              <button type="button" data-step="weight" data-delta="1" aria-label="Increase weight">+</button>
            </div>
          </div>
          <div>
            <label class="field-label" for="pl-reps">Reps completed</label>
            <div class="num-stepper">
              <button type="button" data-step="reps" data-delta="-1" aria-label="Decrease reps">−</button>
              <input id="pl-reps" type="number" inputmode="numeric" step="1" min="0" value="${defaultR}" />
              <button type="button" data-step="reps" data-delta="1" aria-label="Increase reps">+</button>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          <div class="chip-row" style="margin:0;">
            ${[["easy","Easy (3+ RIR)"],["solid","Solid (2 RIR)"],["tough","Tough"]].map(([k,l]) => `<button type="button" class="chip ${cp.effortDraft===k?"is-active":""}" data-eff="${k}">${l}</button>`).join("")}
          </div>
          <button type="button" class="pill-btn" style="border-color:rgba(251,113,133,0.5);color:#fecdd3;" id="pl-flag-pain">⚠ Pain</button>
        </div>

        <button type="button" class="btn btn-primary btn-block set-done-btn" id="pl-set-done">✓ Set done</button>
      ` : `
        <p class="muted" style="margin-bottom:12px;">${escapeHtml(block.detail || "Easy pace. Full sentences.")}</p>
        ${block.isTreadmill ? `
          <div class="card-tight" style="background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.38);margin-bottom:10px;">
            <div class="small">Treadmill limit: <strong>15:00 max</strong> per visit. Switch to flat floor if busy or capped.</div>
            <button type="button" class="btn btn-sm btn-sky" style="margin-top:6px;" id="pl-tm-toggle">${cp.treadmillSegmentStartedMs ? "Stop treadmill timer" : "Start treadmill timer"}</button>
          </div>` : ""}
        <button type="button" class="btn btn-primary btn-block set-done-btn" id="pl-next-block">${cp.blockIdx >= cp.plan.blocks.length - 1 ? "Finish &amp; save session" : "Done → Next block"}</button>
      `}

      <div class="chip-scroll" style="margin-top:10px;">
        <button type="button" class="chip" id="pl-back-btn">‹ Prev</button>
        ${isExercise ? `<button type="button" class="chip" id="pl-repeat-btn">↺ Repeat</button>` : ""}
        ${isExercise ? `<button type="button" class="chip" id="pl-swap-btn">Busy / Swap</button>` : ""}
        <button type="button" class="chip" id="pl-skip-btn">Skip ›</button>
        <button type="button" class="chip" id="pl-undo-btn">Undo</button>
        ${isExercise ? `<button type="button" class="chip" id="pl-form-help">Cues</button>` : ""}
        ${cp.loggedSets.length ? `<button type="button" class="chip" id="pl-edit-sets">Sets (${cp.loggedSets.length})</button>` : ""}
      </div>
    </div>
  `;

  $("#player-zoom-img")?.addEventListener("click", () => {
    openModal(`<div class="modal-head"><h3>${escapeHtml(move.name)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div><img src="${fullImg}" alt="${escapeHtml(move.name)}" style="width:100%;border-radius:14px;"/>`, (sh) => { sh.querySelector("#m-close").onclick = closeModal; });
  });
  $("#pl-pause-btn").onclick = async () => {
    const now = Date.now();
    if (!cp.isPaused) {
      cp.isPaused = true; cp.pausedAtMs = now;
      if (cp.treadmillSegmentStartedMs) {
        cp.treadmillAccumulatedSec = Math.min(TREADMILL_MAX_SEC, (cp.treadmillAccumulatedSec || 0) + Math.floor((now - cp.treadmillSegmentStartedMs) / 1000));
        cp.treadmillSegmentStartedMs = null;
      }
    } else {
      cp.accumulatedPausedMs = (cp.accumulatedPausedMs || 0) + Math.max(0, now - (cp.pausedAtMs || now));
      cp.pausedAtMs = null; cp.isPaused = false;
    }
    await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  };
  $("#pl-stop-btn").onclick = () => openFinishSessionModal("stopped");
  $("#pl-finish-expired")?.addEventListener("click", () => openFinishSessionModal("completed"));

  $$("[data-lmode]").forEach((b) => { b.onclick = () => { cp.loadMode = b.dataset.lmode; safeDbPut("checkpoint", cp); renderActivePlayer(root); }; });
  $$("[data-eff]").forEach((b) => { b.onclick = () => { cp.effortDraft = b.dataset.eff; safeDbPut("checkpoint", cp); renderActivePlayer(root); }; });
  $("#pl-accept-last")?.addEventListener("click", () => {
    if (!lastSet) return;
    if ($("#pl-weight") && lastSet.weight != null) $("#pl-weight").value = String(lastSet.weight);
    if ($("#pl-reps")) $("#pl-reps").value = String(lastSet.reps);
  });
  $$("[data-step]").forEach((btn) => {
    btn.onclick = () => {
      const inp = btn.dataset.step === "weight" ? $("#pl-weight") : $("#pl-reps");
      const cur = inp.value === "" ? 0 : Number(inp.value);
      inp.value = String(Math.max(0, Number((cur + Number(btn.dataset.delta)).toFixed(1))));
    };
  });

  $("#pl-flag-pain")?.addEventListener("click", async () => {
    cp.painReported = true;
    await safeDbPut("checkpoint", cp);
    openModal(`
      <div class="modal-head"><h3>Pain reported — stop this lift</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
      <p class="small">Do not force reps through pain. Skip this lift now; if shoulder pain returns or swelling appears, seek an in-person clinician check.</p>
      <div class="btn-row" style="margin-top:12px;">
        <button type="button" class="btn btn-sky" id="sp-skip">Skip this move</button>
        <button type="button" class="btn btn-danger" id="sp-stop">Stop session</button>
      </div>
    `, (sh) => {
      sh.querySelector("#m-close").onclick = closeModal;
      sh.querySelector("#sp-skip").onclick = async () => { closeModal(); advanceBlock(cp); await safeDbPut("checkpoint", cp); renderActivePlayer(root); };
      sh.querySelector("#sp-stop").onclick = () => { closeModal(); openFinishSessionModal("stopped"); };
    });
  });

  $("#pl-set-done")?.addEventListener("click", async () => {
    if (state.actionBusy) return;
    state.actionBusy = true;
    try {
      const wRaw = $("#pl-weight").value.trim(), weight = wRaw === "" ? null : Number(wRaw);
      const reps = Math.max(0, parseInt($("#pl-reps").value, 10) || 0);
      const rir = cp.effortDraft === "easy" ? 3 : (cp.effortDraft === "solid" ? 2 : 1);
      const rec = {
        id: uid("set"), workoutId: cp.workoutId, date: cp.date, moveId: block.moveId, moveName: move.name,
        machineId, setNum: cp.setNum, weight, reps, rir, effort: cp.effortDraft, loadMode: cp.loadMode,
        loadBasis: eqMeta?.loadBasis || (cp.loadMode === "bw" ? "bodyweight" : "unknown"),
        formControlled: true, pain: false, swapped: Boolean(block.swapped), loggedAt: new Date().toISOString()
      };
      cp.undoStack.push({ type: "set", setId: rec.id, prevBlockIdx: cp.blockIdx, prevSetNum: cp.setNum, prevPhase: cp.phase });
      cp.loggedSets.push(rec);
      await safeDbPut("sets", rec);
      cp.phase = "rest";
      cp.restDeadlineMs = Date.now() + (block.split?.rest || 90) * 1000;
      state.beepFiredForDeadline = 0;
      await safeDbPut("checkpoint", cp);
      renderActivePlayer(root);
    } finally { state.actionBusy = false; }
  });

  $("#pl-rest-plus")?.addEventListener("click", async () => { cp.restDeadlineMs = Math.max(Date.now(), cp.restDeadlineMs || Date.now()) + 30000; await safeDbPut("checkpoint", cp); renderActivePlayer(root); });
  $("#pl-rest-done")?.addEventListener("click", async () => {
    cp.phase = "work"; cp.restDeadlineMs = null;
    if (isExercise && cp.setNum < block.plannedSets) cp.setNum++; else advanceBlock(cp);
    await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  });
  $("#pl-tm-toggle")?.addEventListener("click", async () => {
    const now = Date.now();
    if (cp.treadmillSegmentStartedMs) {
      cp.treadmillAccumulatedSec = Math.min(TREADMILL_MAX_SEC, (cp.treadmillAccumulatedSec || 0) + Math.floor((now - cp.treadmillSegmentStartedMs) / 1000));
      cp.treadmillSegmentStartedMs = null;
    } else {
      if ((cp.treadmillAccumulatedSec || 0) >= TREADMILL_MAX_SEC) { showToast("15:00 treadmill cap reached."); return; }
      cp.treadmillSegmentStartedMs = now;
    }
    await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  });
  $("#pl-next-block")?.addEventListener("click", async () => {
    if (cp.blockIdx >= cp.plan.blocks.length - 1) { openFinishSessionModal("completed"); return; }
    if (cp.treadmillSegmentStartedMs) { cp.treadmillAccumulatedSec = Math.min(TREADMILL_MAX_SEC, (cp.treadmillAccumulatedSec || 0) + Math.floor((Date.now() - cp.treadmillSegmentStartedMs) / 1000)); cp.treadmillSegmentStartedMs = null; }
    advanceBlock(cp); await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  });
  $("#pl-back-btn").onclick = async () => {
    if (cp.phase === "rest") { cp.phase = "work"; cp.restDeadlineMs = null; }
    else if (cp.blockIdx > 0) { cp.blockIdx--; cp.setNum = 1; }
    await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  };
  $("#pl-repeat-btn")?.addEventListener("click", async () => {
    cp.phase = "work"; cp.restDeadlineMs = null;
    await safeDbPut("checkpoint", cp); showToast("Repeating this set."); renderActivePlayer(root);
  });
  $("#pl-skip-btn").onclick = async () => {
    cp.skippedBlocks.push({ id: block.id, title: block.title });
    if (cp.blockIdx >= cp.plan.blocks.length - 1) { openFinishSessionModal("completed"); return; }
    advanceBlock(cp); await safeDbPut("checkpoint", cp); renderActivePlayer(root);
  };
  $("#pl-swap-btn")?.addEventListener("click", async () => {
    const activeIds = cp.plan.blocks.filter((b) => b.kind === "exercise").map((b) => b.moveId);
    const sub = getSafeBusySubstitute(block.moveId, state.training, activeIds);
    block.moveId = sub.moveId; block.title = sub.name; block.swapped = true; block.swapReason = sub.reason;
    await safeDbPut("checkpoint", cp); showToast(`Swapped to ${sub.name}`); renderActivePlayer(root);
  });
  $("#pl-undo-btn").onclick = async () => {
    const last = cp.undoStack.pop(); if (!last) { showToast("Nothing to undo."); return; }
    cp.loggedSets = cp.loggedSets.filter((s) => s.id !== last.setId); await dbDelete("sets", last.setId);
    cp.blockIdx = last.prevBlockIdx; cp.setNum = last.prevSetNum; cp.phase = last.prevPhase; cp.restDeadlineMs = null;
    await safeDbPut("checkpoint", cp); showToast("Undone."); renderActivePlayer(root);
  };
  $("#pl-form-help")?.addEventListener("click", () => {
    openModal(`
      <div class="modal-head"><h3>${escapeHtml(move.name)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
      <div class="small" style="display:grid;gap:7px;">
        <div><strong>Purpose:</strong> ${escapeHtml(move.purpose)}</div>
        <div><strong>Setup:</strong> ${escapeHtml(move.setup)}</div>
        <div><strong>Posture &amp; start:</strong> ${escapeHtml(move.start)}</div>
        <div><strong>Motion:</strong> ${escapeHtml(move.motion)}</div>
        <div><strong>Breathing:</strong> ${escapeHtml(move.breathing)}</div>
        <div><strong>Common mistake:</strong> ${escapeHtml(move.mistake)}</div>
        <div style="color:var(--danger-coral);"><strong>Safety stop cue:</strong> ${escapeHtml(move.stopCue)}</div>
      </div>
    `, (sh) => { sh.querySelector("#m-close").onclick = closeModal; });
  });
  $("#pl-edit-sets")?.addEventListener("click", () => {
    openModal(`
      <div class="modal-head"><h3>Edit sets logged in this session</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
      <div style="display:grid;gap:8px;">
        ${cp.loggedSets.map((s, idx) => `
          <div class="day-row">
            <div class="day-meta"><div class="day-title">${escapeHtml(s.moveName)} · Set ${s.setNum}</div><div class="day-sub">${s.weight ?? "BW"} × ${s.reps}</div></div>
            <div style="display:flex;gap:4px;"><input type="number" step="0.5" class="input" style="width:72px;min-height:38px;" data-esw="${idx}" value="${s.weight ?? ""}"/><input type="number" step="1" class="input" style="width:62px;min-height:38px;" data-esr="${idx}" value="${s.reps}"/></div>
          </div>`).join("")}
      </div>
      <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="es-save-all">Save changes</button>
    `, (sh) => {
      sh.querySelector("#m-close").onclick = closeModal;
      sh.querySelector("#es-save-all").onclick = async () => {
        for (let i = 0; i < cp.loggedSets.length; i++) {
          const wv = sh.querySelector(`[data-esw="${i}"]`).value.trim();
          cp.loggedSets[i].weight = wv === "" ? null : Number(wv);
          cp.loggedSets[i].reps = parseInt(sh.querySelector(`[data-esr="${i}"]`).value, 10) || 0;
          await safeDbPut("sets", cp.loggedSets[i]);
        }
        await safeDbPut("checkpoint", cp); closeModal(); showToast("Sets updated."); renderActivePlayer(root);
      };
    });
  });
}

function advanceBlock(cp) { cp.phase = "work"; cp.restDeadlineMs = null; cp.setNum = 1; if (cp.blockIdx < cp.plan.blocks.length - 1) cp.blockIdx++; }
function getNextBlockLabel(cp) {
  const b = cp.plan.blocks[cp.blockIdx];
  if (b.kind === "exercise" && cp.setNum < b.plannedSets) return `${b.title} · Set ${cp.setNum + 1}`;
  return cp.plan.blocks[cp.blockIdx + 1]?.title || "Finish";
}

function openFinishSessionModal(defaultStatus) {
  const cp = state.checkpoint; if (!cp) return;
  const live = computeLiveTimer(cp, Date.now());
  openModal(`
    <div class="modal-head"><h3>${defaultStatus === "completed" ? "Session summary" : "Stop & save safely"}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <div class="stats-row">
      <div class="stat-box"><div class="stat-val tabular">${formatMmSs(live.visitElapsedSec)}</div><div class="stat-lbl">Total time</div></div>
      <div class="stat-box"><div class="stat-val tabular">${formatMmSs(live.activeElapsedSec)}</div><div class="stat-lbl">Active</div></div>
      <div class="stat-box"><div class="stat-val tabular">${cp.loggedSets.length}</div><div class="stat-lbl">Sets</div></div>
    </div>
    <div class="small" style="margin-bottom:8px;">Start: ${getDisplayShortTime(cp.startedAtMs)} · End: ${getDisplayShortTime(Date.now())} · Skipped: ${cp.skippedBlocks.length} · Pain: ${cp.painReported ? "Yes" : "No"}</div>
    <div class="toggle-row">
      <span><strong>Gym attendance confirmed</strong> (${live.visitElapsedSec >= 2700 ? "45m+ eligible" : "<45m"})</span>
      <label class="switch"><input type="checkbox" id="fin-gym-conf"><span class="switch-slider"></span></label>
    </div>
    ${state.settings.studyFocusNoteEnabled ? `
      <label class="field-label" for="fin-study-rate" style="margin-top:8px;">Study concentration after gym (1–5)</label>
      <select id="fin-study-rate" class="input"><option value="5">5 · Sharp</option><option value="4" selected>4 · Good</option><option value="3">3 · Steady</option><option value="2">2 · Tired</option><option value="1">1 · Drained</option></select>
      <input id="fin-study" class="input" style="margin-top:6px;" placeholder="Study energy note (optional)" />` : ""}
    <textarea id="fin-notes" style="margin-top:8px;" placeholder="Session note (how shoulder &amp; energy felt)…"></textarea>
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="fin-save-btn">${defaultStatus === "completed" ? "Save completed" : "Save partial"}</button>
      <button type="button" class="btn" id="fin-cancel-btn">Keep going</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#fin-cancel-btn").onclick = closeModal;
    sh.querySelector("#fin-save-btn").onclick = async () => {
      const nowMs = Date.now();
      const workout = {
        id: cp.workoutId, date: cp.date, sessionCode: cp.sessionCode, durationMode: cp.durationMode,
        status: defaultStatus === "completed" ? "completed" : "partial", timeOfDay: cp.timeOfDay,
        lowEnergy: cp.lowEnergy, plannedSets: cp.plan.plannedSets || 1, completedSets: cp.loggedSets.length,
        skippedCount: cp.skippedBlocks.length, startedAtMs: cp.startedAtMs, endedAtMs: nowMs,
        elapsedSec: live.visitElapsedSec, activeSec: live.activeElapsedSec, treadmillSec: live.treadmillUsedSec,
        painReported: cp.painReported,
        studyFocusRating: Number(sh.querySelector("#fin-study-rate")?.value || 0) || null,
        studyFocusNote: sh.querySelector("#fin-study")?.value.trim() || "",
        note: sh.querySelector("#fin-notes").value.trim(),
        completedAt: new Date().toISOString()
      };
      await safeDbPut("workouts", workout); state.workouts.push(workout);
      for (const s of cp.loggedSets) if (!state.sets.some((x) => x.id === s.id)) state.sets.push(s);
      if (sh.querySelector("#fin-gym-conf").checked) {
        const att = { date: cp.date, entryMs: cp.startedAtMs, exitMs: nowMs, elapsedSec: live.visitElapsedSec, gymConfirmed: true, note: "Confirmed after session" };
        await safeDbPut("attendance", att); state.attendance = state.attendance.filter((a) => a.date !== cp.date); state.attendance.push(att);
      }
      await dbDelete("checkpoint", "active_session"); state.checkpoint = null;
      if (state.wakeLockSentinel) { try { await state.wakeLockSentinel.release(); } catch {} state.wakeLockSentinel = null; }
      document.body.classList.remove("workout-focus-mode"); closeModal(); showToast("Workout saved."); switchTab("home");
    };
  });
}

/* ==================== TAB 5: MACHINES (PDF-Simple Clean Cards) ==================== */
function renderMachines() {
  const root = $("#view-machines");
  const cats = ["All", ...state.equipment.categories];
  const q = state.machineSearch.trim().toLowerCase();
  const list = state.equipment.machines.filter((m) => (state.machineCategory === "All" || m.category === state.machineCategory) && (!q || `${m.id} ${m.name} ${m.trainedArea} ${m.experienceTag} ${m.driveComment}`.toLowerCase().includes(q)));

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Gym Photo Guide · M01–M25</div>
      <h2>Find a machine</h2>
      <p class="muted">Tap any row for photo zoom, setup cues, familiarity (0–4), and saved settings.</p>
      <input id="eq-search" class="input" style="margin-top:10px;" placeholder="Search chest, leg, cable, M15…" value="${escapeHtml(state.machineSearch)}" />
      <div class="chip-scroll" style="margin-top:8px;">
        ${cats.map((c) => `<button type="button" class="chip ${state.machineCategory === c ? "is-active" : ""}" data-eq-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
      </div>
    </div>

    <div class="machine-list">
      ${list.map((m) => {
        const meta = getMachineMeta(m.id);
        return `
          <button type="button" class="machine-row-card" data-open-machine="${m.id}">
            <div class="machine-thumb-box">
              <img src="${getMachinePhotoSrc(m.id, false)}" alt="${escapeHtml(m.altText)}" loading="lazy" decoding="async" />
              <span class="machine-id-tag">${m.id}</span>
            </div>
            <div style="min-width:0;">
              <div class="machine-row-area">${escapeHtml(m.trainedArea)} · ${escapeHtml(m.experienceTag)}</div>
              <div class="machine-row-title">${escapeHtml(m.name)}</div>
              <div class="machine-row-note">${escapeHtml(m.setupAction)}</div>
              ${meta.familiarity !== "unknown" ? `<span class="badge emerald" style="margin-top:4px;font-size:10px;">Lvl ${meta.familiarity}/4</span>` : ""}
            </div>
          </button>`;
      }).join("")}
    </div>

    <div class="card panel-solid" style="margin-top:14px;">
      <div class="kicker sky">Phase 2 Optional Orientation Schedule (Tue &amp; Thu)</div>
      <table class="data-table"><thead><tr><th>Week of</th><th>Tuesday</th><th>Thursday</th></tr></thead>
        <tbody>${state.training.orientationSchedule.map((o) => `<tr><td>${formatShortDate(o.weekStart)}</td><td>${o.tuesday.join(" &amp; ")}</td><td>${o.thursday.join(" &amp; ")}</td></tr>`).join("")}</tbody>
      </table>
    </div>
  `;
  $("#eq-search").oninput = (e) => { state.machineSearch = e.target.value; renderMachines(); };
  $$("[data-eq-cat]").forEach((b) => { b.onclick = () => { state.machineCategory = b.dataset.eqCat; renderMachines(); }; });
  $$("[data-open-machine]").forEach((b) => { b.onclick = () => openMachineModal(b.dataset.openMachine); });
}

function openMachineModal(id) {
  const m = state.equipment.machines.find((x) => x.id === id); if (!m) return;
  const meta = getMachineMeta(id), fullSrc = getMachinePhotoSrc(id, true);
  const lastSet = state.sets.filter((s) => s.machineId === id).sort((a, b) => (b.loggedAt || "").localeCompare(a.loggedAt || ""))[0];

  openModal(`
    <div class="modal-head"><div><div class="kicker orange">${m.id} · ${escapeHtml(m.trainedArea)}</div><h3>${escapeHtml(m.name)}</h3></div><button type="button" class="icon-btn" id="m-close">×</button></div>
    <img src="${fullSrc}" alt="${escapeHtml(m.altText)}" style="width:100%;max-height:280px;object-fit:contain;background:#120b0e;border-radius:16px;border:1px solid rgba(255,240,224,0.16);margin-bottom:10px;" />
    ${m.isLabelPhoto ? `<div class="badge gold" style="margin-bottom:6px;">Instruction label photo</div>` : ""}
    ${m.isDualMachine ? `<div class="badge sky" style="margin-bottom:6px;">Dual: ${escapeHtml(m.modes.join(" / "))}</div>` : ""}
    <div class="small" style="display:grid;gap:4px;margin-bottom:10px;">
      <div><strong>Setup check:</strong> ${escapeHtml(m.setupAction)}</div>
      <div><strong>Previous note:</strong> ${escapeHtml(m.record)}</div>
      ${lastSet ? `<div style="color:var(--sky-cyan);"><strong>Last logged:</strong> ${lastSet.weight ?? "BW"} kg × ${lastSet.reps} (${formatShortDate(lastSet.date)})</div>` : ""}
    </div>

    ${id === "M15" ? `
      <div class="card-tight" style="background:rgba(251,191,36,0.14);border:1px solid rgba(251,191,36,0.45);margin-bottom:10px;">
        <div class="kicker gold">February Optional Trial · 10 &amp; 24 Feb</div>
        <select id="eq-m15-stat" class="input">
          <option value="not_started" ${meta.m15Status==="not_started"?"selected":""}>Not started</option>
          <option value="observed" ${meta.m15Status==="observed"?"selected":""}>Watched demo only</option>
          <option value="trial_done" ${meta.m15Status==="trial_done"?"selected":""}>Tried supervised (≤5 easy reps)</option>
          <option value="skipped" ${meta.m15Status==="skipped"?"selected":""}>Skipped</option>
        </select>
      </div>` : ""}

    <label class="field-label">Familiarity</label>
    <div class="chip-row" id="eq-fam-chips">
      ${[["unknown","?"],["0","0 New"],["1","1 Seen"],["2","2 Help"],["3","3 Solo"],["4","4 Pro"]].map(([v,l]) => `<button type="button" class="chip ${String(meta.familiarity)===v?"is-active":""}" data-fam-val="${v}">${l}</button>`).join("")}
    </div>

    <details style="margin:8px 0;">
      <summary class="small" style="cursor:pointer;color:var(--sandstone);font-weight:700;">Settings, Load Basis &amp; Form Check ▾</summary>
      <div style="padding-top:8px;">
        <label class="field-label" for="eq-basis">Load basis</label>
        <select id="eq-basis" class="input">${state.equipment.loadBases.map((lb) => `<option value="${lb.id}" ${meta.loadBasis===lb.id?"selected":""}>${escapeHtml(lb.label)}</option>`).join("")}</select>
        <label class="field-label" for="eq-settings" style="margin-top:8px;">Seat / pin / safety settings</label>
        <input id="eq-settings" class="input" value="${escapeHtml(meta.settings || "")}" placeholder="e.g. Seat 4, pin 3" />
        <label class="field-label" for="eq-formdate" style="margin-top:8px;">Last form check date</label>
        <input id="eq-formdate" class="input" type="date" value="${escapeHtml(meta.lastFormCheck || "")}" />
        <div class="toggle-row"><span>Need a trainer</span><label class="switch"><input type="checkbox" id="eq-trainer" ${meta.needTrainer ? "checked" : ""}><span class="switch-slider"></span></label></div>
        <label class="field-label" for="eq-notes">Personal notes</label>
        <textarea id="eq-notes">${escapeHtml(meta.userNotes || "")}</textarea>
      </div>
    </details>

    <div class="btn-row" style="margin-top:10px;">
      <button type="button" class="btn btn-primary" id="eq-save-btn">Save</button>
      <button type="button" class="btn btn-sm" id="eq-replace-photo">Replace photo</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    let famVal = String(meta.familiarity);
    sh.querySelectorAll("[data-fam-val]").forEach((b) => {
      b.onclick = () => {
        famVal = b.dataset.famVal;
        sh.querySelectorAll("[data-fam-val]").forEach((x) => x.classList.toggle("is-active", x.dataset.famVal === famVal));
      };
    });
    sh.querySelector("#eq-save-btn").onclick = async () => {
      const updated = {
        ...meta, id, familiarity: famVal,
        loadBasis: sh.querySelector("#eq-basis").value,
        settings: sh.querySelector("#eq-settings").value.trim(),
        lastFormCheck: sh.querySelector("#eq-formdate").value,
        needTrainer: sh.querySelector("#eq-trainer").checked,
        userNotes: sh.querySelector("#eq-notes").value.trim(),
        m15Status: sh.querySelector("#eq-m15-stat")?.value || meta.m15Status
      };
      state.equipmentMeta[id] = updated; await safeDbPut("equipmentMeta", updated);
      closeModal(); showToast(`${id} updated.`); renderMachines();
    };
    sh.querySelector("#eq-replace-photo").onclick = () => triggerLocalPhotoUpload(`machine_${id}`, "machine");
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
    showToast("Photo saved privately.");
    if (kind === "machine") openMachineModal(photoId.replace("machine_", ""));
    else renderProgressTab($("#view-progress"), state, getProgressCtx());
  };
  inp.click();
}

/* ==================== Shared Modals (Check-ins, Calc, Attendance, Baseline, Workout Edit, Settings) ==================== */
function openCheckInModal(dateKey, isMonthly) {
  openModal(`
    <div class="modal-head"><h3>${isMonthly ? "Monthly 12-Site Check-In" : "Sunday Weight Check-In"}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <label class="field-label" for="ci-date">Measurement date</label>
    <input id="ci-date" class="input" type="date" value="${dateKey}" />
    <div class="field-grid-2" style="margin-top:8px;">
      <div><label class="field-label" for="ci-w">Weight (kg)</label><input id="ci-w" class="input" type="number" step="0.1" inputmode="decimal"/></div>
      ${isMonthly ? `<div><label class="field-label" for="ci-h">Height (cm)</label><input id="ci-h" class="input" type="number" step="0.1" value="${state.profile.baseline.heightCm || ""}"/></div>` : `<div></div>`}
    </div>
    ${isMonthly ? `
      <div class="field-grid-2">
        <div><label class="field-label" for="ci-navel">Waist at navel (cm)</label><input id="ci-navel" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-wb">Lower waistband (cm)</label><input id="ci-wb" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-sh">Shoulders (cm)</label><input id="ci-sh" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-chest">Chest (cm)</label><input id="ci-chest" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-neck">Neck (cm)</label><input id="ci-neck" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-hips">Hips (cm)</label><input id="ci-hips" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-arm">Upper arm (cm)</label><input id="ci-arm" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-fore">Forearm (cm)</label><input id="ci-fore" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-thigh">Thigh (cm)</label><input id="ci-thigh" class="input" type="number" step="0.1"/></div>
        <div><label class="field-label" for="ci-calf">Calf (cm)</label><input id="ci-calf" class="input" type="number" step="0.1"/></div>
      </div>
      <label class="field-label" for="ci-fit">T-shirt fit note</label><input id="ci-fit" class="input" placeholder="e.g. calmer across chest" />` : ""}
    <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="ci-save-btn">Save check-in</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    const num = (sel) => { const el = sh.querySelector(sel); if (!el || el.value.trim() === "") return null; const v = Number(el.value); return Number.isFinite(v) ? v : null; };
    sh.querySelector("#ci-save-btn").onclick = async () => {
      const rec = {
        id: uid("meas"), date: sh.querySelector("#ci-date").value || dateKey, type: isMonthly ? "monthly" : "weekly",
        weightKg: num("#ci-w"), heightCm: isMonthly ? num("#ci-h") : null,
        waistNavelCm: isMonthly ? num("#ci-navel") : null, waistbandCm: isMonthly ? num("#ci-wb") : null,
        shouldersCm: isMonthly ? num("#ci-sh") : null, chestCm: isMonthly ? num("#ci-chest") : null,
        neckCm: isMonthly ? num("#ci-neck") : null, hipsCm: isMonthly ? num("#ci-hips") : null,
        upperArmCm: isMonthly ? num("#ci-arm") : null, forearmCm: isMonthly ? num("#ci-fore") : null,
        thighCm: isMonthly ? num("#ci-thigh") : null, calfCm: isMonthly ? num("#ci-calf") : null,
        tshirtFit: sh.querySelector("#ci-fit")?.value.trim() || "", savedAt: new Date().toISOString()
      };
      await safeDbPut("measurements", rec);
      state.measurements.push(rec); state.measurements.sort((a, b) => a.date.localeCompare(b.date));
      closeModal(); showToast("Check-in saved!"); renderTab(state.activeTab);
    };
  });
}

function openNavyCalcModal() {
  openModal(`
    <div class="modal-head"><h3>Body-fat tape calculator</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small">Rough estimate only using confirmed cm values.</p>
    <div class="field-grid-2">
      <div><label class="field-label" for="tc-h">Height (cm)</label><input id="tc-h" class="input" type="number" step="0.1" value="${state.profile.baseline.heightCm || 170}"/></div>
      <div><label class="field-label" for="tc-a">Navel waist (cm)</label><input id="tc-a" class="input" type="number" step="0.1" placeholder="90"/></div>
    </div>
    <label class="field-label" for="tc-n">Neck below larynx (cm)</label><input id="tc-n" class="input" type="number" step="0.1" placeholder="38"/>
    <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="tc-run">Calculate</button>
    <div id="tc-out" style="margin-top:10px;font-weight:750;"></div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#tc-run").onclick = () => {
      const res = calculateNavyBodyFat({ heightCm: sh.querySelector("#tc-h").value, navelCm: sh.querySelector("#tc-a").value, neckCm: sh.querySelector("#tc-n").value });
      sh.querySelector("#tc-out").textContent = res.value != null ? `Estimated body fat · tape method: ${res.value}%` : res.error;
    };
  });
}

function openAttendanceModal(dateKey) {
  const challenge = computeChallengeState(state.attendance, dateKey), existing = state.attendance.find((a) => a.date === dateKey);
  openModal(`
    <div class="modal-head"><h3>Confirm / Reconcile Attendance</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small">${challenge.creditedCount}/21 confirmed (starts at 15). Sundays paused. Duplicate dates ignored.</p>
    <label class="field-label" for="att-date">Visit date</label><input id="att-date" class="input" type="date" value="${dateKey}" />
    <label class="field-label" for="att-note" style="margin-top:8px;">Staff confirmation / penalty / reconciliation note</label>
    <input id="att-note" class="input" value="${escapeHtml(existing?.note || "")}" placeholder="e.g. 45m verified by gym staff" />
    <div class="toggle-row" style="margin-top:6px;"><span>Gym confirmed this visit</span><label class="switch"><input type="checkbox" id="att-conf" ${existing?.gymConfirmed !== false ? "checked" : ""}><span class="switch-slider"></span></label></div>
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="att-save">Save</button>
      ${existing ? `<button type="button" class="btn btn-danger btn-sm" id="att-del">Remove</button>` : ""}
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#att-save").onclick = async () => {
      const dk = sh.querySelector("#att-date").value;
      const rec = { date: dk, gymConfirmed: sh.querySelector("#att-conf").checked, note: sh.querySelector("#att-note").value.trim(), updatedAt: new Date().toISOString() };
      await safeDbPut("attendance", rec); state.attendance = state.attendance.filter((a) => a.date !== dk); state.attendance.push(rec);
      closeModal(); showToast("Attendance updated."); renderHome();
    };
    sh.querySelector("#att-del")?.addEventListener("click", async () => {
      await dbDelete("attendance", dateKey); state.attendance = state.attendance.filter((a) => a.date !== dateKey);
      closeModal(); showToast("Removed & recalculated."); renderHome();
    });
  });
}

function openBaselineEditor() {
  const b = state.profile.baseline;
  openModal(`
    <div class="modal-head"><h3>31 Dec 2026 Baseline</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <div class="field-grid-2">
      <div><label class="field-label" for="bl-w">Weight (kg)</label><input id="bl-w" class="input" type="number" step="0.1" value="${b.weightKg ?? ""}"/></div>
      <div><label class="field-label" for="bl-h">Height (cm)</label><input id="bl-h" class="input" type="number" step="0.1" value="${b.heightCm ?? ""}"/></div>
      <div><label class="field-label" for="bl-nav">Navel waist (cm)</label><input id="bl-nav" class="input" type="number" step="0.1" value="${b.waistNavelCm ?? ""}"/></div>
      <div><label class="field-label" for="bl-wb">Lower waistband (cm)</label><input id="bl-wb" class="input" type="number" step="0.1" value="${b.waistbandCm ?? ""}"/></div>
    </div>
    <div class="toggle-row"><span>Height verified with tape</span><label class="switch"><input type="checkbox" id="bl-hv" ${b.heightVerified ? "checked" : ""}><span class="switch-slider"></span></label></div>
    <button type="button" class="btn btn-primary btn-block" style="margin-top:10px;" id="bl-save">Confirm &amp; save</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#bl-save").onclick = async () => {
      b.weightKg = Number(sh.querySelector("#bl-w").value) || null; b.heightCm = Number(sh.querySelector("#bl-h").value) || null;
      b.waistNavelCm = Number(sh.querySelector("#bl-nav").value) || null; b.waistbandCm = Number(sh.querySelector("#bl-wb").value) || null;
      b.heightVerified = sh.querySelector("#bl-hv").checked; state.profile.baselineConfirmed = true;
      await safeDbPut("profile", state.profile); closeModal(); showToast("Baseline saved."); renderTab(state.activeTab);
    };
  });
}

function openWorkoutDetailModal(workoutId) {
  const w = state.workouts.find((x) => x.id === workoutId); if (!w) return;
  const sets = state.sets.filter((s) => s.workoutId === workoutId);
  openModal(`
    <div class="modal-head"><h3>${formatLongDate(w.date)} · ${escapeHtml(w.sessionCode)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small">Total ${formatMmSs(w.elapsedSec || 0)} · Active ${formatMmSs(w.activeSec || 0)} · TM ${formatMmSs(w.treadmillSec || 0)} ${w.studyFocusNote ? `· Study: ${escapeHtml(w.studyFocusNote)}` : ""}</p>
    ${sets.map((s) => `<div class="day-row" style="margin-bottom:6px;"><div class="day-meta"><div class="day-title">${escapeHtml(s.moveName)} · Set ${s.setNum}</div><div class="day-sub">${s.weight ?? "BW"} kg × ${s.reps}</div></div></div>`).join("")}
    <button type="button" class="btn btn-danger btn-sm btn-block" style="margin-top:12px;" id="wrk-del-btn">Delete workout</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#wrk-del-btn").onclick = async () => {
      if (!confirm("Delete this workout and its sets?")) return;
      await dbDelete("workouts", w.id); for (const s of sets) await dbDelete("sets", s.id);
      state.workouts = state.workouts.filter((x) => x.id !== w.id); state.sets = state.sets.filter((s) => s.workoutId !== w.id);
      closeModal(); showToast("Deleted."); renderTab(state.activeTab);
    };
  });
}

async function openSettingsModal() {
  const st = await getStorageStatus(), s = state.settings, offlineReady = localStorage.getItem(OFFLINE_CACHE_FLAG) === "1";
  openModal(`
    <div class="modal-head"><h3>Settings &amp; Backup</h3><button type="button" class="icon-btn" id="m-close">×</button></div>

    <div class="card-tight" style="background:rgba(255,244,232,0.04);border:1px solid rgba(255,240,224,0.12);margin-bottom:10px;">
      <div class="kicker orange">1. Appearance &amp; Workout Sound</div>
      <div class="field-grid-2">
        <div><label class="field-label" for="set-opacity">Glass opacity (${Math.round(s.glassAlpha * 100)}%)</label><input id="set-opacity" type="range" min="10" max="85" value="${Math.round(s.glassAlpha * 100)}" style="width:100%;accent-color:var(--accent-bright);" /></div>
        <div><label class="field-label" for="set-blur">Blur (${s.glassBlur}px)</label><input id="set-blur" type="range" min="0" max="24" value="${s.glassBlur}" style="width:100%;accent-color:var(--accent-bright);" /></div>
      </div>
      <button type="button" class="btn btn-sm" id="set-save-fav" style="margin-bottom:6px;">★ Save Glass Preset</button>
      <div class="toggle-row"><span>24-hour clock</span><label class="switch"><input type="checkbox" id="set-24h" ${s.timeFormat==="24h"?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="toggle-row"><span>Keep screen awake during workouts</span><label class="switch"><input type="checkbox" id="set-wake" ${s.wakeLockEnabled?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="toggle-row"><span>Rest end beep &amp; vibrate</span><label class="switch"><input type="checkbox" id="set-rest-alert" ${(s.restVibrate || s.restBeep) && !s.silentMode ? "checked" : ""}><span class="switch-slider"></span></label></div>
    </div>

    <div class="card-tight" style="background:rgba(255,244,232,0.04);border:1px solid rgba(255,240,224,0.12);margin-bottom:10px;">
      <div class="kicker orange">2. Profile &amp; Privacy</div>
      <p class="small" style="margin-bottom:6px;">Shubham · 79.1 kg baseline · Right shoulder protected · Focus: Chest, Forearms, Thighs, Calves.</p>
      <div class="toggle-row"><span>Show body weight on Home</span><label class="switch"><input type="checkbox" id="set-bodyhome" ${s.showBodyOnHome?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="toggle-row"><span>Navy body-fat calculator</span><label class="switch"><input type="checkbox" id="set-bf" ${s.bodyFatCalcEnabled?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="toggle-row"><span>Sunday check-in reminder</span><input id="set-rem-time" type="time" class="input" style="width:120px;min-height:38px;" value="${escapeHtml(s.reminderTime || "08:00")}"/></div>
    </div>

    <div class="card-tight" style="background:rgba(255,244,232,0.04);border:1px solid rgba(255,240,224,0.12);margin-bottom:10px;">
      <div class="kicker sky">3. Backup &amp; Export (${(st.usageBytes/1048576).toFixed(2)} MB · ${offlineReady ? "Offline ready ✓" : "Syncing"})</div>
      <p class="small">Last backup: <strong>${s.lastBackupAt ? formatShortDate(s.lastBackupAt.slice(0,10)) : "Never"}</strong></p>
      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-sm" id="set-backup-json">Back up JSON</button>
        <button type="button" class="btn btn-sm" id="set-restore-json">Restore JSON</button>
        <button type="button" class="btn btn-sm" id="set-backup-imgs">JSON + photos</button>
      </div>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-sm" id="set-csv-wrk">CSV Workouts</button>
        <button type="button" class="btn btn-sm" id="set-csv-sets">CSV Sets</button>
        <button type="button" class="btn btn-sm" id="set-csv-meas">CSV Body</button>
      </div>
    </div>

    <details style="margin-top:8px;">
      <summary class="small" style="cursor:pointer;color:var(--text-muted);font-weight:700;">Advanced options (GitHub backup, .ics, Preview date, Delete) ▾</summary>
      <div style="padding-top:10px;display:grid;gap:8px;">
        <button type="button" class="btn btn-sm btn-sky" id="set-ics">Export .ics Calendar Reminders</button>
        <div class="field-grid-2">
          <input id="set-preview-date" class="input" type="date" value="${escapeHtml(s.previewDateOverride || "")}" />
          <button type="button" class="btn btn-sm" id="set-clear-preview">Reset to Live IST</button>
        </div>
        <input id="gh-owner" class="input" placeholder="GitHub Owner (Shubx-13)" value="${escapeHtml(s.ghOwner)}"/>
        <input id="gh-repo" class="input" placeholder="Private backup repo name" value="${escapeHtml(s.ghRepo)}"/>
        <input id="gh-token" class="input" type="password" placeholder="Fine-grained PAT (Contents: Read/Write)" value="${escapeHtml(s.ghToken)}"/>
        <button type="button" class="btn btn-sky btn-sm" id="gh-push-btn">Push JSON backup to GitHub</button>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="set-redl">Re-run offline kit</button>
          <button type="button" class="btn btn-danger btn-sm" id="set-wipe">Delete all data</button>
        </div>
      </div>
    </details>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    const save = async () => { await safeDbPut("settings", state.settings); applyGlassVars(); renderTab(state.activeTab); };
    sh.querySelector("#set-opacity").oninput = (e) => { state.settings.glassAlpha = Number(e.target.value)/100; state.settings.glassMode = "custom"; applyGlassVars(); };
    sh.querySelector("#set-blur").oninput = (e) => { state.settings.glassBlur = Number(e.target.value); state.settings.glassMode = "custom"; applyGlassVars(); };
    sh.querySelector("#set-save-fav").onclick = async () => { state.settings.favAlpha = state.settings.glassAlpha; state.settings.favBlur = state.settings.glassBlur; state.settings.glassMode = "fav"; await save(); showToast("Saved ★ My Fav"); };
    sh.querySelector("#set-24h").onchange = (e) => { state.settings.timeFormat = e.target.checked ? "24h" : "12h"; save(); };
    sh.querySelector("#set-bodyhome").onchange = (e) => { state.settings.showBodyOnHome = e.target.checked; save(); };
    sh.querySelector("#set-wake").onchange = (e) => { state.settings.wakeLockEnabled = e.target.checked; save(); };
    sh.querySelector("#set-rest-alert").onchange = (e) => { const on = e.target.checked; state.settings.restVibrate = on; state.settings.restBeep = on; state.settings.silentMode = !on; save(); };
    sh.querySelector("#set-bf").onchange = (e) => { state.settings.bodyFatCalcEnabled = e.target.checked; save(); };
    sh.querySelector("#set-rem-time").onchange = (e) => { state.settings.reminderTime = e.target.value; save(); };
    sh.querySelector("#set-preview-date").onchange = (e) => { state.settings.previewDateOverride = e.target.value || null; save(); };
    sh.querySelector("#set-clear-preview").onclick = () => { state.settings.previewDateOverride = null; sh.querySelector("#set-preview-date").value = ""; save(); };

    sh.querySelector("#set-backup-json").onclick = async () => { const bk = await exportFullBackup({ includeImages: false }); downloadTextFile(`gym2027-backup-${getTodayKey()}.json`, JSON.stringify(bk, null, 2)); state.settings.lastBackupAt = new Date().toISOString(); await safeDbPut("settings", state.settings); showToast("JSON backup downloaded."); };
    sh.querySelector("#set-backup-imgs").onclick = async () => { const bk = await exportFullBackup({ includeImages: true }); downloadTextFile(`gym2027-backup-images-${getTodayKey()}.json`, JSON.stringify(bk)); state.settings.lastBackupAt = new Date().toISOString(); await safeDbPut("settings", state.settings); showToast("Backup + photos downloaded."); };
    sh.querySelector("#set-restore-json").onclick = () => {
      const inp = $("#hidden-json-import"); inp.value = "";
      inp.onchange = async () => {
        const f = inp.files?.[0]; if (!f) return;
        try {
          const parsed = JSON.parse(await f.text()), check = validateBackupObject(parsed);
          if (!check.ok) { showToast(`Invalid: ${check.errors[0]}`); return; }
          openModal(`<div class="modal-head"><h3>Restore preview</h3><button type="button" class="icon-btn" id="m-close">×</button></div><p class="small">Records: ${check.totalRecords} · Dates: ${escapeHtml(check.dateRange)}</p><div class="btn-row"><button type="button" class="btn btn-primary btn-sm" id="imp-merge">Merge</button><button type="button" class="btn btn-danger btn-sm" id="imp-replace">Replace</button></div>`, (s2) => {
            s2.querySelector("#m-close").onclick = closeModal;
            s2.querySelector("#imp-merge").onclick = async () => { const r = await importBackupObject(parsed, "merge"); await loadUserRecords(); closeModal(); renderTab(state.activeTab); showToast(`Merged ${r.imported} records.`); };
            s2.querySelector("#imp-replace").onclick = async () => { const r = await importBackupObject(parsed, "replace"); await loadUserRecords(); closeModal(); renderTab(state.activeTab); showToast(`Restored ${r.imported} records.`); };
          });
        } catch { showToast("Invalid JSON file."); }
      }; inp.click();
    };
    sh.querySelector("#set-csv-wrk").onclick = () => downloadTextFile("gym2027-workouts.csv", buildCsv(["id","date","sessionCode","status","elapsedSec","activeSec","completedSets","painReported","studyFocusRating","note"], state.workouts.map((w) => [w.id,w.date,w.sessionCode,w.status,w.elapsedSec,w.activeSec,w.completedSets,w.painReported,w.studyFocusRating,w.note])), "text/csv");
    sh.querySelector("#set-csv-sets").onclick = () => downloadTextFile("gym2027-sets.csv", buildCsv(["id","workoutId","date","moveName","setNum","weight","reps","rir","loadBasis","pain"], state.sets.map((x) => [x.id,x.workoutId,x.date,x.moveName,x.setNum,x.weight,x.reps,x.rir,x.loadBasis,x.pain])), "text/csv");
    sh.querySelector("#set-csv-meas").onclick = () => downloadTextFile("gym2027-measurements.csv", buildCsv(["date","type","weightKg","heightCm","waistNavelCm","waistbandCm","shouldersCm","chestCm","neckCm","steps","note"], state.measurements.map((m) => [m.date,m.type,m.weightKg,m.heightCm,m.waistNavelCm,m.waistbandCm,m.shouldersCm,m.chestCm,m.neckCm,m.steps,m.note])), "text/csv");
    sh.querySelector("#set-ics").onclick = () => { downloadTextFile("gym2027-checkins.ics", generateCheckInIcs(state.calendar.days.filter((d) => d.weeklyCheckIn).map((d) => d.date), new Set(state.calendar.monthlyCheckIns), state.settings.reminderTime), "text/calendar"); showToast(".ics exported."); };
    sh.querySelector("#gh-push-btn").onclick = async () => {
      state.settings.ghOwner = sh.querySelector("#gh-owner").value.trim(); state.settings.ghRepo = sh.querySelector("#gh-repo").value.trim(); state.settings.ghToken = sh.querySelector("#gh-token").value.trim();
      await safeDbPut("settings", state.settings);
      try {
        const bk = await exportFullBackup({ includeImages: false });
        await pushBackupToGitHub({ owner: state.settings.ghOwner, repo: state.settings.ghRepo, path: state.settings.ghPath, token: state.settings.ghToken, backupObj: bk });
        state.settings.lastBackupAt = new Date().toISOString(); await safeDbPut("settings", state.settings); showToast("Pushed to GitHub ✓");
      } catch (err) { showToast(err.message); }
    };
    sh.querySelector("#set-redl").onclick = () => { closeModal(); localStorage.removeItem(OFFLINE_CACHE_FLAG); runOfflinePreloader(() => renderTab(state.activeTab), true); };
    sh.querySelector("#set-wipe").onclick = async () => {
      if (!confirm("Download a backup first? Cancel to go back, OK to erase ALL data.")) return;
      if (!confirm("Final confirmation: permanently delete all local logs and passcode unlock?")) return;
      await deleteAllData(); location.reload();
    };
  });
}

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

function initHeartSignature() {
  const btn = $("#love-easter-egg");
  if (!btn) return;
  btn.onclick = () => {
    if (document.body.classList.contains("workout-focus-mode")) return;
    launchHeartBurst();
    window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth" });
  };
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
    if (state.checkpoint && state.activeTab === "train") {
      const live = computeLiveTimer(state.checkpoint, now);
      const rem = $("#live-visit-rem"), elap = $("#live-visit-elap"), tm = $("#live-tm-used"), rest = $("#live-rest-rem");
      if (rem) rem.textContent = live.visitExpired ? "00:00" : formatMmSs(live.visitRemainingSec);
      if (elap) elap.textContent = formatMmSs(live.visitElapsedSec);
      if (tm) tm.textContent = formatMmSs(live.treadmillUsedSec);
      if (rest) {
        rest.textContent = formatMmSs(live.restRemainingSec);
        if (live.restRemainingSec === 0 && state.checkpoint.restDeadlineMs && state.beepFiredForDeadline !== state.checkpoint.restDeadlineMs) {
          state.beepFiredForDeadline = state.checkpoint.restDeadlineMs; playOptionalRestAlert();
        }
      }
      if (live.treadmillCapReached && state.checkpoint.treadmillSegmentStartedMs) {
        state.checkpoint.treadmillAccumulatedSec = TREADMILL_MAX_SEC; state.checkpoint.treadmillSegmentStartedMs = null;
        safeDbPut("checkpoint", state.checkpoint); showToast("15:00 treadmill cap reached — switch to flat walk.");
      }
    }
  }, 1000);
}

async function boot() {
  await loadSeedFiles();
  await loadUserRecords();
  applyGlassVars();
  initLiveWallpaper();
  initMobileDock();
  initHeartSignature();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  $$(".desk-nav-btn").forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
  $("#brand-home").onclick = () => switchTab("home");
  $("#btn-glass-mode").onclick = cycleGlassMode;
  $("#btn-open-settings").onclick = openSettingsModal;
  $("#back-to-top").onclick = () => { launchHeartBurst(); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const finishBoot = () => {
    renderHome(); syncDock("home"); startClockLoop();
    if (state.checkpoint) showToast("Active workout recovered — tap Train to resume.");
  };
  if (!(await isPasscodeUnlocked())) setupPasscodeGate(finishBoot);
  else runOfflinePreloader(finishBoot, false);
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;inset:0;background:#130d10;color:#fff;padding:24px;z-index:999;"><h2>Startup error</h2><p>${escapeHtml(err.message)}</p></div>`);
});
