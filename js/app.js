/* ==========================================================================
   GYM 2027 — Apple-Minded Gym System (Train First -> Progress -> Machines -> Plan -> Settings)
   - Default Screen = Today's 2-Muscle Gym Workout (no 1% demotivator, no fake flat walks!)
   - All 25 Drive 4K (3072x4096) images + 1220x2712 portrait PNG cached upfront
   - 2x2 / 4x1 visible workout split switcher (zero horizontal scroll reset bug!)
   - Full-bleed native 3:4 4K Machine gallery with 4 clean categories
   ========================================================================== */

import {
  escapeHtml, getIstParts, formatShortDate, formatLongDate,
  getCycleStatus, getNextStrengthLetter, checkSchedulingConflicts,
  getSafeBusySubstitute, getMoveMuscleGroup,
  calculateNavyBodyFat, generateCheckInIcs
} from "./core.js";
import {
  openDb, dbGet, dbGetAll, dbPut, dbDelete,
  isPasscodeUnlocked, setPasscodeUnlocked,
  exportFullBackup, validateBackupObject, importBackupObject,
  deleteAllData, buildCsv, downloadTextFile
} from "./storage.js";
import { getMovementDiagramSvg } from "./diagrams.js";
import { initLiveWallpaper } from "./wallpaper.js";
import { renderProgressTab } from "./progress.js";

const PASSCODE = "13713";
const MEDIA_VER = "4k9";
const OFFLINE_CACHE_FLAG = "gym2027_offline_ready_v9";
const EXAM_TARGET_MS = Date.parse("2027-04-12T09:00:00+05:30");

const QUOTES = [
  { text: "Consistency is not a streak. It is the decision to return.", author: "Shubham" },
  { text: "Train two muscle groups well each session; recover cleanly between.", author: "Hypertrophy Rule" },
  { text: "Never mind failures; they are quite natural, they are the beauty of life.", author: "Swami Vivekananda" },
  { text: "सूरा सोई सराहिये, लड़े मुक्ति के हेत। पुर्जा पुर्जा कट पड़े, तो भी ना छाड़े खेत।।", author: "कबीर साहब" },
  { text: "Know your split by heart so your phone stays in your pocket.", author: "Independence Goal" }
];

const HYPE_QUOTES = [
  "Bhai aaj PR pakka! 🔥",
  "12 April IIM Indore awaits — earn today's rep! 🎓",
  "Push smoothly, zero ego weight, full control 💪",
  "Kabir mode ON: पुर्जा पुर्जा कट पड़े! ⚔️",
  "One clean session closer to peak discipline ✨"
];

const FINISHER_MSGS = [
  "5/5 crushed! Shower, protein, back to IPMAT 📚💪",
  "Session logged cleanly — your future IIM Indore self just fist-bumped you 👊",
  "All exercises complete! Consistency streak leveling up 🔥",
  "Built different today — smooth work across both muscle groups ✓"
];

const DAILY_DARES = [
  "Pause 1 full second at the squeeze on every final rep today.",
  "Keep your phone in your pocket between sets — breathe & focus.",
  "Lower every weight slowly for a calm 2-second eccentric today.",
  "Drink 500 ml extra water within 30 mins of finishing today.",
  "Smile right after completing your hardest set — train your nervous system 🙂"
];

const DEFAULT_SETTINGS = {
  id: "app_settings",
  timeFormat: "24h",
  glassMode: "frosted",
  glassAlpha: 0.34,
  glassBlur: 14,
  favAlpha: 0.34,
  favBlur: 14,
  soundEffects: true,
  lastBackupAt: null,
  quoteIdx: 0
};

const state = {
  calendar: null, training: null, equipment: null, profileSeed: null, profile: null,
  settings: { ...DEFAULT_SETTINGS },
  attendance: [], workouts: [], sets: [], planOverrides: {}, equipmentMeta: {},
  measurements: [], notes: [], photos: [],
  activeTab: "train",
  planMonth: "2027-01",
  chartRange: "full",
  quickWeightDraft: null, comparePct: 50, compareViewMode: "swipe",
  machineSearch: "", machineCategory: "All",
  selectedTrainCode: null,
  cheatSheetMode: false,
  wakeLockActive: false,
  wakeLockSentinel: null,
  beastMode: false,
  seqState: null,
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
  t.textContent = msg; t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove("show"), 2500);
}

async function safeDbPut(store, rec) {
  try { await dbPut(store, rec); return true; }
  catch (err) { console.error(err); showToast(`Save error: ${err.message || "storage full"}`); return false; }
}

function initDynamicScrollGlass() {
  let raf = 0;
  const update = () => {
    raf = 0;
    const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, window.scrollY / maxY));
    document.documentElement.style.setProperty("--glint-pos", `${(14 + pct * 48).toFixed(1)}%`);
  };
  window.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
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
    dbGetAll("notes"), dbGetAll("photos"), dbGet("checkpoint", "seq_draft_v2")
  ]);
  if (prof) state.profile = prof;
  else { state.profile = { id: "main_profile", ...structuredClone(state.profileSeed) }; await safeDbPut("profile", state.profile); }
  state.settings = { ...DEFAULT_SETTINGS, ...(set || {}) };
  state.attendance = att || [];
  state.workouts = wrk || [];

  const day1Seeded = await dbGet("settings", "day1_seeded_v1");
  if (!day1Seeded && state.workouts.length === 0 && state.attendance.length === 0) {
    const day1Workout = {
      id: "wrk_2027_01_01_seed", date: "2027-01-01", sessionCode: "R", durationMode: "regular",
      status: "completed", timeOfDay: "evening", completedSets: 4,
      note: "Day 1 completed (1 Jan 2027)", completedAt: "2027-01-01T18:00:00+05:30"
    };
    const day1Attendance = { date: "2027-01-01", gymConfirmed: true, note: "Day 16/21 confirmed (1 Jan 2027)" };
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
function withMediaVer(path) {
  if (!path || path.startsWith("blob:") || path.startsWith("data:")) return path;
  return `${path}${path.includes("?") ? "&" : "?"}v=${MEDIA_VER}`;
}
function getMachinePhotoSrc(machineId) {
  const m = getMachineObj(machineId);
  if (!m) return "";
  return state.photoUrls.get(`machine_${machineId}`) || withMediaVer(m.full);
}
function getMachineMeta(id) { return { id, familiarity: 0, settings: "", ...(state.equipmentMeta[id] || {}) }; }
function isMachineMastered(machineId) {
  if (!machineId) return true;
  const meta = state.equipmentMeta[machineId];
  const fam = meta?.familiarity;
  if (fam === 3 || fam === 4 || fam === "3" || fam === "4") return true;
  const m = getMachineObj(machineId);
  return Boolean(m && ["Used", "Familiar", "Favourite"].includes(m.experienceTag) && fam !== 0);
}
function getLastSetForMove(moveId, excludeWorkoutId = "") {
  return state.sets.filter((s) => s.moveId === moveId && s.workoutId !== excludeWorkoutId).sort((a, b) => (b.loggedAt || "").localeCompare(a.loggedAt || ""))[0] || null;
}
function getBestSetForMove(moveId, excludeWorkoutId = "") {
  const list = state.sets.filter((s) => s.moveId === moveId && s.workoutId !== excludeWorkoutId);
  if (!list.length) return null;
  return list.sort((a, b) => (Number(b.weight || 0) - Number(a.weight || 0)) || (Number(b.reps || 0) - Number(a.reps || 0)))[0];
}
function predecodeImages(container) {
  if (!container) return;
  container.querySelectorAll("img").forEach((img) => {
    if (img.decode) img.decode().catch(() => {});
  });
}

function getTodayWorkoutCode(todayKey) {
  const todaySlot = getEffectiveSlot(todayKey);
  if (["A", "B", "C", "R"].includes(todaySlot)) return todaySlot;
  if (todaySlot === "L1" || todaySlot === "L2") return "C"; // Uses real Legs & Core machines!
  return getNextStrengthLetter(state.workouts);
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
  applyGlassVars(); safeDbPut("settings", state.settings);
  showToast(`Glass: ${next === "fav" ? "★ My Fav" : next}`);
}

/* ==================== One-Time Unlock (13713) & 4K Asset Preloader ==================== */
function getPrecacheList() {
  const files = [
    "./", "index.html", "manifest.webmanifest",
    withMediaVer("css/tokens.css"), withMediaVer("css/app.css"),
    "js/core.js", "js/storage.js", "js/diagrams.js", "js/wallpaper.js", "js/progress.js", withMediaVer("js/app.js"),
    "data/calendar.json", "data/training.json", "data/equipment.json", "data/profile.seed.json",
    withMediaVer("assets/iim-indore-portrait.png"), "assets/icons/favicon.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png"
  ];
  for (let i = 1; i <= 25; i++) files.push(withMediaVer(`assets/gym/M${String(i).padStart(2, "0")}.jpg`));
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

  const oldKeys = await caches.keys().catch(() => []);
  await Promise.all(oldKeys.filter((k) => k.startsWith("gym2027-") && !k.endsWith("-v9")).map((k) => caches.delete(k)));
  const shellCache = await caches.open("gym2027-shell-v9").catch(() => null);
  const mediaCache = await caches.open("gym2027-media-v9").catch(() => null);
  let done = 0, bytes = 0, failed = [];
  const t0 = performance.now();

  const updateUi = (label) => {
    bar.style.transform = `scaleX(${Math.max(0.03, done / files.length)})`;
    pctEl.textContent = `${Math.round((done / files.length) * 100)}%`;
    mbEl.textContent = `${done} / ${files.length} · ${(bytes / 1048576).toFixed(1)} MB`;
    const elapsed = Math.max(0.1, (performance.now() - t0) / 1000);
    const rate = bytes / elapsed;
    speedEl.textContent = rate > 0 ? `${(rate / 1048576).toFixed(2)} MB/s` : "—";
    etaEl.textContent = done >= files.length ? "4K Ready!" : `~${Math.max(1, Math.ceil((elapsed / Math.max(1, done)) * (files.length - done)))}s`;
    stageEl.textContent = label.split("?")[0];
  };

  const downloadList = async (list) => {
    failed = []; const queue = list.slice();
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const path = queue.shift();
        try {
          const res = await fetch(path, { cache: "reload" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const clone = res.clone();
          bytes += (await res.arrayBuffer()).byteLength;
          const cache = /\.(jpe?g|webp|png|ico)(\?|$)/i.test(path) ? mediaCache : shellCache;
          if (cache) await cache.put(new URL(path, location.href).href, clone).catch(() => {});
        } catch { failed.push(path); }
        done++; updateUi(path.split("/").pop());
      }
    }));
  };

  await downloadList(files);
  if (!failed.length) {
    try { localStorage.setItem(OFFLINE_CACHE_FLAG, "1"); } catch {}
    updateUi("4K Offline Kit Ready ✓");
    setTimeout(() => finishLoader(onDone), 260);
  } else {
    updateUi(`${failed.length} failed — retry or play.`);
    retryBtn.classList.add("show"); contBtn.classList.add("show");
    retryBtn.onclick = async () => {
      retryBtn.classList.remove("show"); contBtn.classList.remove("show");
      done = files.length - failed.length; await downloadList(failed.slice());
      if (!failed.length) { try { localStorage.setItem(OFFLINE_CACHE_FLAG, "1"); } catch {} setTimeout(() => finishLoader(onDone), 260); }
      else { retryBtn.classList.add("show"); contBtn.classList.add("show"); }
    };
    contBtn.onclick = () => finishLoader(onDone);
  }
}

function finishLoader(onDone) {
  const loader = $("#gate-loader");
  loader.classList.add("is-leaving");
  setTimeout(() => { loader.classList.remove("is-active", "is-leaving"); document.documentElement.classList.remove("needs-gate"); onDone?.(); }, 280);
}

function setupPasscodeGate(onUnlocked) {
  const loader = $("#gate-loader"), card = $("#gate-card"), pinStage = $("#gate-pin-stage"), dlStage = $("#gate-dl-stage");
  const input = $("#gate-pin-input"), dots = $$("#gate-dots .gate-dot"), errEl = $("#gate-error");
  document.documentElement.classList.add("needs-gate"); loader.classList.add("is-active");
  pinStage.hidden = false; dlStage.hidden = true;

  const paintDots = () => dots.forEach((d, i) => d.classList.toggle("is-filled", i < input.value.length));
  const submit = async () => {
    if (input.value.trim() === PASSCODE) { errEl.textContent = ""; await setPasscodeUnlocked(); runOfflinePreloader(onUnlocked, false); }
    else { errEl.textContent = "Try code 13713"; input.value = ""; paintDots(); card.classList.remove("is-shake"); void card.offsetWidth; card.classList.add("is-shake"); }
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
  if (!opts.keepScroll) {
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    document.documentElement.style.scrollBehavior = "";
  }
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
    trackWidth = track.clientWidth; trackScrollWidth = track.scrollWidth;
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
    if (instant) { void lens.offsetWidth; requestAnimationFrame(() => lens.classList.remove("is-instant")); }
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
    const rect = track.getBoundingClientRect(), trackX = clientX - rect.left + track.scrollLeft;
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
  if (tab === "train") renderTrain();
  else if (tab === "progress") renderProgressTab($("#view-progress"), state, getProgressCtx());
  else if (tab === "machines") renderMachines();
  else if (tab === "plan") renderPlan();
  else if (tab === "settings") renderSettings();
}

async function stampTodayAttendance(onDone) {
  const todayKey = getTodayKey();
  const exists = state.attendance.find((a) => a.date === todayKey && a.gymConfirmed);
  if (exists) { showToast("Today is already stamped!"); return; }
  if (getDayMeta(todayKey)?.weekday === "Sun") { showToast("Sundays are excluded from the 21-day pass."); return; }
  const rec = { date: todayKey, gymConfirmed: true, note: "Stamped today", updatedAt: new Date().toISOString() };
  await safeDbPut("attendance", rec);
  state.attendance = state.attendance.filter((a) => a.date !== todayKey);
  state.attendance.push(rec);
  launchHeartBurst();
  showToast("Stamped! +1 toward 21-Day Pass");
  onDone?.();
}

function getProgressCtx() {
  return { getTodayKey, getDayMeta, openWorkoutDetailModal, openBodyTapeModal, triggerTransformPhotoUpload, stampTodayAttendance, launchHeartBurst, safeDbPut, dbDelete, showToast };
}

async function toggleWakeLock() {
  if (!navigator.wakeLock) { showToast("Screen stays awake via phone settings"); return; }
  if (state.wakeLockActive) {
    state.wakeLockActive = false;
    try { await state.wakeLockSentinel?.release(); } catch {}
    state.wakeLockSentinel = null;
    showToast("Screen auto-sleep restored");
    renderTrain();
    return;
  }
  try {
    state.wakeLockSentinel = await navigator.wakeLock.request("screen");
    state.wakeLockActive = true;
    showToast("Screen stays Awake during sets ☀");
  } catch {
    state.wakeLockActive = false;
    showToast("Wake lock blocked by browser");
  }
  renderTrain();
}

/* ==================== TAB 1 (DEFAULT): TRAIN TODAY (Hero + 2-Muscle Workout Sequence) ==================== */
function getSequenceItemsForCode(code, todayKey) {
  const tmpl = state.training.templates[code] || state.training.templates.A;
  const activeMonth = (todayKey >= "2027-01-01" && todayKey <= "2027-04-30") ? todayKey.slice(0, 7) : null;
  const unlocks = activeMonth ? (state.training.monthlyUnlocks?.[activeMonth] || []) : [];
  const activeWorkoutId = `seq_${todayKey}_${code}`;

  return tmpl.slots.map((baseMoveId, idx) => {
    const unlock = unlocks.find((u) => u.placedInCode === code && u.slotIdx === idx && !isMachineMastered(u.machineId));
    const moveId = unlock ? unlock.moveId : baseMoveId;
    const move = state.training.movements[moveId];
    const last = getLastSetForMove(moveId, activeWorkoutId);
    const best = getBestSetForMove(moveId, activeWorkoutId);
    return {
      key: `${code}_${idx}_${baseMoveId}`,
      step: String(idx + 1).padStart(2, "0"),
      moveId, baseMoveId, unlockInfo: unlock || null,
      title: move?.name || moveId,
      target: move?.unloadedDefault ? `${move?.repsText || "10 min"}` : `${tmpl.defaultSets || 3} sets × ${move?.repsText || "8–12"}`,
      machineId: move?.machineId || null,
      bodyweight: Boolean(move?.unloadedDefault),
      lastSet: last,
      bestSet: best,
      defaultWeight: last?.weight != null ? Number(last.weight) : (move?.unloadedDefault ? 0 : 10),
      defaultReps: last?.reps != null ? Number(last.reps) : (move?.repMin || 10)
    };
  });
}

function getGymRankTitle(dayNum, knownCount, doneWorkoutsCount) {
  const xp = doneWorkoutsCount * 100 + knownCount * 35 + dayNum * 10;
  if (xp >= 2200) return { title: "Indore Spartan 🏆", nextXp: 3500, xp };
  if (xp >= 1400) return { title: "Machine Whisperer ⚡", nextXp: 2200, xp };
  if (xp >= 900) return { title: "Momentum Builder 🔥", nextXp: 1400, xp };
  if (xp >= 500) return { title: "Iron Explorer 🧱", nextXp: 900, xp };
  return { title: "Rookie Lifter 🌱", nextXp: 500, xp };
}

function openRankEasterModal(cycle, knownCount, totalMachines) {
  const doneCount = state.workouts.filter((w) => w.status === "completed").length;
  const rk = getGymRankTitle(cycle.dayNumber, knownCount, doneCount);
  const pct = Math.min(100, Math.round((rk.xp / rk.nextXp) * 100));
  const randomDare = () => DAILY_DARES[Math.floor(Math.random() * DAILY_DARES.length)];
  openModal(`
    <div class="modal-head"><div><div class="kicker gold">Secret Gym Card</div><h3>${rk.title}</h3></div><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small" style="margin-bottom:8px;">Day <strong>${cycle.dayNumber}/181</strong> · <strong>${knownCount}/${totalMachines}</strong> Machines Known · <strong>${doneCount}</strong> Sessions Logged</p>
    <div class="pbar-track"><div class="pbar-fill emerald" style="width:${Math.max(10, pct)}%"></div></div>
    <div class="cheat-box" style="margin-top:12px;">
      <div class="kicker orange" style="margin-bottom:4px;">Today's Bonus Gym Dare</div>
      <div id="dare-text" style="font-size:14px;font-weight:720;">${escapeHtml(randomDare())}</div>
    </div>
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary btn-sm" id="dare-spin">🎲 Spin New Dare</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#dare-spin").onclick = () => {
      sh.querySelector("#dare-text").textContent = randomDare();
      playChime("egg");
    };
  });
}

function ensureTodaySeqDraft(todayKey, code) {
  if (!state.seqState || state.seqState.date !== todayKey || !state.seqState.draftsByCode) {
    const legacyCode = state.seqState?.date === todayKey ? state.seqState.code : null;
    const drafts = legacyCode ? { [legacyCode]: { overrides: state.seqState.overrides || {}, values: state.seqState.values || {}, doneKeys: state.seqState.doneKeys || [], prKeys: [] } } : {};
    state.seqState = { id: "seq_draft_v2", date: todayKey, draftsByCode: drafts };
  }
  if (!state.seqState.draftsByCode[code]) {
    state.seqState.draftsByCode[code] = { overrides: {}, values: {}, doneKeys: [], prKeys: [] };
  }
  return state.seqState.draftsByCode[code];
}

function renderTrain() {
  const root = $("#view-train");
  const todayKey = getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const cd = getExamCountdownParts(Date.now());
  const quote = QUOTES[(state.settings.quoteIdx || 0) % QUOTES.length];
  const scheduledCode = getTodayWorkoutCode(todayKey);
  const code = state.selectedTrainCode || scheduledCode;
  const items = getSequenceItemsForCode(code, todayKey);
  const todayDoneAlready = state.workouts.some((w) => w.date === todayKey && w.status === "completed");
  const knownMachinesCount = state.equipment.machines.filter((m) => isMachineMastered(m.id)).length;

  const draft = ensureTodaySeqDraft(todayKey, code);
  const doneSet = new Set(draft.doneKeys || []);
  const prSet = new Set(draft.prKeys || []);
  const doneCount = items.filter((it) => doneSet.has(it.key)).length;
  const pct = Math.round((doneCount / Math.max(1, items.length)) * 100);
  const allDone = doneCount === items.length;
  const finisherMsg = FINISHER_MSGS[cycle.dayNumber % FINISHER_MSGS.length];

  const splitButtons = [
    { code: "A", name: "Chest & Triceps", sub: "Day 1" },
    { code: "B", name: "Back & Biceps", sub: "Day 2" },
    { code: "C", name: "Legs & Core", sub: "Day 3" },
    { code: "R", name: "Shoulders & Forearms", sub: "Day 4" }
  ];

  root.innerHTML = `
    <!-- Clean Concise Top Hero -->
    <div class="today-hero">
      <div>
        <div class="today-hero-top">
          <div class="live-clock-row">
            <span class="dot-pulse" aria-hidden="true"></span>
            <span>LIVE NOW · <span id="today-live-clock" class="tabular">${formatLiveWatch()}</span></span>
          </div>
          <button type="button" class="badge orange tabular hero-rank-btn" id="hero-rank-egg" title="Tap for Gym Rank & Dare">Day ${cycle.dayNumber} ✦</button>
        </div>
        <h1 class="hero-greet">Hey Shub, ready? <button type="button" class="hero-heart-btn" id="hero-heart-egg" aria-label="Sparkle heart">♥</button></h1>
        <p class="hero-sub">${escapeHtml(quote.text)} — <em>${escapeHtml(quote.author)}</em></p>
      </div>
      <div class="live-countdown" id="cd-indore-egg" role="button" tabindex="0" aria-label="Countdown to IIM Indore exam">
        <div class="cd-grid">
          <div class="cd-unit"><div class="num" data-cd-d>${cd.days}</div><div class="lbl">DAYS</div></div>
          <div class="cd-unit"><div class="num" data-cd-h>${String(cd.hours).padStart(2, "0")}</div><div class="lbl">HRS</div></div>
          <div class="cd-unit"><div class="num" data-cd-m>${String(cd.mins).padStart(2, "0")}</div><div class="lbl">MIN</div></div>
          <div class="cd-unit"><div class="num" data-cd-s>${String(cd.secs).padStart(2, "0")}</div><div class="lbl">SEC</div></div>
        </div>
        <div class="cd-caption">BEFORE 12 APRIL 2027 · IIM INDORE</div>
      </div>
    </div>

    <!-- Today's 2-Muscle Gym Selector (All 4 visible in 2x2 grid — ZERO scroll reset!) -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="kicker orange" style="margin:0;">Today's Gym · ${todayDoneAlready ? "Done ✓ (Switch freely)" : "2 Muscles / Day"}</div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="pill-btn ${state.wakeLockActive ? "is-raw" : ""}" id="tr-wake-toggle" title="Keep phone awake in gym">${state.wakeLockActive ? "☀ Awake ON" : "☀ Awake"}</button>
          <button type="button" class="pill-btn ${state.cheatSheetMode ? "is-raw" : ""}" id="tr-cheat-toggle">${state.cheatSheetMode ? "Full Cards" : "🧠 Pocket Mode"}</button>
          <span class="badge ${allDone ? "emerald" : "orange"} tabular" id="tr-count-badge">${doneCount} / ${items.length} Done</span>
        </div>
      </div>
      <h2 style="margin:6px 0 4px;">${escapeHtml(getSessionTitle(code))}</h2>
      <div class="pbar-track"><div class="pbar-fill ${allDone ? "emerald" : ""}" id="tr-prog-bar" style="width:${Math.max(4, pct)}%"></div></div>

      <div class="train-split-grid" role="group" aria-label="2-muscle workout selector">
        ${splitButtons.map((s) => `
          <button type="button" class="split-btn ${code === s.code ? "is-active" : ""}" data-tr-code="${s.code}">
            <span class="sb-name">${escapeHtml(s.name)}</span>
            <span class="sb-sub">${s.sub}${scheduledCode === s.code ? " · Today" : ""}</span>
          </button>`).join("")}
      </div>
    </div>

    <div id="tr-complete-banner">
      ${allDone ? `
        <div class="card panel-solid" style="border-color:rgba(52,211,153,0.65);background:rgba(16,40,30,0.72);">
          <h3 style="color:var(--meadow-emerald);">✓ Workout Complete!</h3>
          <p class="small" style="margin:4px 0 10px;">${escapeHtml(finisherMsg)}</p>
          <div class="btn-row">
            <button type="button" class="btn btn-sky btn-sm" id="tr-stamp-att">✓ Stamp Attendance (+1)</button>
            <button type="button" class="btn btn-emerald btn-sm" id="tr-reset-seq">New Sequence</button>
          </div>
        </div>` : ""}
    </div>

    ${state.cheatSheetMode ? `
      <div class="card panel-solid">
        <div class="kicker gold">Pocket Cheat Sheet (Put Phone Away!)</div>
        <div style="display:grid;gap:8px;margin:10px 0 14px;">
          ${items.map((it) => {
            const effId = draft.overrides[it.key] || it.moveId;
            const mv = state.training.movements[effId];
            return `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(14,9,12,0.56);border:1px solid rgba(255,240,224,0.12);"><span><strong>${it.step}. ${escapeHtml(mv?.name || it.title)}</strong> ${mv?.machineId ? `<span class="badge orange">${mv.machineId}</span>` : ""}</span><span class="small">${escapeHtml(it.target)}</span></div>`;
          }).join("")}
        </div>
        <button type="button" class="btn btn-primary btn-block" id="tr-finish-pocket">✓ Finish Whole Workout</button>
      </div>
    ` : `
      <div class="seq-list">
        ${items.map((it) => {
          const effMoveId = draft.overrides[it.key] || it.moveId;
          const moveObj = state.training.movements[effMoveId];
          const mId = moveObj?.machineId || null;
          const photoUrl = mId ? getMachinePhotoSrc(mId) : "";
          const activeLast = getLastSetForMove(effMoveId, `seq_${todayKey}_${code}`);
          const defW = activeLast?.weight != null ? Number(activeLast.weight) : it.defaultWeight;
          const defR = activeLast?.reps != null ? Number(activeLast.reps) : it.defaultReps;
          const val = draft.values[it.key] || { weight: defW, reps: defR };
          const isDone = doneSet.has(it.key);
          const isPr = prSet.has(it.key);
          const area = getMoveMuscleGroup(effMoveId).primary;
          const isUnlockActive = Boolean(it.unlockInfo && !draft.overrides[it.key]);
          const isShoulderCare = ["M14", "M21", "M22"].includes(mId || "");
          const isTreadmill = effMoveId === "treadmill_10m";
          const mNote = mId ? (getMachineMeta(mId).settings || "").trim() : "";
          const visual = photoUrl
            ? `<img src="${photoUrl}" alt="${escapeHtml(moveObj?.name || it.title)}" />`
            : getMovementDiagramSvg(moveObj?.diagram || "glute_bridge");

          return `
            <div class="seq-card ${isDone ? "is-done" : ""} ${isUnlockActive ? "is-new-unlock" : ""}" data-seq-card="${it.key}">
              <div class="seq-media" ${photoUrl ? `data-zoom-img="${photoUrl}" data-zoom-title="${escapeHtml(moveObj?.name || it.title)}"` : ""}>
                ${visual}
                <span class="seq-step-badge">Step ${it.step}${mId ? ` · ${mId}` : ""}</span>
                <span class="seq-station-badge">${escapeHtml(area)}</span>
              </div>
              <div class="seq-body">
                ${isUnlockActive ? `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                    <span class="unlock-pill">🆕 ${escapeHtml(it.unlockInfo.note)}</span>
                    <div style="display:flex;gap:4px;">
                      <button type="button" class="pill-btn" data-fam-swap="${it.key}" data-fam-id="${it.unlockInfo.familiarMoveId}">⇄ Use Familiar</button>
                      <button type="button" class="pill-btn" style="border-color:rgba(52,211,153,0.5);color:#a7f3d0;" data-master-id="${it.unlockInfo.machineId}">✓ Mastered</button>
                    </div>
                  </div>` : ""}

                <div class="seq-head">
                  <div>
                    <h3 style="font-size:17px;">${escapeHtml(moveObj?.name || it.title)}</h3>
                    <div class="small">${escapeHtml(it.target)} · ${escapeHtml(moveObj?.keyCue || "Move smoothly.")}</div>
                    <div style="display:flex;flex-wrap:wrap;gap:5px;">
                      ${activeLast ? `<span class="last-lift-chip">Last: ${activeLast.weight} kg × ${activeLast.reps}</span>` : ""}
                      ${activeLast && !moveObj?.unloadedDefault && Number(activeLast.reps) >= Number(moveObj?.repMax || 10) && !isPr ? `<span class="last-lift-chip" style="border-color:rgba(52,211,153,0.45);color:#a7f3d0;">💡 Ready +2.5 kg?</span>` : ""}
                      ${isPr ? `<span class="last-lift-chip is-pr">🏆 NEW PR!</span>` : ""}
                      ${isTreadmill ? `<span class="last-lift-chip" style="color:#fde68a;">🏃 10 min Max Cap</span>` : ""}
                      ${isShoulderCare ? `<span class="last-lift-chip" style="color:#bae6fd;">🛡 Shoulder-safe depth</span>` : ""}
                      ${mId ? `<button type="button" class="last-lift-chip" style="cursor:pointer;font-family:inherit;" data-mach-note="${mId}">${mNote ? `🪑 ${escapeHtml(mNote)}` : "🪑 Setup / Pin"}</button>` : ""}
                    </div>
                  </div>
                  <button type="button" class="pill-btn" data-swap-key="${it.key}" data-move-id="${effMoveId}">Busy?</button>
                </div>

                ${!it.bodyweight && !moveObj?.unloadedDefault ? `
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
    `}
  `;

  predecodeImages(root);

  $("#hero-rank-egg")?.addEventListener("click", () => { playChime("egg"); openRankEasterModal(cycle, knownMachinesCount, state.equipment.machines.length || 25); });
  $("#hero-heart-egg")?.addEventListener("click", () => {
    playChime("egg");
    launchHeartBurst();
    showToast(HYPE_QUOTES[Math.floor(Math.random() * HYPE_QUOTES.length)]);
  });
  $("#cd-indore-egg")?.addEventListener("click", () => {
    playChime("egg");
    launchConfettiBurst();
    showToast(`${cd.days} days to 12 Apr · Sweat now, shine at IIM Indore 🎓`);
  });

  $("#tr-wake-toggle")?.addEventListener("click", toggleWakeLock);
  $("#tr-cheat-toggle").onclick = () => { state.cheatSheetMode = !state.cheatSheetMode; renderTrain(); };
  $$("[data-tr-code]").forEach((b) => { b.onclick = () => { state.selectedTrainCode = b.dataset.trCode; renderTrain(); }; });

  const completeAll = async (opts = {}) => {
    const wRec = {
      id: `seq_${todayKey}_${code}`, date: todayKey, sessionCode: code, durationMode: "regular",
      status: "completed", timeOfDay: getAutoTimeOfDay(), completedSets: items.length,
      note: `${getSessionTitle(code)} completed`, completedAt: new Date().toISOString()
    };
    await safeDbPut("workouts", wRec);
    state.workouts = state.workouts.filter((w) => w.id !== wRec.id);
    state.workouts.push(wRec);
    if (!opts.silent) {
      playChime("pr");
      launchConfettiBurst();
    }
    launchHeartBurst();
    showToast("Workout Done! Logged cleanly 🎉");
  };

  $("#tr-finish-pocket")?.addEventListener("click", async () => {
    draft.doneKeys = items.map((i) => i.key);
    await safeDbPut("checkpoint", state.seqState);
    await completeAll();
    renderTrain();
  });

  const bindBannerActions = () => {
    $("#tr-stamp-att")?.addEventListener("click", () => stampTodayAttendance());
    $("#tr-reset-seq")?.addEventListener("click", async () => {
      state.seqState.draftsByCode[code] = { overrides: {}, values: {}, doneKeys: [], prKeys: [] };
      await safeDbPut("checkpoint", state.seqState); renderTrain();
    });
  };
  bindBannerActions();

  $$("[data-zoom-img]").forEach((el) => {
    el.onclick = () => openModal(`<div class="modal-head"><h3>${escapeHtml(el.dataset.zoomTitle)} · 4K</h3><button type="button" class="icon-btn" id="m-close">×</button></div><img src="${el.dataset.zoomImg}" style="width:100%;max-height:76dvh;object-fit:contain;border-radius:16px;"/>`, (sh) => { sh.querySelector("#m-close").onclick = closeModal; });
  });
  $$("[data-mach-note]").forEach((btn) => { btn.onclick = () => openMachineModal(btn.dataset.machNote); });
  $$("[data-fam-swap]").forEach((btn) => {
    btn.onclick = () => {
      draft.overrides[btn.dataset.famSwap] = btn.dataset.famId;
      safeDbPut("checkpoint", state.seqState);
      showToast(`Switched to familiar ${state.training.movements[btn.dataset.famId]?.name || ""}`);
      renderTrain();
    };
  });
  $$("[data-master-id]").forEach((btn) => {
    btn.onclick = async () => {
      const mId = btn.dataset.masterId;
      const upd = { ...getMachineMeta(mId), id: mId, familiarity: 4 };
      state.equipmentMeta[mId] = upd;
      await safeDbPut("equipmentMeta", upd);
      playChime("done");
      showToast(`${mId} marked Mastered! ✓`);
      renderTrain();
    };
  });
  $$("[data-sq]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.sq, f = btn.dataset.f, d = Number(btn.dataset.d);
      const item = items.find((x) => x.key === k);
      const effMoveId = draft.overrides[k] || item?.moveId;
      const activeLast = getLastSetForMove(effMoveId, `seq_${todayKey}_${code}`);
      const cur = draft.values[k] || {
        weight: activeLast?.weight != null ? Number(activeLast.weight) : (item?.defaultWeight || 0),
        reps: activeLast?.reps != null ? Number(activeLast.reps) : (item?.defaultReps || 10)
      };
      cur[f] = Math.max(0, Number((cur[f] + d).toFixed(1)));
      draft.values[k] = cur;
      const disp = document.querySelector(`[data-sq-disp="${k}:${f}"]`);
      if (disp) disp.textContent = f === "weight" ? `${cur[f]} kg` : `${cur[f]} reps`;
      if (navigator.vibrate) try { navigator.vibrate(4); } catch {}
      safeDbPut("checkpoint", state.seqState);
    };
  });
  $$("[data-swap-key]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.swapKey, activeIds = items.map((x) => draft.overrides[x.key] || x.moveId);
      const sub = getSafeBusySubstitute(btn.dataset.moveId, state.training, activeIds);
      draft.overrides[k] = sub.moveId;
      safeDbPut("checkpoint", state.seqState); showToast(`Swapped to ${sub.name}`); renderTrain();
    };
  });
  $$("[data-done-key]").forEach((btn) => {
    btn.onclick = async () => {
      const k = btn.dataset.doneKey, moveId = btn.dataset.moveId, machId = btn.dataset.machId || null;
      const doneArr = new Set(draft.doneKeys || []);
      const prArr = new Set(draft.prKeys || []);
      const cardEl = document.querySelector(`[data-seq-card="${k}"]`);
      const wasDone = doneArr.has(k);
      const deterministicSetId = `set_${todayKey}_${code}_${k}`;

      if (wasDone) {
        doneArr.delete(k); prArr.delete(k);
        draft.doneKeys = Array.from(doneArr);
        draft.prKeys = Array.from(prArr);
        state.sets = state.sets.filter((s) => s.id !== deterministicSetId);
        await dbDelete("sets", deterministicSetId).catch(() => {});
        cardEl?.classList.remove("is-done"); btn.textContent = "✓ Mark Done";
      } else {
        doneArr.add(k); draft.doneKeys = Array.from(doneArr);
        cardEl?.classList.add("is-done"); btn.textContent = "✓ Completed (Tap to undo)";
        const item = items.find((x) => x.key === k);
        const workoutId = `seq_${todayKey}_${code}`;
        const activeLast = getLastSetForMove(moveId, workoutId);
        const prevBest = getBestSetForMove(moveId, workoutId);
        const val = draft.values[k] || {
          weight: activeLast?.weight != null ? Number(activeLast.weight) : (item?.defaultWeight || 0),
          reps: activeLast?.reps != null ? Number(activeLast.reps) : (item?.defaultReps || 10)
        };
        let beatPr = false;
        if (!item?.bodyweight) {
          if (prevBest && (val.weight > Number(prevBest.weight || 0) || (val.weight === Number(prevBest.weight || 0) && val.reps > Number(prevBest.reps || 0)))) {
            beatPr = true;
            prArr.add(k);
            draft.prKeys = Array.from(prArr);
          }
          const setRec = {
            id: deterministicSetId, workoutId, date: todayKey, moveId,
            moveName: state.training.movements[moveId]?.name || item?.title || moveId,
            machineId: machId, setNum: 1, weight: val.weight, reps: val.reps, rir: 2,
            formControlled: true, loggedAt: new Date().toISOString()
          };
          await safeDbPut("sets", setRec);
          state.sets = state.sets.filter((s) => s.id !== deterministicSetId);
          state.sets.push(setRec);
        }
        if (beatPr) {
          playChime("pr");
          launchConfettiBurst();
          showToast(`🏆 NEW PR! ${state.training.movements[moveId]?.name || "Lift"} (${val.weight} kg × ${val.reps})`);
        } else {
          playChime("done");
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
        await completeAll({ silent: beatPr });
        if (banner) {
          banner.innerHTML = `<div class="card panel-solid" style="border-color:rgba(52,211,153,0.65);background:rgba(16,40,30,0.72);"><h3 style="color:var(--meadow-emerald);">✓ Workout Complete!</h3><p class="small" style="margin:4px 0 10px;">${escapeHtml(finisherMsg)}</p><div class="btn-row"><button type="button" class="btn btn-sky btn-sm" id="tr-stamp-att">✓ Stamp Attendance (+1)</button><button type="button" class="btn btn-emerald btn-sm" id="tr-reset-seq">New Sequence</button></div></div>`;
          bindBannerActions();
        }
      } else if (!isComplete && banner) { banner.innerHTML = ""; }
      if (draft.prKeys?.includes(k)) renderTrain();
    };
  });
}

/* ==================== TAB 3: MACHINES (Full-Bleed 3:4 Portrait 4K App-Store Cards) ==================== */
function renderMachineCardsHtml() {
  const q = state.machineSearch.trim().toLowerCase();
  const list = state.equipment.machines.filter((m) => (state.machineCategory === "All" || m.category === state.machineCategory) && (!q || `${m.id} ${m.name} ${m.trainedArea}`.toLowerCase().includes(q)));
  return list.map((m) => {
    const known = isMachineMastered(m.id);
    return `
      <button type="button" class="machine-card" data-open-machine="${m.id}">
        <img src="${getMachinePhotoSrc(m.id)}" alt="${escapeHtml(m.name)}" />
        <span class="seq-step-badge">${m.id}</span>
        ${known ? `<span class="seq-station-badge" style="color:var(--meadow-emerald);">✓ Known</span>` : `<span class="seq-station-badge">New</span>`}
        <div class="machine-card-scrim">
          <div class="machine-card-title">${escapeHtml(m.name)}</div>
          <div class="machine-card-sub">${escapeHtml(m.category)} · ${escapeHtml(m.trainedArea)}</div>
        </div>
      </button>`;
  }).join("");
}

function renderMachines() {
  const root = $("#view-machines");
  const cats = ["All", ...state.equipment.categories];
  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Gym Machines · M01–M25 (4K UHD)</div>
      <input id="eq-search" class="input" placeholder="Search chest, leg, cable, M15…" value="${escapeHtml(state.machineSearch)}" />
      <div class="chip-row" style="margin-top:10px;margin-bottom:0;">
        ${cats.map((c) => `<button type="button" class="chip ${state.machineCategory === c ? "is-active" : ""}" data-eq-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join("")}
      </div>
    </div>
    <div class="machine-grid" id="eq-grid-list">${renderMachineCardsHtml()}</div>
  `;
  const bindCards = () => {
    $$("[data-open-machine]").forEach((b) => { b.onclick = () => openMachineModal(b.dataset.openMachine); });
    predecodeImages(root);
  };
  bindCards();
  $("#eq-search").oninput = (e) => { state.machineSearch = e.target.value; $("#eq-grid-list").innerHTML = renderMachineCardsHtml(); bindCards(); };
  $$("[data-eq-cat]").forEach((b) => { b.onclick = () => { state.machineCategory = b.dataset.eqCat; renderMachines(); }; });
}

function openMachineModal(id) {
  const m = getMachineObj(id); if (!m) return;
  const meta = getMachineMeta(id), fullSrc = getMachinePhotoSrc(id);
  const lastOnMachine = state.sets.filter((s) => s.machineId === id).sort((a, b) => (b.loggedAt || "").localeCompare(a.loggedAt || ""))[0] || null;
  openModal(`
    <div class="modal-head"><div><div class="kicker orange">${m.id} · ${escapeHtml(m.category)}</div><h3>${escapeHtml(m.name)}</h3></div><button type="button" class="icon-btn" id="m-close">×</button></div>
    <img src="${fullSrc}" alt="${escapeHtml(m.name)}" style="width:100%;max-height:58dvh;object-fit:contain;background:#120b0e;border-radius:16px;margin-bottom:10px;" />
    <p class="small" style="margin-bottom:8px;"><strong>Setup tip:</strong> ${escapeHtml(m.setupAction)}</p>
    ${lastOnMachine ? `<p class="small" style="color:#fde68a;margin-bottom:8px;"><strong>Last logged:</strong> ${lastOnMachine.weight ?? "BW"} kg × ${lastOnMachine.reps} reps (${formatShortDate(lastOnMachine.date)})</p>` : ""}
    <div class="toggle-row"><span><strong>I know this machine cleanly ✓</strong></span><label class="switch"><input type="checkbox" id="eq-known" ${isMachineMastered(id) ? "checked" : ""}><span class="switch-slider"></span></label></div>
    <label class="field-label" for="eq-seat" style="margin-top:8px;">Saved Pin / Weight Note</label>
    <input id="eq-seat" class="input" value="${escapeHtml(meta.settings || "")}" placeholder="e.g. Seat 4 · 15 kg" />
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="eq-save">Save</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#eq-save").onclick = async () => {
      const fam = sh.querySelector("#eq-known").checked ? 4 : 0;
      const upd = { ...meta, id, familiarity: fam, settings: sh.querySelector("#eq-seat").value.trim() };
      state.equipmentMeta[id] = upd; await safeDbPut("equipmentMeta", upd);
      closeModal(); showToast(`${id} saved`); renderTab(state.activeTab);
    };
  });
}

/* ==================== TAB 4: PLAN (Hero -> Primary -> Secondary) ==================== */
function renderPlan() {
  const root = $("#view-plan");
  const todayKey = getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const doneByDate = new Map();
  for (const w of state.workouts) if (!doneByDate.has(w.date) || w.status === "completed") doneByDate.set(w.date, w);

  const todayMeta = getDayMeta(todayKey) || state.calendar.days[0];
  const weekDays = state.calendar.days.filter((d) => d.weekId === todayMeta.weekId);
  const wkDoneCount = weekDays.filter((d) => doneByDate.get(d.date)?.status === "completed").length;
  const wkTarget = todayMeta.phase === 3 ? (todayMeta.flexWeekTarget || 3) : Math.max(1, weekDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length);

  const months = [
    { key: "2027-01", short: "Jan" }, { key: "2027-02", short: "Feb" },
    { key: "2027-03", short: "Mar" }, { key: "2027-04", short: "Apr" },
    { key: "2027-05", short: "May" }, { key: "2027-06", short: "Jun" }
  ];
  const activeMonth = state.planMonth || "2027-01";
  const mDays = state.calendar.days.filter((d) => d.month === activeMonth);
  const firstDow = new Date(Date.UTC(Number(activeMonth.slice(0, 4)), Number(activeMonth.slice(5, 7)) - 1, 1)).getUTCDay();
  const leadingBlanks = (firstDow + 6) % 7;
  const mUnlocks = state.training.monthlyUnlocks?.[activeMonth] || [];

  const shortTag = (s) => s === "R" ? "Shld+Arm" : (s === "L1" || s === "L2" || s === "C" ? "Legs" : (s === "REST" ? "Rest" : (s === "A" ? "Chest+Tri" : (s === "B" ? "Back+Bi" : "Flex"))));

  root.innerHTML = `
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

    <div class="card panel-solid">
      <div class="kicker orange">Primary · Monthly Calendar</div>
      <div class="chip-row" style="margin-bottom:4px;">
        ${months.map((m) => `<button type="button" class="chip ${activeMonth === m.key ? "is-active" : ""}" data-pm="${m.key}">${m.short}</button>`).join("")}
      </div>
      <div class="cal-dow-row"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
      <div class="cal-grid">
        ${Array.from({ length: leadingBlanks }, () => `<div class="cal-cell is-empty"></div>`).join("")}
        ${mDays.map((d) => {
          const slot = getEffectiveSlot(d.date), done = doneByDate.get(d.date)?.status === "completed";
          const cls = done ? "is-done slot-done" : (slot === "R" ? "slot-cardio" : (["A","B","C","L1","L2"].includes(slot) ? "slot-lift" : "slot-rest"));
          return `<button type="button" class="cal-cell ${cls} ${d.date === todayKey ? "is-today" : ""}" data-edit-day="${d.date}"><span class="cn">${Number(d.date.slice(8))}</span><span class="cd"></span></button>`;
        }).join("")}
      </div>
      ${mUnlocks.length ? `
        <div class="cheat-box">
          <div class="kicker gold" style="margin-bottom:4px;">${months.find((x)=>x.key===activeMonth)?.short} · 3 New Machine Unlocks (Swap Built-in)</div>
          <div class="small" style="display:grid;gap:3px;">
            ${mUnlocks.map((u) => `<div>${isMachineMastered(u.machineId) ? "✓" : "🆕"} <strong>${u.machineId} ${escapeHtml(u.moveName)}</strong> <span style="color:var(--text-muted);">(swap: ${escapeHtml(u.familiarName)})</span></div>`).join("")}
          </div>
        </div>
      ` : `<div class="cheat-box"><div class="small" style="color:var(--meadow-emerald);">✓ Independence Phase: All 25 machines mastered — train your 2-muscle split freely.</div></div>`}
    </div>

    <div class="card panel-solid">
      <div class="kicker sky">Secondary · 6-Month Split &amp; Mastery</div>
      <div class="phase-roadmap">
        <div class="phase-tile ${cycle.phase <= 1 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--accent-bright);">Phase 1 · 1–10 Jan</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">Familiar Foundation &amp; 21-Pass</div>
          <div class="small">Finish 21-day attendance streak cleanly (16/21 done).</div>
        </div>
        <div class="phase-tile ${cycle.phase === 2 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--marigold);">Phase 2 · 11 Jan–28 Feb</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">2-Muscle Split + 3 Unlocks/mo</div>
          <div class="small">Chest+Tri · Back+Bi · Legs+Core · Shoulders+Forearms.</div>
        </div>
        <div class="phase-tile ${cycle.phase === 3 ? "is-now" : ""}">
          <div class="small" style="font-weight:800;color:var(--sky-cyan);">Phase 3 · 1 Mar–30 Jun</div>
          <div style="font-size:13.5px;font-weight:750;margin-top:2px;">Independent Gym Mastery</div>
          <div class="small">All 25 stations unlocked by Apr; phone stays in pocket.</div>
        </div>
      </div>
    </div>
  `;

  $$("[data-pm]").forEach((b) => { b.onclick = () => { state.planMonth = b.dataset.pm; renderPlan(); }; });
  $$("[data-edit-day]").forEach((b) => { b.onclick = () => openDayPlanModal(b.dataset.editDay); });
}

function openDayPlanModal(dateKey) {
  const meta = getDayMeta(dateKey);
  const curSlot = getEffectiveSlot(dateKey);
  const warnings = checkSchedulingConflicts(dateKey, curSlot, state.workouts, state.planOverrides);
  const done = state.workouts.some((w) => w.date === dateKey && w.status === "completed");
  const tags = [
    meta?.m15TrialOpportunity ? '<span class="badge gold">🎯 M15 Dip Trial Window</span>' : "",
    meta?.monthlyCheckIn ? '<span class="badge sky">📏 Monthly Body Check-in</span>' : (meta?.weeklyCheckIn ? '<span class="badge orange">⚖ Sunday Weigh-in</span>' : "")
  ].filter(Boolean).join(" ");
  const slots = [
    ["A", "Chest & Triceps"],
    ["B", "Back & Biceps"],
    ["C", "Legs & Core"],
    ["R", "Shoulders & Forearms"],
    ["REST", "Rest Day"]
  ];
  openModal(`
    <div class="modal-head"><h3>${formatLongDate(dateKey)}</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small" style="margin-bottom:8px;">Current: <strong>${escapeHtml(getSessionTitle(curSlot))}</strong> ${done ? '<span class="badge emerald">✓ Done</span>' : ""}</p>
    ${tags ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${tags}</div>` : ""}
    ${warnings.length ? `<div class="small" style="color:var(--marigold);margin-bottom:8px;">⚠ ${escapeHtml(warnings[0])}</div>` : ""}
    <select id="plan-slot-sel" class="input">
      ${slots.map(([c, l]) => `<option value="${c}" ${curSlot === c || (c === "C" && (curSlot === "L1" || curSlot === "L2")) ? "selected" : ""}>${escapeHtml(l)}</option>`).join("")}
    </select>
    <div class="btn-row" style="margin-top:12px;">
      <button type="button" class="btn btn-primary" id="plan-save-btn">Save</button>
      <button type="button" class="btn btn-sky" id="plan-go-train">Open in Train →</button>
    </div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#plan-save-btn").onclick = async () => {
      const val = sh.querySelector("#plan-slot-sel").value;
      const rec = { date: dateKey, slot: val, status: "planned", updatedAt: new Date().toISOString() };
      state.planOverrides[dateKey] = rec; await safeDbPut("planOverrides", rec);
      closeModal(); showToast("Updated!"); renderPlan();
    };
    sh.querySelector("#plan-go-train").onclick = () => {
      const val = sh.querySelector("#plan-slot-sel").value;
      state.selectedTrainCode = val === "REST" ? "A" : val;
      closeModal(); switchTab("train");
    };
  });
}

/* ==================== TAB 5 (LAST): SETTINGS (Look, Glass & Backup) ==================== */
function renderSettings() {
  const root = $("#view-settings"), s = state.settings, todayKey = getTodayKey();
  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Glass &amp; Display</div>
      <div class="chip-row" style="margin-bottom:8px;">
        ${[["frosted","Frosted"],["clear","Glass"],["raw","Clear"],["dynamic","Dynamic"],["fav","★ My Fav"]].map(([k,l]) => `<button type="button" class="chip ${s.glassMode===k?"is-active":""}" data-gmode="${k}">${l}</button>`).join("")}
      </div>
      <div class="field-grid-2">
        <div><label class="field-label" for="hm-opacity">Opacity (<span id="hm-op-val">${Math.round(s.glassAlpha * 100)}</span>%)</label><input id="hm-opacity" type="range" min="10" max="85" value="${Math.round(s.glassAlpha * 100)}" style="width:100%;accent-color:var(--accent-bright);" /></div>
        <div><label class="field-label" for="hm-blur">Blur (<span id="hm-bl-val">${s.glassBlur}</span>px)</label><input id="hm-blur" type="range" min="0" max="24" value="${s.glassBlur}" style="width:100%;accent-color:var(--accent-bright);" /></div>
      </div>
      <div class="toggle-row" style="margin-top:6px;"><span>24-hour clock</span><label class="switch"><input type="checkbox" id="hm-24h" ${s.timeFormat==="24h"?"checked":""}><span class="switch-slider"></span></label></div>
      <div class="toggle-row"><span>Sound bell &amp; PR chimes 🔔</span><label class="switch"><input type="checkbox" id="hm-sound" ${s.soundEffects!==false?"checked":""}><span class="switch-slider"></span></label></div>
      <button type="button" class="btn btn-sm btn-block" style="margin-top:10px;" id="hm-save-fav">★ Save Current as My Fav</button>
    </div>

    <div class="card panel-solid">
      <div class="kicker sky">Backup &amp; Export</div>
      <p class="small">Keep workouts, measurements, and photos safe. Last backup: <strong>${s.lastBackupAt ? `${formatShortDate(s.lastBackupAt.slice(0, 10))} ✓` : "Not yet"}</strong></p>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-primary btn-sm" id="hm-backup-json">Save JSON Backup</button>
        <button type="button" class="btn btn-sm" id="hm-restore-json">Restore JSON</button>
        <button type="button" class="btn btn-sm" id="hm-csv">Export CSV</button>
        <button type="button" class="btn btn-sm" id="hm-ics">Reminders (.ics)</button>
      </div>
    </div>

    <div class="card panel-solid">
      <div class="kicker">Maintenance</div>
      <div class="btn-row">
        <button type="button" class="btn btn-sm" id="hm-redl">Re-sync 4K Offline Kit</button>
        <button type="button" class="btn btn-danger btn-sm" id="hm-wipe">Erase All Data</button>
      </div>
    </div>
  `;

  $$("[data-gmode]").forEach((b) => {
    b.onclick = async () => {
      const m = b.dataset.gmode; state.settings.glassMode = m;
      if (m === "raw") { state.settings.glassAlpha = 0.12; state.settings.glassBlur = 4; }
      if (m === "clear") { state.settings.glassAlpha = 0.24; state.settings.glassBlur = 8; }
      if (m === "frosted") { state.settings.glassAlpha = 0.36; state.settings.glassBlur = 14; }
      if (m === "fav") { state.settings.glassAlpha = state.settings.favAlpha ?? 0.34; state.settings.favBlur = state.settings.favBlur ?? 14; }
      applyGlassVars(); await safeDbPut("settings", state.settings); renderSettings();
    };
  });
  $("#hm-opacity").oninput = (e) => { state.settings.glassAlpha = Number(e.target.value) / 100; state.settings.glassMode = "custom"; $("#hm-op-val").textContent = e.target.value; applyGlassVars(); };
  $("#hm-opacity").onchange = () => safeDbPut("settings", state.settings);
  $("#hm-blur").oninput = (e) => { state.settings.glassBlur = Number(e.target.value); state.settings.glassMode = "custom"; $("#hm-bl-val").textContent = e.target.value; applyGlassVars(); };
  $("#hm-blur").onchange = () => safeDbPut("settings", state.settings);
  $("#hm-24h").onchange = async (e) => { state.settings.timeFormat = e.target.checked ? "24h" : "12h"; await safeDbPut("settings", state.settings); renderSettings(); };
  $("#hm-sound").onchange = async (e) => { state.settings.soundEffects = e.target.checked; await safeDbPut("settings", state.settings); if (e.target.checked) playChime("done"); showToast(e.target.checked ? "Chimes ON 🔔" : "Silent mode"); };
  $("#hm-save-fav").onclick = async () => { state.settings.favAlpha = state.settings.glassAlpha; state.settings.favBlur = state.settings.glassBlur; state.settings.glassMode = "fav"; applyGlassVars(); await safeDbPut("settings", state.settings); showToast("Saved ★ My Fav"); renderSettings(); };
  $("#hm-backup-json").onclick = async () => { const bk = await exportFullBackup({ includeImages: true }); downloadTextFile(`gym2027-backup-${todayKey}.json`, JSON.stringify(bk)); state.settings.lastBackupAt = new Date().toISOString(); await safeDbPut("settings", state.settings); showToast("Backup downloaded!"); renderSettings(); };
  $("#hm-csv").onclick = () => downloadTextFile("gym2027-workouts.csv", buildCsv(["date","sessionCode","status","completedSets","note"], state.workouts.map((w) => [w.date,w.sessionCode,w.status,w.completedSets,w.note])), "text/csv");
  $("#hm-ics").onclick = () => {
    const sundays = state.calendar.days.filter((d) => d.weeklyCheckIn).map((d) => d.date);
    const monthly = new Set(state.calendar.days.filter((d) => d.monthlyCheckIn).map((d) => d.date));
    downloadTextFile("gym2027-checkins.ics", generateCheckInIcs(sundays, monthly, "08:00"), "text/calendar");
    showToast("Calendar reminders exported ✓");
  };
  $("#hm-restore-json").onclick = () => {
    const inp = $("#hidden-json-import"); inp.value = "";
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      try {
        const parsed = JSON.parse(await f.text()), check = validateBackupObject(parsed);
        if (!check.ok) { showToast(`Invalid: ${check.errors[0]}`); return; }
        await importBackupObject(parsed, "merge"); await loadUserRecords(); renderSettings(); showToast("Backup restored ✓");
      } catch { showToast("Invalid JSON file."); }
    };
    inp.click();
  };
  $("#hm-redl").onclick = () => { localStorage.removeItem(OFFLINE_CACHE_FLAG); runOfflinePreloader(() => switchTab("train"), true); };
  $("#hm-wipe").onclick = async () => { if (confirm("Erase ALL local data and reset?") && confirm("Are you 100% sure?")) { await deleteAllData(); location.reload(); } };
}

function openBodyTapeModal() {
  const todayKey = getTodayKey();
  const baseW = Number(state.profile.baseline.weightKg || 79.1);
  const baseWaist = Number(state.profile.baseline.waistNavelCm || 98);
  const latestW = state.measurements.filter((m) => m.weightKg != null).slice(-1)[0]?.weightKg ?? baseW;
  const latestWaist = state.measurements.filter((m) => m.waistNavelCm != null).slice(-1)[0]?.waistNavelCm ?? baseWaist;
  const latestNeck = state.measurements.filter((m) => m.neckCm != null).slice(-1)[0]?.neckCm ?? "";
  const latestChest = state.measurements.filter((m) => m.chestCm != null).slice(-1)[0]?.chestCm ?? "";
  const hCm = Number(state.profile.baseline.heightCm || 170);

  openModal(`
    <div class="modal-head"><div><div class="kicker sky">Navy BF% &amp; Measurements</div><h3>Body Tape Check-in</h3></div><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small" style="margin-bottom:8px;">Baseline (${hCm} cm height): <strong>${baseW} kg</strong> · Navel waist <strong>${baseWaist} cm</strong></p>
    <div class="field-grid-2">
      <div><label class="field-label" for="tp-w">Weight (kg)</label><input id="tp-w" class="input" type="number" step="0.1" value="${latestW}" /></div>
      <div><label class="field-label" for="tp-waist">Navel Waist (cm)</label><input id="tp-waist" class="input" type="number" step="0.5" value="${latestWaist}" /></div>
      <div><label class="field-label" for="tp-neck">Neck (cm)</label><input id="tp-neck" class="input" type="number" step="0.5" value="${latestNeck}" placeholder="e.g. 38" /></div>
      <div><label class="field-label" for="tp-chest">Chest (cm)</label><input id="tp-chest" class="input" type="number" step="0.5" value="${latestChest}" placeholder="Optional" /></div>
    </div>
    <div class="cheat-box" id="tp-preview" style="margin-top:8px;"></div>
    <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="tp-save">Save Measurements ✓</button>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    const refreshPrev = () => {
      const n = Number(sh.querySelector("#tp-waist").value), nk = Number(sh.querySelector("#tp-neck").value), w = Number(sh.querySelector("#tp-w").value);
      const bf = calculateNavyBodyFat({ heightCm: hCm, navelCm: n || null, neckCm: nk || null });
      const wDiff = Number((w - baseW).toFixed(1)), nDiff = Number((n - baseWaist).toFixed(1));
      sh.querySelector("#tp-preview").innerHTML = `<div class="small">Weight vs start: <strong>${wDiff >= 0 ? "+" : ""}${wDiff} kg</strong> · Waist vs 98 cm: <strong>${nDiff >= 0 ? "+" : ""}${nDiff} cm</strong><br/>Estimated Body Fat: <strong style="color:#fde68a;">${bf.value != null ? `${bf.value}%` : "Enter Neck cm above"}</strong></div>`;
    };
    ["#tp-w", "#tp-waist", "#tp-neck"].forEach((s) => sh.querySelector(s).addEventListener("input", refreshPrev));
    refreshPrev();

    sh.querySelector("#tp-save").onclick = async () => {
      const wVal = Number(sh.querySelector("#tp-w").value);
      const waistVal = Number(sh.querySelector("#tp-waist").value);
      const neckVal = sh.querySelector("#tp-neck").value ? Number(sh.querySelector("#tp-neck").value) : null;
      const chestVal = sh.querySelector("#tp-chest").value ? Number(sh.querySelector("#tp-chest").value) : null;
      const bf = calculateNavyBodyFat({ heightCm: hCm, navelCm: waistVal, neckCm: neckVal });
      const rec = {
        id: `meas_monthly_${todayKey}`, date: todayKey, type: "monthly",
        weightKg: Number.isFinite(wVal) ? wVal : null,
        waistNavelCm: Number.isFinite(waistVal) ? waistVal : null,
        neckCm: neckVal, chestCm: chestVal,
        estimatedBodyFatPct: bf.value,
        savedAt: new Date().toISOString()
      };
      state.measurements = state.measurements.filter((m) => m.id !== rec.id);
      state.measurements.push(rec);
      if (Number.isFinite(wVal)) state.quickWeightDraft = wVal;
      await safeDbPut("measurements", rec);
      closeModal();
      playChime("done");
      showToast(bf.value != null ? `Saved · Est. ${bf.value}% BF ✓` : "Measurements saved ✓");
      renderTab(state.activeTab);
    };
  });
}

function triggerTransformPhotoUpload(slotId) {
  const inp = $("#hidden-photo-input"); if (!inp) return;
  inp.value = "";
  inp.onchange = async () => {
    const file = inp.files?.[0]; if (!file) return;
    const rec = { id: slotId, kind: "transform", date: getTodayKey(), blob: file, mime: file.type, updatedAt: new Date().toISOString() };
    await safeDbPut("photos", rec);
    state.photos = state.photos.filter((p) => p.id !== slotId); state.photos.push(rec);
    const oldUrl = state.photoUrls.get(slotId); if (oldUrl) URL.revokeObjectURL(oldUrl);
    state.photoUrls.set(slotId, URL.createObjectURL(file));
    showToast(slotId === "photo_before" ? "Start photo saved ✓" : "Present photo saved ✓");
    renderProgressTab($("#view-progress"), state, getProgressCtx());
  };
  inp.click();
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

/* ==================== Verbatim Resume Heart Burst, Confetti, Chimes & Clock ==================== */
let _audioCtx = null;
function playChime(kind = "done") {
  if (state.settings.soundEffects === false) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!_audioCtx) _audioCtx = new AC();
    if (_audioCtx.state === "suspended") _audioCtx.resume().catch(() => {});
    const now = _audioCtx.currentTime;
    const seq = kind === "pr" ? [523.25, 659.25, 783.99, 1046.5] : (kind === "egg" ? [587.33, 880] : [523.25, 783.99]);
    seq.forEach((freq, i) => {
      const osc = _audioCtx.createOscillator(), gain = _audioCtx.createGain();
      osc.type = "sine"; osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.0001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.28);
      osc.connect(gain); gain.connect(_audioCtx.destination);
      osc.start(now + i * 0.08); osc.stop(now + i * 0.08 + 0.30);
    });
  } catch {}
}

function launchConfettiBurst() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
  const burst = document.createElement("div");
  const colors = ["#fbbf24", "#fb923c", "#34d399", "#38bdf8", "#f472b6"];
  burst.className = "heart-burst";
  for (let i = 0; i < 42; i++) {
    const piece = document.createElement("span");
    const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.3;
    const distance = 120 + Math.random() * 680;
    piece.className = "confetti-piece";
    piece.style.setProperty("--heart-color", colors[i % colors.length]);
    piece.style.setProperty("--c-w", `${6 + Math.random() * 6}px`);
    piece.style.setProperty("--c-h", `${9 + Math.random() * 8}px`);
    piece.style.setProperty("--heart-x", `${Math.cos(angle) * distance}px`);
    piece.style.setProperty("--heart-y", `${Math.sin(angle) * distance}px`);
    piece.style.setProperty("--heart-rotate", `${-260 + Math.random() * 520}deg`);
    piece.style.animationDelay = `${Math.random() * 0.12}s`;
    burst.appendChild(piece);
  }
  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), 1600);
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
  let brandTaps = 0, brandTapTimer = 0;
  const brandBtn = $("#brand-home");
  brandBtn.querySelector(".brand-title")?.insertAdjacentHTML("afterend", ` <span class="beast-tag">🔥 BEAST</span>`);
  brandBtn.onclick = () => {
    brandTaps++;
    clearTimeout(brandTapTimer);
    brandTapTimer = setTimeout(() => { brandTaps = 0; }, 900);
    if (brandTaps >= 3) {
      brandTaps = 0;
      state.beastMode = !state.beastMode;
      document.querySelector(".topbar")?.classList.toggle("is-beast", state.beastMode);
      playChime("pr");
      launchConfettiBurst();
      showToast(state.beastMode ? "🔥 BEAST MODE ON — IIM Indore 12 Apr!" : "Calm mode restored ✓");
      return;
    }
    switchTab("train");
  };
  $("#btn-glass-mode").onclick = cycleGlassMode;
  $("#love-easter-egg").onclick = () => { launchHeartBurst(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  $("#back-to-top").onclick = () => { launchHeartBurst(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  const finishBoot = () => {
    navigator.storage?.persist?.().catch(() => {});
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState === "visible" && state.wakeLockActive && navigator.wakeLock) {
        try { state.wakeLockSentinel = await navigator.wakeLock.request("screen"); } catch {}
      }
    });
    switchTab("train", { keepScroll: true });
    startClockLoop();
  };
  if (!(await isPasscodeUnlocked())) setupPasscodeGate(finishBoot);
  else runOfflinePreloader(finishBoot, false);
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML("beforeend", `<div style="position:fixed;inset:0;background:#130d10;color:#fff;padding:24px;z-index:999;"><h2>Startup error</h2><p>${escapeHtml(err.message)}</p></div>`);
});
