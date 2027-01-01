/* ==========================================================================
   GYM 2027 — Progress Module (Normal Reliable Metrics + Playful Quick Log)
   ========================================================================== */

import {
  escapeHtml, formatShortDate,
  calculateNavyBodyFat, computeFixedAdherence, computeChallengeState, getCycleStatus
} from "./core.js";

function buildSmoothAreaChart(title, unit, points, baselineVal, color = "#fb923c") {
  if (!points.length) {
    return `
      <div class="chart-box">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <strong style="font-size:14px;">${escapeHtml(title)}</strong>
          ${baselineVal != null ? `<span class="small tabular">Start: ${baselineVal} ${unit}</span>` : ""}
        </div>
        <p class="small" style="margin:8px 0 2px;">Log your first reading above to draw your trend curve.</p>
      </div>`;
  }

  const allVals = points.map((p) => p.value);
  if (baselineVal != null && Number.isFinite(baselineVal)) allVals.push(baselineVal);
  const minV = Math.min(...allVals) - 0.5;
  const maxV = Math.max(...allVals) + 0.5;
  const span = Math.max(1, maxV - minV);
  const W = 320, H = 128, padX = 14, padY = 16;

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
  const delta = baselineVal != null ? latest.value - baselineVal : (points.length > 1 ? latest.value - points[0].value : 0);
  const deltaStr = `${delta >= 0 ? "+" : ""}${delta.toFixed(1)} ${unit}`;
  const baseY = baselineVal != null ? (H - padY - ((baselineVal - minV) / span) * (H - padY * 2)) : null;
  const gradId = `cg_${title.replace(/[^a-z0-9]/gi, "")}`;

  return `
    <div class="chart-box">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
        <strong style="font-size:14.5px;">${escapeHtml(title)}</strong>
        <span class="tabular" style="font-size:13.5px;font-weight:820;color:${color};">${latest.value} ${unit} (${deltaStr})</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(title)} trend">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="${color}" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        ${baseY != null ? `<line x1="${padX}" y1="${baseY.toFixed(1)}" x2="${W - padX}" y2="${baseY.toFixed(1)}" stroke="rgba(255,240,224,0.22)" stroke-dasharray="4 4" stroke-width="1"/>` : ""}
        ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})"/>` : ""}
        ${coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
        ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="${color}" stroke="#130d10" stroke-width="1.6"/>`).join("")}
      </svg>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:4px;">
        <span>${formatShortDate(points[0].date)}: ${points[0].value} ${unit}</span>
        <span>Latest (${formatShortDate(latest.date)}): ${latest.value} ${unit}</span>
      </div>
    </div>`;
}

export function renderProgressTab(root, state, ctx) {
  const todayKey = ctx.getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const doneWorkouts = state.workouts.filter((w) => w.status === "completed");
  const challenge = computeChallengeState(state.attendance, todayKey, state.profile.challengeStartCredits || 15, state.profile.challengeTargetCredits || 21);
  const fixedAdh = computeFixedAdherence(state.calendar.days, state.workouts, todayKey);
  const b = state.profile.baseline;

  const weightEntries = state.measurements.filter((m) => m.weightKg != null);
  const currentWeight = weightEntries.length ? Number(weightEntries[weightEntries.length - 1].weightKg) : Number(b.weightKg || 79.1);
  if (state.quickWeightDraft == null) state.quickWeightDraft = currentWeight;

  const waistEntries = state.measurements.filter((m) => m.waistNavelCm != null);
  const latestWaist = waistEntries.length ? Number(waistEntries[waistEntries.length - 1].waistNavelCm) : Number(b.waistNavelCm || 98);

  const cyclePct = Math.round(cycle.fraction * 100);
  const workPct = Math.min(100, Math.round((doneWorkouts.length / 101) * 100));
  const passPct = Math.round((challenge.creditedCount / challenge.targetCredits) * 100);

  // Clean chart selection (weight | waist | strength)
  const metric = state.chartMetric || "weight";
  const cutDays = state.chartRange === "4w" ? 28 : (state.chartRange === "12w" ? 84 : 999);
  const inRange = (dk) => cutDays === 999 || ((new Date(todayKey) - new Date(dk)) / 86400000 <= cutDays);

  let chartHtml = "";
  if (metric === "weight") {
    const pts = state.measurements.filter((m) => m.weightKg != null && inRange(m.date)).map((m) => ({ date: m.date, value: Number(m.weightKg) }));
    chartHtml = buildSmoothAreaChart("Body Weight", "kg", pts, b.weightKg, "#fb923c");
  } else if (metric === "waist") {
    const pts = state.measurements.filter((m) => m.waistNavelCm != null && inRange(m.date)).map((m) => ({ date: m.date, value: Number(m.waistNavelCm) }));
    chartHtml = buildSmoothAreaChart("Navel Waist", "cm", pts, b.waistNavelCm, "#fbbf24");
  } else {
    const moveSel = state.chartMoveId || "seated_chest_press";
    const moveObj = state.training.movements[moveSel];
    const pts = state.sets
      .filter((s) => s.moveId === moveSel && s.weight != null && inRange(s.date))
      .sort((a, z) => (a.date || "").localeCompare(z.date || ""))
      .map((s) => ({ date: s.date, value: Number(s.weight) }));
    chartHtml = buildSmoothAreaChart(moveObj?.name || "Chest Press", "kg", pts, null, "#38bdf8");
  }

  const diaryPhotos = state.photos.filter((p) => p.kind === "diary").sort((a, z) => (a.date || "").localeCompare(z.date || ""));
  const recentWorkouts = doneWorkouts.slice().sort((a, z) => (z.completedAt || z.date).localeCompare(a.completedAt || a.date)).slice(0, 10);

  root.innerHTML = `
    <!-- Clean Normal Progress Bars -->
    <div class="card panel-solid">
      <div class="kicker orange">Your Progress Bars</div>
      <div style="display:grid;gap:10px;margin-top:6px;">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
            <span>Cycle Elapsed</span><span class="tabular">Day ${cycle.dayNumber} / 181 (${cyclePct}%)</span>
          </div>
          <div class="pbar-track"><div class="pbar-fill" style="width:${Math.max(2, cyclePct)}%"></div></div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
            <span>Workouts Completed</span><span class="tabular">${doneWorkouts.length} / 101 (${workPct}%)</span>
          </div>
          <div class="pbar-track"><div class="pbar-fill emerald" style="width:${Math.max(2, workPct)}%"></div></div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:750;">
            <span>21-Day Attendance Pass</span><span class="tabular">${challenge.creditedCount} / 21 (${passPct}%)</span>
          </div>
          <div class="pbar-track"><div class="pbar-fill sky" style="width:${passPct}%"></div></div>
        </div>
      </div>

      <div class="stats-row-4" style="margin-top:12px;">
        <div class="stat-box"><div class="stat-val tabular">${currentWeight} kg</div><div class="stat-lbl">Weight (start ${b.weightKg})</div></div>
        <div class="stat-box"><div class="stat-val tabular">${latestWaist} cm</div><div class="stat-lbl">Waist (start ${b.waistNavelCm})</div></div>
        <div class="stat-box"><div class="stat-val tabular">${doneWorkouts.length}</div><div class="stat-lbl">Workouts done</div></div>
        <div class="stat-box"><div class="stat-val tabular">${fixedAdh.pct == null ? "—" : `${fixedAdh.pct}%`}</div><div class="stat-lbl">Consistency</div></div>
      </div>
    </div>

    <!-- Tactile 1-Tap Quick Log -->
    <div class="card panel-solid">
      <div class="kicker sky">Quick Log · Today (${formatShortDate(todayKey)})</div>
      <div class="ql-stepper-row">
        <div class="ql-weight-pill">
          <button type="button" id="ql-w-m5">-0.5</button>
          <button type="button" id="ql-w-m1">-0.1</button>
          <div class="val" id="ql-w-val">${state.quickWeightDraft.toFixed(1)} kg</div>
          <button type="button" id="ql-w-p1">+0.1</button>
          <button type="button" id="ql-w-p5">+0.5</button>
        </div>
      </div>
      <div class="btn-row">
        <button type="button" class="btn btn-primary" id="ql-save-weight">✓ Log Weight Today</button>
        <button type="button" class="btn btn-sm" id="ql-open-full">Measurements / Tape</button>
      </div>

      <details style="margin-top:10px;">
        <summary class="small" style="cursor:pointer;color:var(--sandstone);font-weight:750;">Progress Photos (${diaryPhotos.length}) &amp; Quick Body Fat Check ▾</summary>
        <div style="padding-top:10px;display:grid;gap:8px;">
          <div class="btn-row">
            <button type="button" class="btn btn-sky btn-sm" id="pd-upload-btn">+ Add Progress Photo</button>
            <button type="button" class="btn btn-sm" id="ql-open-bf">Navy Body-Fat Estimator</button>
          </div>
          ${diaryPhotos.length >= 2 ? `
            <div class="field-grid-2">
              <select id="cmp-a" class="input">${diaryPhotos.map((p, i) => `<option value="${i}" ${(state.compareIdxA ?? 0) === i ? "selected" : ""}>Before: ${formatShortDate(p.date)}</option>`).join("")}</select>
              <select id="cmp-b" class="input">${diaryPhotos.map((p, i) => `<option value="${i}" ${(state.compareIdxB ?? diaryPhotos.length - 1) === i ? "selected" : ""}>After: ${formatShortDate(p.date)}</option>`).join("")}</select>
            </div>
            <div class="compare-stage" style="position:relative;aspect-ratio:3/4;max-width:340px;margin:6px auto;border-radius:16px;overflow:hidden;">
              <img src="${state.photoUrls.get(diaryPhotos[state.compareIdxA ?? 0].id) || ""}" alt="Before" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"/>
              <div id="cmp-after-wrap" style="position:absolute;inset:0;overflow:hidden;clip-path:inset(0 ${100 - (state.comparePct ?? 50)}% 0 0);">
                <img src="${state.photoUrls.get(diaryPhotos[state.compareIdxB ?? diaryPhotos.length - 1].id) || ""}" alt="After" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"/>
              </div>
            </div>
            <input id="cmp-range" type="range" min="0" max="100" value="${state.comparePct ?? 50}" style="width:100%;accent-color:var(--accent-bright);" />
          ` : `<p class="small">Save ${Math.max(0, 2 - diaryPhotos.length)} dated photo(s) on this device to compare side-by-side.</p>`}
        </div>
      </details>
    </div>

    <!-- Normal Clean Trend View -->
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <div class="kicker orange" style="margin:0;">Trends</div>
        <div class="chip-row" style="margin:0;">
          <button type="button" class="chip ${metric === "weight" ? "is-active" : ""}" data-cm="weight">Weight</button>
          <button type="button" class="chip ${metric === "waist" ? "is-active" : ""}" data-cm="waist">Waist</button>
          <button type="button" class="chip ${metric === "strength" ? "is-active" : ""}" data-cm="strength">Strength</button>
        </div>
      </div>
      <div class="chip-row">
        <button type="button" class="chip ${state.chartRange === "4w" ? "is-active" : ""}" data-cr="4w">4 Weeks</button>
        <button type="button" class="chip ${state.chartRange === "12w" ? "is-active" : ""}" data-cr="12w">12 Weeks</button>
        <button type="button" class="chip ${state.chartRange === "full" ? "is-active" : ""}" data-cr="full">All 6M</button>
      </div>
      ${metric === "strength" ? `
        <select id="chart-move-sel" class="input" style="margin-bottom:4px;">
          ${Object.values(state.training.movements).filter((m) => !m.unloadedDefault).map((m) => `<option value="${m.id}" ${(state.chartMoveId || "seated_chest_press") === m.id ? "selected" : ""}>${escapeHtml(m.name)}</option>`).join("")}
        </select>` : ""}
      ${chartHtml}
    </div>

    <!-- Clean Recent History -->
    <div class="card panel-solid">
      <div class="kicker gold">Recent Workouts (${doneWorkouts.length})</div>
      <div style="display:grid;gap:8px;margin-top:8px;">
        ${recentWorkouts.length ? recentWorkouts.map((w) => {
          const title = state.training.templates[w.sessionCode]?.title || w.sessionCode;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;background:rgba(14,9,12,0.52);border:1px solid rgba(255,240,224,0.12);">
              <div style="min-width:0;">
                <div style="font-size:14px;font-weight:760;">${formatShortDate(w.date)} · ${escapeHtml(title)}</div>
                <div class="small">${w.completedSets ? `${w.completedSets} exercise logs` : "Completed"}</div>
              </div>
              <button type="button" class="pill-btn" data-open-wrk="${w.id}">View</button>
            </div>`;
        }).join("") : `<p class="small">Complete your first sequence in Train to see history here.</p>`}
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

  root.querySelector("#ql-save-weight").onclick = async () => {
    const val = Number(state.quickWeightDraft.toFixed(1));
    const rec = { id: `meas_${Date.now()}`, date: todayKey, type: "weekly", weightKg: val, savedAt: new Date().toISOString() };
    await ctx.safeDbPut("measurements", rec);
    state.measurements.push(rec);
    state.measurements.sort((a, z) => a.date.localeCompare(z.date));
    if (navigator.vibrate) try { navigator.vibrate([12, 30, 12]); } catch {}
    ctx.launchHeartBurst();
    ctx.showToast(`Logged ${val} kg!`);
    renderProgressTab(root, state, ctx);
  };

  root.querySelector("#ql-open-full").onclick = () => ctx.openCheckInModal(todayKey, true);
  root.querySelector("#ql-open-bf").onclick = () => ctx.openNavyCalcModal();
  root.querySelector("#pd-upload-btn").onclick = () => ctx.triggerLocalPhotoUpload(`diary_${Date.now()}`, "diary");
  root.querySelectorAll("[data-cm]").forEach((btn) => { btn.onclick = () => { state.chartMetric = btn.dataset.cm; renderProgressTab(root, state, ctx); }; });
  root.querySelectorAll("[data-cr]").forEach((btn) => { btn.onclick = () => { state.chartRange = btn.dataset.cr; renderProgressTab(root, state, ctx); }; });
  root.querySelector("#chart-move-sel")?.addEventListener("change", (e) => { state.chartMoveId = e.target.value; renderProgressTab(root, state, ctx); });
  root.querySelectorAll("[data-open-wrk]").forEach((btn) => { btn.onclick = () => ctx.openWorkoutDetailModal(btn.dataset.openWrk); });

  const cmpR = root.querySelector("#cmp-range");
  if (cmpR) {
    cmpR.oninput = (e) => {
      state.comparePct = Number(e.target.value);
      root.querySelector("#cmp-after-wrap").style.clipPath = `inset(0 ${100 - state.comparePct}% 0 0)`;
    };
    root.querySelector("#cmp-a").onchange = (e) => { state.compareIdxA = Number(e.target.value); renderProgressTab(root, state, ctx); };
    root.querySelector("#cmp-b").onchange = (e) => { state.compareIdxB = Number(e.target.value); renderProgressTab(root, state, ctx); };
  }
}

export function openNavyCalcModalInline(openModal, closeModal, profileBaseline) {
  openModal(`
    <div class="modal-head"><h3>Body-Fat Tape Calculator</h3><button type="button" class="icon-btn" id="m-close">×</button></div>
    <p class="small">Enter relaxed cm values for a quick tape estimate.</p>
    <div class="field-grid-2">
      <div><label class="field-label" for="tc-h">Height (cm)</label><input id="tc-h" class="input" type="number" step="0.1" value="${profileBaseline.heightCm || 170}"/></div>
      <div><label class="field-label" for="tc-a">Navel waist (cm)</label><input id="tc-a" class="input" type="number" step="0.1" value="${profileBaseline.waistNavelCm || 98}"/></div>
    </div>
    <label class="field-label" for="tc-n">Neck below larynx (cm)</label><input id="tc-n" class="input" type="number" step="0.1" placeholder="38"/>
    <button type="button" class="btn btn-primary btn-block" style="margin-top:12px;" id="tc-run">Calculate</button>
    <div id="tc-out" style="margin-top:10px;font-weight:800;color:var(--marigold);"></div>
  `, (sh) => {
    sh.querySelector("#m-close").onclick = closeModal;
    sh.querySelector("#tc-run").onclick = () => {
      const res = calculateNavyBodyFat({ heightCm: sh.querySelector("#tc-h").value, navelCm: sh.querySelector("#tc-a").value, neckCm: sh.querySelector("#tc-n").value });
      sh.querySelector("#tc-out").textContent = res.value != null ? `Estimated body fat: ${res.value}%` : res.error;
    };
  });
}
