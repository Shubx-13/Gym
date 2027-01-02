/* ==========================================================================
   GYM 2027 — Pure Core Logic Module (DOM-free, unit-testable)
   All dates use local YYYY-MM-DD keys in Asia/Kolkata (+05:30).
   ========================================================================== */

export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const CYCLE_START = "2027-01-01";
export const CYCLE_END = "2027-06-30";
export const CYCLE_TOTAL_DAYS = 181;
export const TREADMILL_MAX_SEC = 900;
export const CHALLENGE_BASELINE = 15;
export const CHALLENGE_TARGET = 21;
export const STRENGTH_LETTERS = ["A", "B", "C"];

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Return Asia/Kolkata calendar parts for any epoch ms without relying on device TZ. */
export function getIstParts(nowMs = Date.now()) {
  const shifted = new Date(nowMs + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const dow = shifted.getUTCDay(); // 0=Sun..6=Sat
  const pad = (n) => String(n).padStart(2, "0");
  return {
    year, month, day, hour, minute, second, dow,
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    time24: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
    time12: `${((hour % 12) || 12)}:${pad(minute)}:${pad(second)} ${hour >= 12 ? "PM" : "AM"}`
  };
}

export function dateKeyToUtcMidnightMs(key) {
  const [y, m, d] = String(key).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffCalendarDays(fromKey, toKey) {
  return Math.round((dateKeyToUtcMidnightMs(toKey) - dateKeyToUtcMidnightMs(fromKey)) / 86400000);
}

export function addDaysToKey(key, delta) {
  const dt = new Date(dateKeyToUtcMidnightMs(key) + delta * 86400000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function formatShortDate(key) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, m, d] = String(key).split("-").map(Number);
  return `${d} ${months[(m || 1) - 1] || ""}`.trim();
}

export function formatLongDate(key) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const ms = dateKeyToUtcMidnightMs(key);
  const dow = new Date(ms).getUTCDay();
  const y = Number(String(key).slice(0, 4));
  return `${days[dow]}, ${formatShortDate(key)} ${y}`;
}

export function formatMmSs(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/** Cycle progress strictly clamped to 1 Jan – 30 Jun 2027 (never rolls into next year). */
export function getCycleStatus(todayKey) {
  if (todayKey < CYCLE_START) {
    const daysUntil = diffCalendarDays(todayKey, CYCLE_START);
    return { state: "before", dayNumber: 0, elapsedDays: 0, totalDays: CYCLE_TOTAL_DAYS, fraction: 0, daysUntil, phase: 0, phaseLabel: "Starts 1 Jan 2027" };
  }
  if (todayKey > CYCLE_END) {
    return { state: "after", dayNumber: CYCLE_TOTAL_DAYS, elapsedDays: CYCLE_TOTAL_DAYS, totalDays: CYCLE_TOTAL_DAYS, fraction: 1, daysUntil: 0, phase: 3, phaseLabel: "Cycle complete · Review" };
  }
  const dayNumber = diffCalendarDays(CYCLE_START, todayKey) + 1;
  const phase = todayKey <= "2027-01-10" ? 1 : (todayKey <= "2027-02-28" ? 2 : 3);
  const phaseLabel = phase === 1 ? "Phase 1 · Challenge" : (phase === 2 ? "Phase 2 · Fixed rhythm" : "Phase 3 · Flexible exam");
  return {
    state: "active",
    dayNumber,
    elapsedDays: dayNumber,
    totalDays: CYCLE_TOTAL_DAYS,
    fraction: dayNumber / CYCLE_TOTAL_DAYS,
    daysUntil: 0,
    phase,
    phaseLabel
  };
}

/** 6 monthly segments (Jan..Jun) elapsed fraction for animated Home arc. */
export function getMonthSegmentFractions(todayKey) {
  const months = [
    { key: "2027-01", label: "Jan", start: "2027-01-01", days: 31 },
    { key: "2027-02", label: "Feb", start: "2027-02-01", days: 28 },
    { key: "2027-03", label: "Mar", start: "2027-03-01", days: 31 },
    { key: "2027-04", label: "Apr", start: "2027-04-01", days: 30 },
    { key: "2027-05", label: "May", start: "2027-05-01", days: 31 },
    { key: "2027-06", label: "Jun", start: "2027-06-01", days: 30 }
  ];
  return months.map((m) => {
    if (todayKey < m.start) return { ...m, fill: 0 };
    const endKey = addDaysToKey(m.start, m.days - 1);
    if (todayKey >= endKey) return { ...m, fill: 1 };
    const passed = diffCalendarDays(m.start, todayKey) + 1;
    return { ...m, fill: Math.max(0, Math.min(1, passed / m.days)) };
  });
}

/**
 * Attendance Challenge Calculator (15 -> 21).
 * Counts ONLY distinct gym-confirmed dates between 2027-01-01 and todayKey,
 * never Sundays in Phase 1 challenge window, never duplicates, never unconfirmed timers.
 */
export function computeChallengeState(attendanceRecords = [], todayKey, baselineCredits = CHALLENGE_BASELINE, targetCredits = CHALLENGE_TARGET) {
  const validDates = new Set();
  for (const rec of attendanceRecords) {
    if (!rec || !rec.date || !rec.gymConfirmed) continue;
    if (rec.date < CYCLE_START || rec.date > todayKey) continue;
    if (rec.date <= "2027-01-10") {
      const dow = new Date(dateKeyToUtcMidnightMs(rec.date)).getUTCDay();
      if (dow === 0) continue; // Sundays paused in challenge
    }
    if (rec.excludedByAdjustment) continue;
    validDates.add(rec.date);
  }
  const confirmedNew = validDates.size;
  const rawTotal = baselineCredits + confirmedNew;
  const creditedCount = Math.min(targetCredits, rawTotal);
  const completed = creditedCount >= targetCredits;
  const remaining = Math.max(0, targetCredits - creditedCount);
  const isJan7Expected21 = todayKey === "2027-01-07" && creditedCount === 20;
  return {
    baselineCredits,
    confirmedNew,
    creditedCount,
    targetCredits,
    remaining,
    completed,
    totalVisitsConfirmed: rawTotal,
    validDates: Array.from(validDates).sort(),
    bannerText: completed
      ? `Challenge complete (${targetCredits}/${targetCredits} confirmed)`
      : (isJan7Expected21
        ? "Day 21 expected today · confirm with gym"
        : `${creditedCount}/${targetCredits} confirmed · ${remaining} remaining`)
  };
}

/** Check whether a workout duration meets the 45-min attendance rule conflict. */
export function hasAttendanceDurationConflict(durationMode, challengeCompleted, ongoingMin45 = true) {
  const mins = durationMode === "express" || durationMode === "recovery15" ? 15 : (durationMode === "short" || durationMode === "recovery20" ? 20 : 45);
  if (mins >= 45) return false;
  return (!challengeCompleted) || ongoingMin45;
}

/** Compute Navy tape adult male estimated body fat %. Strictly validates units and inputs. */
export function calculateNavyBodyFat({ heightCm, navelCm, neckCm }) {
  if (heightCm == null || navelCm == null || neckCm == null || heightCm === "" || navelCm === "" || neckCm === "") {
    return { value: null, error: "Enter confirmed height, navel waist, and neck (all in cm) from a monthly check-in." };
  }
  const hCm = Number(heightCm);
  const aCm = Number(navelCm);
  const nCm = Number(neckCm);
  if (!Number.isFinite(hCm) || !Number.isFinite(aCm) || !Number.isFinite(nCm)) {
    return { value: null, error: "Measurements must be valid numbers." };
  }
  if (hCm <= 0 || aCm <= 0 || nCm <= 0) {
    return { value: null, error: "All measurements must be greater than zero." };
  }
  if (hCm < 100 || hCm > 250) {
    return { value: null, error: "Height looks out of cm range (expected ~100–250 cm, not inches)." };
  }
  if (aCm <= nCm) {
    return { value: null, error: "Navel waist must be larger than neck circumference." };
  }
  const H = hCm / 2.54;
  const A = aCm / 2.54;
  const N = nCm / 2.54;
  const raw = 86.010 * Math.log10(A - N) - 70.041 * Math.log10(H) + 36.76;
  if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
    return { value: null, error: "Inputs produced an out-of-range estimate (0–100%). Double-check cm readings." };
  }
  return { value: Number(raw.toFixed(1)), error: null };
}

/** Safety pre-visit check evaluation. Red flags lock out training; missing fields never mark clear. */
export function evaluateSafetyCheck(input = {}) {
  const redFlags = Array.isArray(input.redFlags) ? input.redFlags.filter(Boolean) : [];
  if (redFlags.length > 0) {
    return {
      status: "urgent",
      clear: false,
      title: "Stop. Seek urgent medical care.",
      message: "You reported a serious symptom. Do not train today. Contact urgent medical help or speak to a doctor before resuming.",
      recommendedAction: "urgent_stop",
      allowBypass: false
    };
  }
  if (input.painToday === undefined || input.painToday === null || input.shoulderNormal === undefined || input.shoulderNormal === null) {
    return {
      status: "incomplete",
      clear: false,
      title: "Safety check incomplete",
      message: "Answer the pain and shoulder-motion questions before starting strength work. Missing answers are not a clear check.",
      recommendedAction: "complete_check",
      allowBypass: false
    };
  }
  if (input.painToday === "yes_shoulder" || input.shoulderNormal === "no") {
    return {
      status: "shoulder_caution",
      clear: false,
      title: "Skip provocative loading today",
      message: "Your shoulder feels limited or painful. Rest today, or speak to a clinician before loading it again. A pain-free easy walk is optional only if you feel otherwise well.",
      recommendedAction: "rest_or_easy_walk",
      allowBypass: false
    };
  }
  if (input.painToday === "yes_illness" || input.energy === "ill") {
    return {
      status: "rest",
      clear: false,
      title: "Rest today",
      message: "For illness or significant fatigue, stop and rest. A challenge never overrides safety.",
      recommendedAction: "rest",
      allowBypass: false
    };
  }
  if (input.hardMma === "yes") {
    return {
      status: "modified",
      clear: true,
      title: "Hard MMA logged — replace today's lift",
      message: "Treat MMA as real exercise stress. Choose Rest or an Easy visit (R) today and reassess tomorrow. Never add a catch-up hard session.",
      recommendedAction: "easy_visit",
      allowBypass: true
    };
  }
  if (input.lateFollowedByEarly === "yes") {
    return {
      status: "modified",
      clear: true,
      title: "Short turnaround after late training",
      message: "Avoid stacking an early hard lift right after a late session. Aim for ~8 h sleep where possible, or pick 1 easy set / Easy visit.",
      recommendedAction: "one_set_or_easy",
      allowBypass: true
    };
  }
  if (input.energy === "low" || input.sleepHours === "under_6" || input.stress === "high") {
    return {
      status: "modified",
      clear: true,
      title: "Low-recovery day — keep it light",
      message: "Use easy walking, one easy set per eligible station, a 15–20 min option, or rest.",
      recommendedAction: "low_energy",
      allowBypass: true
    };
  }
  return {
    status: "clear",
    clear: true,
    title: "Ready for today's planned pace",
    message: "Keep reps smooth with 2–4 clean reps left in reserve. Stop immediately if any pain appears.",
    recommendedAction: "proceed",
    allowBypass: true
  };
}

/** Next Phase 3 strength letter (A -> B -> C). R does not advance; partial/stopped stays put unless moved on. */
export function getNextStrengthLetter(workouts = []) {
  const completedStrength = workouts
    .filter((w) => STRENGTH_LETTERS.includes(w.sessionCode) && (w.status === "completed" || w.status === "moved_on"))
    .sort((a, b) => (a.completedAt || a.date || "").localeCompare(b.completedAt || b.date || ""));
  if (!completedStrength.length) return "A";
  const last = completedStrength[completedStrength.length - 1].sessionCode;
  return STRENGTH_LETTERS[(STRENGTH_LETTERS.indexOf(last) + 1) % STRENGTH_LETTERS.length];
}

/** Phase 3 flexible week number: 1 + floor((days since 2027-03-01) / 7). Odd=3, Even=4, Week 18=up to 2. */
export function getFlexWeekMeta(dateKey) {
  if (dateKey < "2027-03-01" || dateKey > CYCLE_END) return null;
  const daysSince = diffCalendarDays("2027-03-01", dateKey);
  const weekNumber = 1 + Math.floor(daysSince / 7);
  const target = weekNumber === 18 ? 2 : (weekNumber % 2 === 1 ? 3 : 4);
  return { weekNumber, target };
}

/** Check non-strength gap rule between full-body sessions (across Sundays & month boundaries). */
export function checkSchedulingConflicts(targetDate, slotCode, workouts = [], planOverrides = {}) {
  const warnings = [];
  const isStrength = ["A", "B", "C", "L1", "L2"].includes(slotCode);
  const prevDate = addDaysToKey(targetDate, -1);
  const nextDate = addDaysToKey(targetDate, 1);

  // Never stack two sessions on the same day
  const sameDayCompleted = workouts.filter((w) => w.date === targetDate && w.status === "completed");
  if (sameDayCompleted.length > 0) {
    warnings.push("A workout is already completed today. Never double up sessions to catch up.");
  }

  if (isStrength) {
    const isStrengthOn = (dk) => {
      const done = workouts.some((w) => w.date === dk && ["A", "B", "C"].includes(w.sessionCode) && (w.status === "completed" || w.status === "partial"));
      const planned = ["A", "B", "C"].includes(planOverrides[dk]?.slot);
      return done || planned;
    };
    if (["A", "B", "C"].includes(slotCode) && (isStrengthOn(prevDate) || isStrengthOn(nextDate))) {
      warnings.push("Keep at least one non-strength day between full-body sessions (including across Sundays/month edges). Pick Easy visit (R) or Rest instead.");
    }
    const prevLate = workouts.some((w) => w.date === prevDate && w.timeOfDay === "night" && w.status === "completed");
    if (prevLate) {
      warnings.push("Previous day had a late-night workout. Avoid an early-morning hard lift if sleep was short.");
    }
  }
  return warnings;
}

/** Build exact wall-clock session plan (2700s / 1200s / 900s in BOTH strength & recovery modes). */
export function buildSessionPlan(sessionCode, durationMode, training, options = {}) {
  const template = training.templates[sessionCode] || training.templates.R;
  const isRecovery = template.type === "recovery";
  const m15TrialRequested = Boolean(options.m15TrialActive && sessionCode === "B");

  if (isRecovery) {
    const clockKey = durationMode === "express" ? "recovery15" : (durationMode === "short" ? "recovery20" : "recovery45");
    const blocks = [];
    if (clockKey === "recovery45") {
      blocks.push({ id: "treadmill", kind: "cardio", title: "Treadmill brisk incline (10 min max)", durationSec: 600, isTreadmill: true, detail: "Steady cardio inside the 15-min gym cap." });
      blocks.push({ id: "rear_delt", kind: "mobility", title: "Rear Delt Fly (M20)", durationSec: 600, isTreadmill: false, detail: "Shoulders balance & healthy rotator cuff." });
      blocks.push({ id: "forearms", kind: "mobility", title: "Dumbbell Lateral Raise & Wrist Curls (M05)", durationSec: 900, isTreadmill: false, detail: "Capped delts + thick forearms on M01 bench." });
      blocks.push({ id: "bike_finish", kind: "cooldown", title: "Stationary Bike Spin (M04)", durationSec: 600, isTreadmill: false, detail: "Moderate RPM spin cooldown." });
    } else if (clockKey === "recovery20") {
      blocks.push({ id: "treadmill", kind: "cardio", title: "Treadmill (10 min max)", durationSec: 600, isTreadmill: true, detail: "10 min steady pace on M24." });
      blocks.push({ id: "shoulders", kind: "mobility", title: "Rear Delt & Forearms (M20 / M05)", durationSec: 600, isTreadmill: false, detail: "Light controlled isolation." });
    } else {
      blocks.push({ id: "treadmill", kind: "cardio", title: "Treadmill (10 min max)", durationSec: 600, isTreadmill: true, detail: "10 min steady pace on M24." });
      blocks.push({ id: "forearms_short", kind: "cooldown", title: "Wrist Curls (M05)", durationSec: 300, isTreadmill: false, detail: "Quick forearm finisher." });
    }
    const totalSec = blocks.reduce((acc, b) => acc + b.durationSec, 0);
    return { sessionCode, durationMode: clockKey, isRecovery: true, totalSec, treadmillLimitSec: TREADMILL_MAX_SEC, blocks, omittedByDesign: [] };
  }

  const clockKey = durationMode === "express" ? "express" : (durationMode === "short" ? "short" : "regular");
  const c = training.clocks[clockKey];
  const fullSlots = template.slots.slice();
  if (m15TrialRequested && fullSlots.length >= 3) {
    fullSlots[2] = "m15_trial"; // Replaces wall push-up slot; adds zero extra time!
  }
  const activeCount = c.blockCount;
  const activeSlots = fullSlots.slice(0, activeCount);
  const omittedByDesign = fullSlots.slice(activeCount).map((id) => ({ id, name: training.movements[id]?.name || id }));
  const plannedSets = options.lowEnergy ? 1 : (clockKey === "regular" ? Math.min(options.plannedSets || template.defaultSets || 1, 2) : 1);

  const blocks = [];
  blocks.push({ id: "warmup", kind: "warmup", title: "Warm-up walk & unloaded prep", durationSec: c.warmupSec, isTreadmill: false, detail: "Easy flat walking and gentle unloaded practice of slot 1. Avoid shoulder-loading warm-ups." });

  activeSlots.forEach((moveId, idx) => {
    const move = training.movements[moveId];
    blocks.push({
      id: `slot_${idx + 1}`,
      kind: "exercise",
      slotIndex: idx,
      moveId,
      originalMoveId: moveId,
      title: move?.name || moveId,
      plannedSets,
      durationSec: c.blockSec,
      split: { ...c.blockSplit },
      isTreadmill: false,
      swapped: false,
      swapReason: null
    });
  });

  if (c.cardioSec > 0) {
    blocks.push({ id: "cardio", kind: "cardio", title: "Easy walking finish", durationSec: c.cardioSec, isTreadmill: true, detail: "Up to 10 min easy treadmill or flat walk (counts toward 15 min visit cap)." });
  }
  blocks.push({ id: "cooldown", kind: "cooldown", title: "Cooldown walk & breathing", durationSec: c.cooldownSec, isTreadmill: false, detail: "Progressively slower walking and calm exhale." });

  const totalSec = blocks.reduce((acc, b) => acc + b.durationSec, 0);
  return { sessionCode, durationMode: clockKey, isRecovery: false, plannedSets, totalSec, treadmillLimitSec: TREADMILL_MAX_SEC, blocks, omittedByDesign };
}

/** One eligible alternative only, never duplicate in the same workout, never looping. */
export function getSafeBusySubstitute(moveId, training, activeMoveIds = []) {
  const move = training.movements[moveId];
  const fallback = training.movements.bike_rower_combo ? { moveId: "bike_rower_combo", name: training.movements.bike_rower_combo.name } : { moveId: "treadmill_10m", name: training.movements.treadmill_10m?.name || "Treadmill" };
  if (!move || !move.substitute || !training.movements[move.substitute]) return { ...fallback, reason: `Switch to ${fallback.name} (no wait).` };
  const subId = move.substitute;
  const used = new Set(activeMoveIds.filter((id) => id !== moveId));
  if (used.has(subId)) {
    return { ...fallback, reason: `Direct swap busy — use ${fallback.name}.` };
  }
  return { moveId: subId, name: training.movements[subId].name, reason: `Busy-station swap for ${move.name}` };
}

/**
 * Timestamp-based wall-clock timer computation.
 * Pausing does NOT expand original visitDeadlineMs (hard cap rule).
 */
export function computeLiveTimer(checkpoint, nowMs = Date.now()) {
  if (!checkpoint) return null;
  const pausedAdd = checkpoint.isPaused && checkpoint.pausedAtMs ? Math.max(0, nowMs - checkpoint.pausedAtMs) : 0;
  const visitElapsedMs = Math.max(0, nowMs - checkpoint.startedAtMs);
  const activeElapsedMs = Math.max(0, visitElapsedMs - (checkpoint.accumulatedPausedMs || 0) - pausedAdd);
  const visitRemainingMs = Math.max(0, checkpoint.visitDeadlineMs - nowMs);
  const visitExpired = nowMs >= checkpoint.visitDeadlineMs;
  const restRemainingMs = checkpoint.restDeadlineMs ? Math.max(0, checkpoint.restDeadlineMs - nowMs) : 0;
  const treadmillUsedSec = Math.min(
    TREADMILL_MAX_SEC,
    (checkpoint.treadmillAccumulatedSec || 0) + (checkpoint.treadmillSegmentStartedMs && !checkpoint.isPaused ? Math.max(0, Math.floor((nowMs - checkpoint.treadmillSegmentStartedMs) / 1000)) : 0)
  );
  return {
    visitElapsedSec: Math.floor(visitElapsedMs / 1000),
    activeElapsedSec: Math.floor(activeElapsedMs / 1000),
    visitRemainingSec: Math.ceil(visitRemainingMs / 1000),
    visitExpired,
    restRemainingSec: Math.ceil(restRemainingMs / 1000),
    treadmillUsedSec,
    treadmillCapReached: treadmillUsedSec >= TREADMILL_MAX_SEC
  };
}

/** Strict conservative progression suggestion (manual confirmation required, never auto-loads). */
export function suggestNextLoad(sessionsForMove = [], repMax = 10, currentLoadBasis = "unknown") {
  const blockedBases = new Set(["unknown", "unloaded"]);
  if (blockedBases.has(currentLoadBasis)) return { suggestIncrease: false, reason: "Confirm load unit/basis before considering any weight change." };
  const clean = sessionsForMove.filter((s) => (
    !s.isShort && !s.isTour && !s.isSubstitution && !s.painReported && !s.lowEnergy &&
    s.loadBasis === currentLoadBasis && s.allRegularSetsDone && s.formControlled &&
    Number.isFinite(s.minReps) && s.minReps >= repMax && Number.isFinite(s.minRir) && s.minRir >= 2
  ));
  if (clean.length >= 2) {
    const lastTwo = clean.slice(-2);
    if (lastTwo[0].weight === lastTwo[1].weight && lastTwo[0].weight != null) {
      return {
        suggestIncrease: true,
        currentWeight: lastTwo[1].weight,
        reason: "Two comparable pain-free sessions hit the top rep range with 2+ reps in reserve. You may confirm the smallest increment and reset to the bottom of the rep range."
      };
    }
  }
  return { suggestIncrease: false, reason: "Stay at current load or add 1 controlled rep within the range before increasing weight." };
}

/** Fixed-date adherence (Jan 1 – Feb 28): completed planned visits / due eligible slots (excludes future & rest). */
export function computeFixedAdherence(days = [], workouts = [], todayKey) {
  let dueSlots = 0;
  let completedSlots = 0;
  let strengthDone = 0;
  let easyDone = 0;
  const doneByDate = new Map();
  for (const w of workouts) {
    if (w.status === "completed") doneByDate.set(w.date, w);
  }
  for (const d of days) {
    if (d.phase > 2) continue;
    if (d.date > todayKey) continue;
    if (d.plannedSlot === "REST" || d.plannedSlot === "UNASSIGNED") continue;
    dueSlots++;
    const w = doneByDate.get(d.date);
    if (w) {
      completedSlots++;
      if (w.sessionCode === "R") easyDone++;
      else strengthDone++;
    }
  }
  const pct = dueSlots === 0 ? null : Math.round((completedSlots / dueSlots) * 100);
  return { dueSlots, completedSlots, strengthDone, easyDone, pct };
}

/** Flexible week summary (Mar 1 – Jun 30): unique completed visits vs weekly target. */
export function computeFlexibleWeekSummary(weekDays = [], workouts = [], targetOverride = null) {
  if (!weekDays.length) return { target: 0, originalTarget: 0, completed: 0, strengthDone: 0, easyDone: 0, pct: null };
  const originalTarget = weekDays[0].flexWeekTarget || 3;
  const target = targetOverride != null ? targetOverride : originalTarget;
  const weekSet = new Set(weekDays.map((d) => d.date));
  const uniqueDates = new Map();
  for (const w of workouts) {
    if (w.status === "completed" && weekSet.has(w.date) && !uniqueDates.has(w.date)) {
      uniqueDates.set(w.date, w.sessionCode === "R" ? "easy" : "strength");
    }
  }
  let strengthDone = 0, easyDone = 0;
  for (const kind of uniqueDates.values()) {
    if (kind === "easy") easyDone++;
    else strengthDone++;
  }
  const completed = uniqueDates.size;
  const pct = target === 0 ? null : Math.min(100, Math.round((completed / target) * 100));
  return { target, originalTarget, completed, strengthDone, easyDone, pct };
}

/** Generate .ics reminder file for Sunday weight + first-Sunday monthly check-ins (Asia/Kolkata). */
export function generateCheckInIcs(sundays = [], monthlySet = new Set(), hhmm = "08:00") {
  const [hh, mm] = String(hhmm || "08:00").split(":").map((x) => String(parseInt(x, 10) || 0).padStart(2, "0"));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GYM 2027//Personal Check-Ins//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-TIMEZONE:Asia/Kolkata"
  ];
  for (const dk of sundays) {
    const isMonthly = monthlySet.has(dk);
    const ymd = dk.replace(/-/g, "");
    const summary = isMonthly ? "GYM Monthly Body Check-In" : "GYM Sunday Weight Check-In";
    const desc = isMonthly ? "Weight + height + navel waist + shoulders + optional measurements (same scale, after normal exhale)." : "Weekly morning weight only (same scale, similar conditions).";
    lines.push(
      "BEGIN:VEVENT",
      `UID:gym2027-${ymd}@shubx-13`,
      `DTSTART;TZID=Asia/Kolkata:${ymd}T${hh}${mm}00`,
      `DTEND;TZID=Asia/Kolkata:${ymd}T${hh}1500`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

const MOVE_MUSCLE_MAP = {
  angled_leg_press: { primary: "Thighs", secondary: "Glutes" },
  vertical_leg_press: { primary: "Thighs", secondary: "Glutes" },
  lever_squat: { primary: "Thighs", secondary: "Glutes" },
  seated_leg_curl: { primary: "Thighs", secondary: "Hamstrings" },
  leg_extension: { primary: "Thighs", secondary: "Quads" },
  sit_to_stand: { primary: "Thighs", secondary: "Glutes" },
  floor_glute_bridge: { primary: "Glutes", secondary: "Thighs" },
  ghd_extension: { primary: "Glutes", secondary: "Core" },
  seated_calf_raise: { primary: "Calves", secondary: "" },
  seated_heel_raise: { primary: "Calves", secondary: "" },
  seated_chest_press: { primary: "Chest", secondary: "Arms" },
  pec_fly: { primary: "Chest", secondary: "Arms" },
  barbell_bench_press: { primary: "Chest", secondary: "Arms" },
  incline_bench_press: { primary: "Chest", secondary: "Arms" },
  tricep_combo: { primary: "Arms", secondary: "Chest" },
  bicep_combo: { primary: "Arms", secondary: "Forearms" },
  wall_push_up: { primary: "Chest", secondary: "Arms" },
  supported_row: { primary: "Back", secondary: "Arms" },
  cable_tower_row: { primary: "Back", secondary: "Arms" },
  cable_row: { primary: "Back", secondary: "Arms" },
  lever_lat_pulldown: { primary: "Back", secondary: "Arms" },
  rack_pullup_hang: { primary: "Back", secondary: "Forearms" },
  rear_delt_fly: { primary: "Shoulders", secondary: "Back" },
  db_lateral_raise: { primary: "Shoulders", secondary: "Arms" },
  shoulder_press_machine: { primary: "Shoulders", secondary: "Arms" },
  seated_hammer_curl: { primary: "Arms", secondary: "Forearms" },
  preacher_curl: { primary: "Arms", secondary: "Forearms" },
  wrist_extension: { primary: "Forearms", secondary: "Grip" },
  knee_raise_station: { primary: "Core", secondary: "Grip" },
  alt_heel_taps: { primary: "Core", secondary: "" },
  seated_march: { primary: "Core", secondary: "" },
  m15_trial: { primary: "Chest", secondary: "Arms" },
  treadmill_10m: { primary: "Cardio", secondary: "Calves" },
  bike_rower_combo: { primary: "Cardio", secondary: "Full body" },
  ski_erg: { primary: "Cardio", secondary: "Back" }
};

export function getMoveMuscleGroup(moveId) {
  return MOVE_MUSCLE_MAP[moveId] || { primary: "Full body", secondary: "" };
}

/** Muscle load & recovery estimation over the recent 7-day window ending todayKey. */
export function computeMuscleLoadMap(sets = [], todayKey) {
  const groups = ["Chest", "Back", "Shoulders", "Arms", "Forearms", "Core", "Thighs", "Calves"];
  const map = Object.fromEntries(groups.map((g) => [g, { sets: 0, lastDate: null, recovery: "Fresh" }]));
  for (const s of sets) {
    if (!s || !s.date || s.date > todayKey) continue;
    const diff = diffCalendarDays(s.date, todayKey);
    if (diff < 0 || diff > 7) continue;
    const mg = getMoveMuscleGroup(s.moveId);
    const hit = (name, weight) => {
      if (!map[name]) return;
      map[name].sets += weight;
      if (!map[name].lastDate || s.date > map[name].lastDate) map[name].lastDate = s.date;
    };
    hit(mg.primary, 1);
    if (mg.secondary && map[mg.secondary]) hit(mg.secondary, 0.5);
  }
  for (const g of groups) {
    const item = map[g];
    if (item.lastDate) {
      const daysAgo = diffCalendarDays(item.lastDate, todayKey);
      item.recovery = daysAgo === 0 ? "Trained today" : (daysAgo === 1 ? "Recovering (24–48h)" : "Ready");
    }
  }
  map.Shoulders.caution = "Protect right shoulder (no overhead press / back squat bar)";
  return map;
}

/** Honest milestone achievement badges earned purely from confirmed records. */
export function computeAchievementBadges({ workouts = [], challenge, measurements = [], equipmentMeta = {}, todayKey }) {
  const done = workouts.filter((w) => w.status === "completed");
  const m15 = equipmentMeta.M15?.m15Status;
  const diaryPhotos = measurements.filter((m) => m.type === "monthly").length;
  return [
    { id: "day1", title: "Day 1 Showed Up", desc: "Completed your first logged session", earned: done.length >= 1 },
    { id: "chal21", title: "21-Day Challenge", desc: "21 gym-confirmed visits", earned: Boolean(challenge?.completed) },
    { id: "ten", title: "10 Visits", desc: "10 completed sessions", earned: done.length >= 10 },
    { id: "twentyfive", title: "25 Visits", desc: "25 completed sessions", earned: done.length >= 25 },
    { id: "monthly", title: "First Monthly Check-in", desc: "Logged full body check-in", earned: diaryPhotos >= 1 },
    { id: "m15", title: "M15 Trial Handled", desc: "Completed or safely decided M15", earned: m15 === "trial_done" || m15 === "observed" || m15 === "skipped" },
    { id: "exam", title: "Exam Saver", desc: "Completed a 15 or 20 min exam workout", earned: done.some((w) => w.durationMode === "short" || w.durationMode === "express") },
    { id: "finisher", title: "30 June Finisher", desc: "Reached cycle close on 30 Jun 2027", earned: todayKey >= "2027-06-30" && done.length >= 1 }
  ];
}
