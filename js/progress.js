/* ==========================================================================
   GYM 2027 — Progress Dashboard (Endowed Momentum Rings · ZERO 1% Demotivator)
   - Mastery Rings (Active Challenge, Week Sprint, Machine Mastery)
   - 21-Day Attendance Pass Stamps
   - 1-Tap Quick Log Weight + Apple Swipe Start-vs-Present Compare + Curve
   ========================================================================== */

import {
  escapeHtml, formatShortDate,
  computeChallengeState, getCycleStatus,
  computeAchievementBadges, calculateNavyBodyFat
} from "./core.js";

function buildWeightTrendSvg(points, startWeight) {
  if (!points.length) {
    return `
      <div class="chart-box">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <strong style="font-size:14.5px;">Body Weight</strong>
          <span class="small tabular">Start: ${startWeight} kg</span>
        </div>
        <p class="small" style="margin:8px 0 2px;">Tap "Log Weight Today" above to draw your trend curve.</p>
      </div>`;
  }

  const allVals = points.map((p) => p.value);
  if (Number.isFinite(startWeight)) allVals.push(startWeight);
  const minV = Math.min(...allVals) - 0.6;
  const maxV = Math.max(...allVals) + 0.6;
  const span = Math.max(1, maxV - minV);
  const W = 320, H = 122, padX = 14, padY = 16;

  const coords = points.map((p, i) => ({
    ...p,
    x: points.length === 1 ? W / 2 : padX + (i / (points.length - 1)) * (W - padX * 2),
    y: H - padY - ((p.value - minV) / span) * (H - padY * 2)
  }));

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padY} L ${coords[0].x.toFixed(1)} ${H - padY} Z`
    : "";
  const latest = points[points.length - 1];
  const delta = Number((latest.value - startWeight).toFixed(1));
  const baseY = H - padY - ((startWeight - minV) / span) * (H - padY * 2);

  return `
    <div class="chart-box">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
        <strong style="font-size:14.5px;">Weight Curve</strong>
        <span class="tabular" style="font-size:14px;font-weight:840;color:#fb923c;">${latest.value} kg (${delta >= 0 ? "+" : ""}${delta} kg)</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend">
        <defs>
          <linearGradient id="wtGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fb923c" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="#fb923c" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="${padX}" y1="${baseY.toFixed(1)}" x2="${W - padX}" y2="${baseY.toFixed(1)}" stroke="rgba(255,240,224,0.22)" stroke-dasharray="4 4" stroke-width="1"/>
        ${areaPath ? `<path d="${areaPath}" fill="url(#wtGrad)"/>` : ""}
        ${coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="#fb923c" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
        ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="#fb923c" stroke="#130d10" stroke-width="1.6"/>`).join("")}
      </svg>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:4px;">
        <span>Start: ${startWeight} kg</span>
        <span>Latest (${formatShortDate(latest.date)}): ${latest.value} kg</span>
      </div>
    </div>`;
}

export function renderProgressTab(root, state, ctx) {
  const todayKey = ctx.getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const dayMeta = ctx.getDayMeta(todayKey);
  const doneWorkouts = state.workouts.filter((w) => w.status === "completed");
  const challenge = computeChallengeState(state.attendance, todayKey, state.profile.challengeStartCredits || 15, state.profile.challengeTargetCredits || 21);
  const startWeight = Number(state.profile.baseline.weightKg || 79.1);

  const wtByDate = new Map();
  const sortedMeas = state.measurements.slice().sort((a, z) => a.date.localeCompare(z.date) || String(a.savedAt || "").localeCompare(String(z.savedAt || "")));
  for (const m of sortedMeas) if (m.weightKg != null) wtByDate.set(m.date, m);
  const weightEntries = Array.from(wtByDate.values());
  const currentWeight = weightEntries.length ? Number(weightEntries[weightEntries.length - 1].weightKg) : startWeight;
  if (state.quickWeightDraft == null) state.quickWeightDraft = currentWeight;

  const waistEntries = sortedMeas.filter((m) => m.waistNavelCm != null);
  const neckEntries = sortedMeas.filter((m) => m.neckCm != null);
  const latestWaist = waistEntries.length ? Number(waistEntries[waistEntries.length - 1].waistNavelCm) : Number(state.profile.baseline.waistNavelCm || 98);
  const latestNeck = neckEntries.length ? Number(neckEntries[neckEntries.length - 1].neckCm) : state.profile.baseline.neckCm;
  const bfRes = calculateNavyBodyFat({ heightCm: state.profile.baseline.heightCm || 170, navelCm: latestWaist, neckCm: latestNeck });
  const badges = computeAchievementBadges({ workouts: state.workouts, challenge, measurements: state.measurements, equipmentMeta: state.equipmentMeta, todayKey });

  // Week sprint progress (Goal-Gradient micro-chunk!)
  const weekDays = dayMeta ? state.calendar.days.filter((d) => d.weekId === dayMeta.weekId) : [];
  const wkSet = new Set(weekDays.map((d) => d.date));
  const wkDone = new Set(doneWorkouts.filter((w) => wkSet.has(w.date)).map((w) => w.date)).size;
  const wkTarget = dayMeta ? (dayMeta.phase === 3 ? (dayMeta.flexWeekTarget || 3) : Math.max(1, weekDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length)) : 3;
  const wkPct = Math.min(100, Math.round((wkDone / wkTarget) * 100));

  // Monthly goal progress (~16 workouts/month)
  const curMonth = todayKey.slice(0, 7);
  const moDone = doneWorkouts.filter((w) => w.date.startsWith(curMonth)).length;
  const moTarget = 16;
  const moPct = Math.min(100, Math.round((moDone / moTarget) * 100));

  // Endowed Machines Mastered (13/25 = 52%)
  const totalMachines = state.equipment.machines.length || 25;
  const knownMachinesCount = state.equipment.machines.filter((m) => {
    const meta = state.equipmentMeta[m.id];
    const fam = meta?.familiarity;
    if (fam === 3 || fam === 4 || fam === "3" || fam === "4" || fam === true) return true;
    return ["Used", "Familiar", "Favourite"].includes(m.experienceTag) && fam !== 0;
  }).length;

  const passPct = Math.round((challenge.creditedCount / challenge.targetCredits) * 100);
  const machPct = Math.round((knownMachinesCount / totalMachines) * 100);
  const momentumPct = Math.round((passPct + wkPct + machPct) / 3); // Weighted real active momentum (~59%, zero depressing 1%!)

  const rings = [
    { r: 72, color: "#38bdf8", pct: challenge.creditedCount / challenge.targetCredits, label: "21-Day Pass", val: `${challenge.creditedCount}/21 (${passPct}%)`, sub: challenge.completed ? "Unlocked ✓" : `${challenge.remaining} more to finish!` },
    { r: 58, color: "#34d399", pct: wkDone / wkTarget, label: "This Week Sprint", val: `${wkDone}/${wkTarget} (${wkPct}%)`, sub: `${Math.max(0, wkTarget - wkDone)} left this week` },
    { r: 44, color: "#fbbf24", pct: knownMachinesCount / totalMachines, label: "Machines Known", val: `${knownMachinesCount}/${totalMachines} (${machPct}%)`, sub: "3 new unlocks/mo" },
    { r: 30, color: "#fb923c", pct: Math.max(0.08, moDone / moTarget), label: "Month Workouts", val: `${moDone}/${moTarget}`, sub: `Day ${cycle.dayNumber} · ${cycle.phaseLabel}` }
  ];
  const svgRings = rings.map((rg) => {
    const c = 2 * Math.PI * rg.r;
    return `<circle class="ring-track" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9"/>
            <circle class="ring-prog" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - Math.max(0.04, rg.pct))).toFixed(2)}"/>`;
  }).join("");

  const stampGrid = Array.from({ length: 21 }, (_, idx) => {
    const n = idx + 1;
    const isDone = n <= challenge.creditedCount;
    const isNext = n === challenge.creditedCount + 1;
    return `<div class="pass-stamp ${isDone ? "done" : (isNext ? "next" : "")}">${isDone ? "✓" : n}</div>`;
  }).join("");

  const recentWorkouts = doneWorkouts.slice().sort((a, z) => (z.completedAt || z.date).localeCompare(a.completedAt || a.date)).slice(0, 10);
  const cutDays = state.chartRange === "4w" ? 28 : (state.chartRange === "12w" ? 84 : 999);
  const inRange = (dk) => cutDays === 999 || ((new Date(todayKey) - new Date(dk)) / 86400000 <= cutDays);
  const wPts = weightEntries.filter((m) => inRange(m.date)).map((m) => ({ date: m.date, value: Number(m.weightKg) }));

  const beforeRec = state.photos.find((p) => p.id === "photo_before");
  const nowRec = state.photos.find((p) => p.id === "photo_now");
  const beforeUrl = beforeRec ? state.photoUrls.get("photo_before") : "";
  const nowUrl = nowRec ? state.photoUrls.get("photo_now") : "";
  const cmpMode = state.compareViewMode || "swipe";
  const cmpPct = state.comparePct ?? 50;

  root.innerHTML = `
    <!-- Dashboard Overview: Mastery Rings (Endowed Momentum) -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
        <div>
          <div class="kicker orange" style="margin:0 0 2px;">Dashboard &amp; Momentum</div>
          <h3 style="font-size:18px;">Mastery Rings</h3>
        </div>
        <span class="tabular" style="font-size:23px;font-weight:850;color:#fde68a;">${momentumPct}%</span>
      </div>
      <div class="rings-body">
        <div class="rings-svg-wrap">
          <svg viewBox="0 0 168 168" aria-label="Mastery Rings">${svgRings}</svg>
          <div class="rings-center"><div class="big tabular">${momentumPct}%</div><div class="cap">ACTIVE</div></div>
        </div>
        <div class="ring-legend">
          ${rings.map((rg) => `<div class="legend-item"><span class="legend-dot" style="background:${rg.color}"></span><div style="flex:1;min-width:0;"><div class="legend-top"><span>${rg.label}</span><span class="tabular" style="color:${rg.color}">${rg.val}</span></div><div class="legend-sub">${escapeHtml(rg.sub)}</div></div></div>`).join("")}
        </div>
      </div>

      <div class="stats-row-3" style="margin-top:12px;">
        <div class="stat-box"><div class="stat-val tabular">${currentWeight} kg</div><div class="stat-lbl">Current wt</div></div>
        <div class="stat-box"><div class="stat-val tabular">${latestWaist} cm</div><div class="stat-lbl">${bfRes.value != null ? `Est. ${bfRes.value}% BF` : "Navel waist"}</div></div>
        <div class="stat-box"><div class="stat-val tabular">${knownMachinesCount}/${totalMachines}</div><div class="stat-lbl">Known</div></div>
      </div>
      <div class="badge-strip" aria-label="Milestones">
        ${badges.map((b) => `<span class="ms-pill ${b.earned ? "is-earned" : ""}" title="${escapeHtml(b.desc)}">${b.earned ? "🏆" : "○"} ${escapeHtml(b.title)}</span>`).join("")}
      </div>
    </div>

    <!-- 21-Day Attendance Pass -->
    <div class="card panel-solid" style="border-color:rgba(56,189,248,0.40);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div class="kicker sky" style="margin:0;">21-Day Attendance Pass (${passPct}%)</div>
        <span class="badge sky tabular">${challenge.creditedCount} / 21 Days</span>
      </div>
      <div class="pass-stamps">${stampGrid}</div>
      ${!challenge.completed ? `<button type="button" class="btn btn-sky btn-block btn-sm" id="pg-stamp-today">✓ Stamp Today Present (+1)</button>` : `<div class="small" style="color:var(--meadow-emerald);font-weight:750;">🏆 21-Day Pass Complete (${challenge.totalVisitsConfirmed} visits logged)</div>`}
    </div>

    <!-- Ultra-Simple 1-Tap Weight Logger + Body Tape & BF% -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div class="kicker sky" style="margin:0;">Quick Log Weight · ${formatShortDate(todayKey)}</div>
        <button type="button" class="pill-btn" id="pg-open-tape">📏 Body Tape &amp; BF%</button>
      </div>
      <div class="ql-stepper-row">
        <div class="ql-weight-pill">
          <button type="button" id="ql-w-m5">-0.5</button>
          <button type="button" id="ql-w-m1">-0.1</button>
          <div class="val" id="ql-w-val">${state.quickWeightDraft.toFixed(1)} kg</div>
          <button type="button" id="ql-w-p1">+0.1</button>
          <button type="button" id="ql-w-p5">+0.5</button>
        </div>
      </div>
      <button type="button" class="btn btn-primary btn-block" id="ql-save-weight">✓ Log Weight Today</button>
    </div>

    <!-- Apple Direct-Manipulation Optional Start vs Present Photo Compare -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div>
          <div class="kicker orange" style="margin:0;">Start vs Present (Optional)</div>
          <div class="small">Saved privately on this phone only.</div>
        </div>
        ${beforeUrl && nowUrl ? `
          <div class="chip-row" style="margin:0;">
            <button type="button" class="chip ${cmpMode === "swipe" ? "is-active" : ""}" data-cmp-mode="swipe">Swipe</button>
            <button type="button" class="chip ${cmpMode === "dual" ? "is-active" : ""}" data-cmp-mode="dual">Side by Side</button>
          </div>
        ` : ""}
      </div>

      <div class="compare-slot-grid">
        <button type="button" class="compare-slot-btn" id="cmp-pick-before">
          <div class="compare-thumb">${beforeUrl ? `<img src="${beforeUrl}" alt="Start"/>` : "📷"}</div>
          <div style="min-width:0;">
            <div style="font-size:13px;font-weight:800;">Start Photo</div>
            <div class="small">${beforeRec ? `${formatShortDate(beforeRec.date)} · Change` : "Optional Day 1"}</div>
          </div>
        </button>
        <button type="button" class="compare-slot-btn" id="cmp-pick-now">
          <div class="compare-thumb">${nowUrl ? `<img src="${nowUrl}" alt="Now"/>` : "✨"}</div>
          <div style="min-width:0;">
            <div style="font-size:13px;font-weight:800;">Present Photo</div>
            <div class="small">${nowRec ? `${formatShortDate(nowRec.date)} · Update` : "Add photo"}</div>
          </div>
        </button>
      </div>

      ${beforeUrl && nowUrl ? (cmpMode === "swipe" ? `
        <div class="compare-stage" id="cmp-stage" style="--cmp-pct:${cmpPct}%;">
          <img src="${nowUrl}" alt="Present progress photo" />
          <div class="compare-after-wrap"><img src="${beforeUrl}" alt="Starting photo" /></div>
          <span class="compare-pill left">Start · ${formatShortDate(beforeRec.date)}</span>
          <span class="compare-pill right">Now · ${formatShortDate(nowRec.date)}</span>
          <div class="compare-handle-hit" id="cmp-handle" role="slider" aria-label="Drag to compare start and present photo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(cmpPct)}">
            <div class="compare-line"></div>
            <div class="compare-knob">↔</div>
          </div>
        </div>
      ` : `
        <div class="compare-dual">
          <div class="compare-dual-item"><img src="${beforeUrl}" alt="Start photo" /><span class="compare-pill left">Start · ${formatShortDate(beforeRec.date)}</span></div>
          <div class="compare-dual-item"><img src="${nowUrl}" alt="Present photo" /><span class="compare-pill right">Now · ${formatShortDate(nowRec.date)}</span></div>
        </div>
      `) : ""}
    </div>

    <!-- Clean Smooth Weight Trend -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
        <div class="kicker orange" style="margin:0;">Weight History</div>
        <div class="chip-row" style="margin:0;">
          <button type="button" class="chip ${state.chartRange === "4w" ? "is-active" : ""}" data-cr="4w">4W</button>
          <button type="button" class="chip ${state.chartRange === "12w" ? "is-active" : ""}" data-cr="12w">12W</button>
          <button type="button" class="chip ${state.chartRange === "full" ? "is-active" : ""}" data-cr="full">All</button>
        </div>
      </div>
      ${buildWeightTrendSvg(wPts, startWeight)}
    </div>

    <!-- Recent Workouts -->
    <div class="card panel-solid">
      <div class="kicker gold">Recent Workouts (${doneWorkouts.length})</div>
      <div style="display:grid;gap:8px;margin-top:8px;">
        ${recentWorkouts.length ? recentWorkouts.map((w) => {
          const title = state.training.templates[w.sessionCode]?.title || w.sessionCode;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;background:rgba(14,9,12,0.52);border:1px solid rgba(255,240,224,0.12);">
              <div style="min-width:0;">
                <div style="font-size:14px;font-weight:760;">${formatShortDate(w.date)} · ${escapeHtml(title)}</div>
                <div class="small">${w.completedSets ? `${w.completedSets} exercises logged` : "Done"}</div>
              </div>
              <button type="button" class="pill-btn" data-open-wrk="${w.id}">View</button>
            </div>`;
        }).join("") : `<p class="small">Check off today's sequence in Train to record your first workout.</p>`}
      </div>
    </div>
  `;

  const stepW = (delta) => {
    state.quickWeightDraft = Math.max(40, Math.min(180, Number((state.quickWeightDraft + delta).toFixed(1))));
    const el = root.querySelector("#ql-w-val");
    if (el) el.textContent = `${state.quickWeightDraft.toFixed(1)} kg`;
    if (navigator.vibrate) try { navigator.vibrate(4); } catch {}
  };
  root.querySelector("#ql-w-m5").onclick = () => stepW(-0.5);
  root.querySelector("#ql-w-m1").onclick = () => stepW(-0.1);
  root.querySelector("#ql-w-p1").onclick = () => stepW(0.1);
  root.querySelector("#ql-w-p5").onclick = () => stepW(0.5);

  const saveWeightBtn = root.querySelector("#ql-save-weight");
  saveWeightBtn.onclick = async () => {
    if (saveWeightBtn.disabled) return;
    saveWeightBtn.disabled = true;
    const val = Number(state.quickWeightDraft.toFixed(1));
    const rec = { id: `meas_${todayKey}`, date: todayKey, type: "weekly", weightKg: val, savedAt: new Date().toISOString() };
    state.measurements = state.measurements.filter((m) => !(m.date === todayKey && m.type === "weekly") && m.id !== rec.id);
    state.measurements.push(rec);
    state.measurements.sort((a, z) => a.date.localeCompare(z.date));
    await ctx.safeDbPut("measurements", rec);
    if (navigator.vibrate) try { navigator.vibrate([12, 30, 12]); } catch {}
    ctx.launchHeartBurst();
    ctx.showToast(`Logged ${val} kg!`);
    renderProgressTab(root, state, ctx);
  };

  root.querySelector("#pg-open-tape")?.addEventListener("click", () => ctx.openBodyTapeModal());

  root.querySelector("#pg-stamp-today")?.addEventListener("click", () => ctx.stampTodayAttendance(() => renderProgressTab(root, state, ctx)));
  root.querySelector("#cmp-pick-before").onclick = () => ctx.triggerTransformPhotoUpload("photo_before");
  root.querySelector("#cmp-pick-now").onclick = () => ctx.triggerTransformPhotoUpload("photo_now");
  root.querySelectorAll("[data-cmp-mode]").forEach((b) => { b.onclick = () => { state.compareViewMode = b.dataset.cmpMode; renderProgressTab(root, state, ctx); }; });

  const stage = root.querySelector("#cmp-stage");
  if (stage) {
    let dragging = false, wasMid = Math.abs((state.comparePct ?? 50) - 50) < 2;
    const applyClientX = (clientX) => {
      const rect = stage.getBoundingClientRect();
      let pct = Math.max(0, Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
      state.comparePct = pct;
      stage.style.setProperty("--cmp-pct", `${pct.toFixed(2)}%`);
      const isMid = Math.abs(pct - 50) < 1.4;
      if (isMid && !wasMid && navigator.vibrate) try { navigator.vibrate(5); } catch {}
      wasMid = isMid;
    };
    stage.addEventListener("pointerdown", (e) => {
      dragging = true; stage.classList.add("is-dragging");
      try { stage.setPointerCapture?.(e.pointerId); } catch {}
      applyClientX(e.clientX);
    });
    stage.addEventListener("pointermove", (e) => { if (dragging) applyClientX(e.clientX); });
    const stopDrag = () => {
      if (!dragging) return;
      dragging = false; stage.classList.remove("is-dragging");
      if ((state.comparePct ?? 50) <= 4) { state.comparePct = 0; stage.style.setProperty("--cmp-pct", "0%"); }
      else if ((state.comparePct ?? 50) >= 96) { state.comparePct = 100; stage.style.setProperty("--cmp-pct", "100%"); }
    };
    stage.addEventListener("pointerup", stopDrag);
    stage.addEventListener("pointercancel", stopDrag);
  }

  root.querySelectorAll("[data-cr]").forEach((btn) => { btn.onclick = () => { state.chartRange = btn.dataset.cr; renderProgressTab(root, state, ctx); }; });
  root.querySelectorAll("[data-open-wrk]").forEach((btn) => { btn.onclick = () => ctx.openWorkoutDetailModal(btn.dataset.openWrk); });
}
