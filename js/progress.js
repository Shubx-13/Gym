/* ==========================================================================
   GYM 2027 — Progress Module
   - Study-style Apple Activity Rings & Fitness Calculators
   - 4w / 12w / 6m Interactive SVG Line Charts + Table Alternative
   - Personalized Weight, Steps, Shoulder & 12-Site Body Tracker
   - Muscle Recovery Heatmap SVG & Honest Achievement Badges
   - Private Photo Diary + Interactive Before/After Comparison Slider
   - Multi-filter History (date, machine, exercise, muscle group, type)
   - Weekly, Monthly & Final 30 June Self-Reviews
   ========================================================================== */

import {
  CYCLE_START, escapeHtml, formatShortDate, formatLongDate, formatMmSs,
  calculateNavyBodyFat, computeFixedAdherence, computeChallengeState,
  getCycleStatus, computeMuscleLoadMap, computeAchievementBadges, getMoveMuscleGroup
} from "./core.js";

function buildLineChartHtml(title, unit, points, idKey, color = "#fb923c") {
  if (points.length < 2) {
    return `
      <div class="chart-box">
        <div style="font-weight:750;font-size:14px;">${escapeHtml(title)}</div>
        <div class="small" style="margin-top:6px;">Need two readings to compare.${points.length === 1 ? ` Latest: <strong>${points[0].value} ${unit}</strong> (${formatShortDate(points[0].date)})` : " Zero readings yet."}</div>
      </div>`;
  }
  const vals = points.map((p) => p.value);
  const minV = Math.min(...vals), maxV = Math.max(...vals);
  const span = Math.max(0.5, maxV - minV);
  const W = 300, H = 108, pad = 16;
  const coords = points.map((p, i) => ({
    ...p,
    x: pad + (i / (points.length - 1)) * (W - pad * 2),
    y: H - pad - ((p.value - minV) / span) * (H - pad * 2)
  }));
  const d = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const delta = points[points.length - 1].value - points[0].value;
  return `
    <div class="chart-box">
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <strong style="font-size:14px;">${escapeHtml(title)}</strong>
        <span class="small tabular" style="color:${color};">${points[points.length - 1].value} ${unit} (${delta >= 0 ? "+" : ""}${delta.toFixed(1)})</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(title)} chart">
        <path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
        ${coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="5" fill="${color}" stroke="#130d10" stroke-width="1.6" style="cursor:pointer;" data-dot-tip="${idKey}" data-dot-text="${escapeHtml(formatShortDate(c.date) + ": " + c.value + " " + unit)}" tabindex="0" role="button" aria-label="${escapeHtml(formatShortDate(c.date) + ": " + c.value + " " + unit)}"/>`).join("")}
      </svg>
      <div class="chart-tooltip" id="tip-${idKey}">Tap any dot for date &amp; exact reading.</div>
      <details style="margin-top:4px;"><summary class="small" style="cursor:pointer;">Table view</summary>
        <table class="data-table"><thead><tr><th>Date</th><th>Value</th></tr></thead>
          <tbody>${points.map((p) => `<tr><td>${formatShortDate(p.date)}</td><td class="tabular">${p.value} ${unit}</td></tr>`).join("")}</tbody>
        </table>
      </details>
    </div>`;
}

export function renderProgressTab(root, state, ctx) {
  const sub = state.progressSubTab || "overview";
  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Progress Dashboard · 1 Jan – 30 Jun 2027</div>
      <div class="chip-scroll">
        <button type="button" class="chip ${sub === "overview" ? "is-active" : ""}" data-psub="overview">Rings &amp; Charts</button>
        <button type="button" class="chip ${sub === "body" ? "is-active" : ""}" data-psub="body">Body &amp; Steps</button>
        <button type="button" class="chip ${sub === "muscles" ? "is-active" : ""}" data-psub="muscles">Muscles &amp; Badges</button>
        <button type="button" class="chip ${sub === "history" ? "is-active" : ""}" data-psub="history">History</button>
        <button type="button" class="chip ${sub === "review" ? "is-active" : ""}" data-psub="review">Reviews</button>
      </div>
    </div>
    <div id="progress-sub-root"></div>
  `;
  root.querySelectorAll("[data-psub]").forEach((b) => {
    b.onclick = () => { state.progressSubTab = b.dataset.psub; renderProgressTab(root, state, ctx); };
  });
  const body = root.querySelector("#progress-sub-root");
  if (sub === "overview") renderOverview(body, state, ctx);
  else if (sub === "body") renderBodyAndSteps(body, state, ctx);
  else if (sub === "muscles") renderMusclesAndBadges(body, state, ctx);
  else if (sub === "history") renderHistory(body, state, ctx);
  else renderReviews(body, state, ctx);
}

function renderOverview(root, state, ctx) {
  const todayKey = ctx.getTodayKey();
  const cycle = getCycleStatus(todayKey);
  const fixedAdh = computeFixedAdherence(state.calendar.days, state.workouts, todayKey);
  const challenge = computeChallengeState(state.attendance, todayKey, state.profile.challengeStartCredits || 15, state.profile.challengeTargetCredits || 21);
  const doneWorkouts = state.workouts.filter((w) => w.status === "completed");
  const strengthCnt = doneWorkouts.filter((w) => w.sessionCode !== "R").length;
  const easyCnt = doneWorkouts.filter((w) => w.sessionCode === "R").length;

  // Weekly target ring
  const dayMeta = ctx.getDayMeta(todayKey) || state.calendar.days[0];
  const wkDays = state.calendar.days.filter((d) => d.weekId === dayMeta.weekId);
  const wkSet = new Set(wkDays.map((d) => d.date));
  const wkDone = new Set(doneWorkouts.filter((w) => wkSet.has(w.date)).map((w) => w.date)).size;
  const wkTarget = dayMeta.phase === 3 ? (dayMeta.flexWeekTarget || 3) : Math.max(1, wkDays.filter((d) => d.plannedSlot !== "REST" && d.plannedSlot !== "UNASSIGNED").length);

  // Total cycle planned approx 8 + 35 + ~58 = ~101 sessions
  const overallWorkPct = Math.min(1, doneWorkouts.length / 101);
  const rings = [
    { r: 72, color: "#fb923c", pct: cycle.fraction, label: "Cycle Days", val: `${cycle.dayNumber}/181`, sub: cycle.phaseLabel },
    { r: 58, color: "#fbbf24", pct: overallWorkPct, label: "Workouts", val: `${doneWorkouts.length} done`, sub: `${strengthCnt} strength · ${easyCnt} easy` },
    { r: 44, color: "#f472b6", pct: Math.min(1, wkDone / wkTarget), label: "This Week", val: `${wkDone}/${wkTarget}`, sub: `${Math.max(0, wkTarget - wkDone)} remaining` },
    { r: 30, color: "#38bdf8", pct: challenge.creditedCount / challenge.targetCredits, label: "21-Day Pass", val: `${challenge.creditedCount}/21`, sub: challenge.completed ? "Challenge complete ✓" : `${challenge.remaining} left` }
  ];
  const svgRings = rings.map((rg) => {
    const c = 2 * Math.PI * rg.r;
    return `<circle class="ring-track" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9"/>
            <circle class="ring-prog" cx="84" cy="84" r="${rg.r}" stroke="${rg.color}" stroke-width="9" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - Math.max(0.02, rg.pct))).toFixed(2)}"/>`;
  }).join("");

  // Calculators (Section 11)
  const b = state.profile.baseline;
  const weightEntries = state.measurements.filter((m) => m.weightKg != null);
  const latestW = weightEntries[weightEntries.length - 1]?.weightKg ?? null;
  const prevW = weightEntries.length >= 2 ? weightEntries[weightEntries.length - 2].weightKg : null;
  const wDeltaBase = latestW != null && b.weightKg != null ? (latestW - b.weightKg).toFixed(1) : "—";
  const wDeltaPrev = latestW != null && prevW != null ? (latestW - prevW).toFixed(1) : "—";
  const waistEntries = state.measurements.filter((m) => m.waistNavelCm != null);
  const latestWaist = waistEntries[waistEntries.length - 1]?.waistNavelCm ?? null;
  const waistDelta = latestWaist != null && b.waistNavelCm != null ? (latestWaist - b.waistNavelCm).toFixed(1) : "—";

  const cutDays = state.chartRange === "4w" ? 28 : (state.chartRange === "12w" ? 84 : 999);
  const inRange = (dk) => cutDays === 999 || ((new Date(todayKey) - new Date(dk)) / 86400000 <= cutDays);
  const mf = state.measurements.filter((m) => inRange(m.date));
  const wPts = mf.filter((m) => m.weightKg != null).map((m) => ({ date: m.date, value: Number(m.weightKg) }));
  const waistPts = mf.filter((m) => m.waistNavelCm != null).map((m) => ({ date: m.date, value: Number(m.waistNavelCm) }));
  const chestPts = mf.filter((m) => m.chestCm != null).map((m) => ({ date: m.date, value: Number(m.chestCm) }));
  const stepPts = mf.filter((m) => m.steps != null).map((m) => ({ date: m.date, value: Number(m.steps) }));
  const bfPts = state.settings.bodyFatCalcEnabled
    ? mf.map((m) => ({ date: m.date, value: calculateNavyBodyFat({ heightCm: m.heightCm, navelCm: m.waistNavelCm, neckCm: m.neckCm }).value })).filter((p) => p.value != null)
    : [];

  const moveSel = state.chartMoveId || "seated_chest_press";
  const strPts = ctx.getComparableSessionsForMove(moveSel).filter((s) => s.weight != null && inRange(s.date)).map((s) => ({ date: s.date, value: s.weight }));
  const moveOptions = Object.values(state.training.movements).filter((m) => !m.unloadedDefault);

  root.innerHTML = `
    <div class="card panel-solid">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;">
        <h3>Mastery Rings</h3>
        <span class="tabular" style="font-size:22px;font-weight:850;color:#fde68a;">${Math.round(overallWorkPct * 100)}%</span>
      </div>
      <div class="rings-body">
        <div class="rings-svg-wrap">
          <svg viewBox="0 0 168 168" aria-label="Study-style concentric progress rings">${svgRings}</svg>
          <div class="rings-center"><div class="big tabular">${Math.round(overallWorkPct * 100)}%</div><div class="cap">DONE</div></div>
        </div>
        <div class="ring-legend">
          ${rings.map((rg) => `<div class="legend-item"><span class="legend-dot" style="background:${rg.color}"></span><div style="flex:1;min-width:0;"><div class="legend-top"><span>${rg.label}</span><span class="tabular" style="color:${rg.color}">${rg.val}</span></div><div class="legend-sub">${escapeHtml(rg.sub)}</div></div></div>`).join("")}
        </div>
      </div>

      <div class="stats-row-4" style="margin-top:14px;">
        <div class="stat-box"><div class="stat-val tabular">${wDeltaBase === "—" ? "—" : `${wDeltaBase} kg`}</div><div class="stat-lbl">Weight vs 79.1</div></div>
        <div class="stat-box"><div class="stat-val tabular">${wDeltaPrev === "—" ? "—" : `${wDeltaPrev} kg`}</div><div class="stat-lbl">Weight vs prev</div></div>
        <div class="stat-box"><div class="stat-val tabular">${waistDelta === "—" ? "—" : `${waistDelta} cm`}</div><div class="stat-lbl">Waist vs 98</div></div>
        <div class="stat-box"><div class="stat-val tabular">${fixedAdh.pct == null ? "—" : `${fixedAdh.pct}%`}</div><div class="stat-lbl">Adherence</div></div>
      </div>
      <p class="small">Adherence = completed planned visits ÷ due eligible slots (${fixedAdh.completedSlots}/${fixedAdh.dueSlots}). Baseline 31 Dec 2026 stays outside Jan–Jun workout counts.</p>
    </div>

    <div class="card panel-solid">
      <div class="kicker orange">Trends &amp; Graphs</div>
      <div class="chip-row">
        <button type="button" class="chip ${state.chartRange === "4w" ? "is-active" : ""}" data-cr="4w">4 weeks</button>
        <button type="button" class="chip ${state.chartRange === "12w" ? "is-active" : ""}" data-cr="12w">12 weeks</button>
        <button type="button" class="chip ${state.chartRange === "full" ? "is-active" : ""}" data-cr="full">Full 6 months</button>
      </div>
      ${buildLineChartHtml("Weight", "kg", wPts, "weight", "#fb923c")}
      ${buildLineChartHtml("Waist at navel", "cm", waistPts, "waist", "#fbbf24")}
      ${buildLineChartHtml("Chest circumference", "cm", chestPts, "chest", "#f472b6")}
      ${buildLineChartHtml("Daily steps", "steps", stepPts, "steps", "#38bdf8")}
      ${state.settings.bodyFatCalcEnabled ? buildLineChartHtml("Estimated body fat · tape method", "%", bfPts, "bf", "#e5a97c") : ""}
      <div style="margin-top:8px;">
        <label class="field-label" for="chart-move-sel">Comparable exercise strength</label>
        <select id="chart-move-sel" class="input">
          ${moveOptions.map((m) => `<option value="${m.id}" ${moveSel === m.id ? "selected" : ""}>${escapeHtml(m.name)}</option>`).join("")}
        </select>
      </div>
      ${buildLineChartHtml("Strength progression (same load basis)", "kg", strPts, "str", "#fb923c")}
    </div>
  `;

  root.querySelectorAll("[data-cr]").forEach((b) => { b.onclick = () => { state.chartRange = b.dataset.cr; renderOverview(root, state, ctx); }; });
  root.querySelector("#chart-move-sel").onchange = (e) => { state.chartMoveId = e.target.value; renderOverview(root, state, ctx); };
  root.querySelectorAll("[data-dot-tip]").forEach((dot) => {
    const show = () => { const el = root.querySelector(`#tip-${dot.dataset.dotTip}`); if (el) el.textContent = dot.dataset.dotText; };
    dot.addEventListener("click", show);
    dot.addEventListener("focus", show);
  });
}

function renderBodyAndSteps(root, state, ctx) {
  const b = state.profile.baseline;
  const todayKey = ctx.getTodayKey();
  const baseBf = calculateNavyBodyFat({ heightCm: b.heightCm, navelCm: b.waistNavelCm, neckCm: b.neckCm });
  const diaryPhotos = state.photos.filter((p) => p.kind === "diary").sort((a, z) => (a.date || "").localeCompare(z.date || ""));
  const beforeIdx = Math.min(state.compareIdxA ?? 0, Math.max(0, diaryPhotos.length - 1));
  const afterIdx = Math.min(state.compareIdxB ?? Math.max(0, diaryPhotos.length - 1), Math.max(0, diaryPhotos.length - 1));
  const pctSlider = state.comparePct ?? 50;

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Personalized Starting Point (31 Dec 2026)</div>
      <div class="stats-row-4">
        <div class="stat-box"><div class="stat-val tabular">${b.weightKg ?? "—"} kg</div><div class="stat-lbl">Start weight</div></div>
        <div class="stat-box"><div class="stat-val tabular">~${b.heightCm ?? "—"} cm</div><div class="stat-lbl">${b.heightVerified ? "Height" : "Unverified"}</div></div>
        <div class="stat-box"><div class="stat-val tabular">${b.waistNavelCm ?? "—"} cm</div><div class="stat-lbl">Navel waist</div></div>
        <div class="stat-box"><div class="stat-val tabular">${b.waistbandCm ?? "—"} cm</div><div class="stat-lbl">Lower waist</div></div>
      </div>
      <p class="small">Body fat: <strong>${baseBf.value != null ? `${baseBf.value}%` : "Awaiting neck & monthly check-in"}</strong> · Priorities: Chest highest, Forearms/Thighs/Calves 8.5, Back/Shoulders/Abs 7. <button type="button" class="pill-btn" id="bd-edit-base">Edit baseline</button></p>
    </div>

    <div class="card panel-solid">
      <div class="kicker sky">Quick Log · Sunday Weight &amp; Daily Steps</div>
      <div class="field-grid-2">
        <div><label class="field-label" for="ql-date">Date</label><input id="ql-date" class="input" type="date" value="${todayKey}"/></div>
        <div><label class="field-label" for="ql-weight">Weight (kg)</label><input id="ql-weight" class="input" type="number" step="0.1" inputmode="decimal" placeholder="e.g. 78.6"/></div>
        <div><label class="field-label" for="ql-steps">Daily steps</label><input id="ql-steps" class="input" type="number" step="100" inputmode="numeric" placeholder="e.g. 6500"/></div>
        <div style="display:flex;align-items:flex-end;"><button type="button" class="btn btn-primary btn-block" id="ql-save">Save reading</button></div>
      </div>
      <div class="btn-row" style="margin-top:6px;">
        <button type="button" class="btn btn-sky btn-sm" id="bd-open-monthly">+ Log full 12-site monthly check-in (incl. Shoulders)</button>
        <button type="button" class="btn btn-sm" id="bd-open-calc">Tape BF calculator</button>
      </div>
    </div>

    <div class="card panel-solid">
      <div class="kicker gold">Measurement History (Editable)</div>
      ${state.measurements.length ? `
        <table class="data-table">
          <thead><tr><th>Date</th><th>Type</th><th>Weight</th><th>Navel</th><th>Shoulder</th><th>Steps</th><th></th></tr></thead>
          <tbody>
            ${state.measurements.slice().reverse().map((m) => `
              <tr>
                <td>${formatShortDate(m.date)}</td>
                <td>${escapeHtml(m.type)}</td>
                <td class="tabular">${m.weightKg ?? "—"}</td>
                <td class="tabular">${m.waistNavelCm ?? "—"}</td>
                <td class="tabular">${m.shouldersCm ?? "—"}</td>
                <td class="tabular">${m.steps ?? "—"}</td>
                <td><button type="button" class="pill-btn" data-del-meas="${m.id}" aria-label="Delete reading">×</button></td>
              </tr>`).join("")}
          </tbody>
        </table>
      ` : `<p class="small">No Jan–Jun measurements logged yet. Save your first Sunday weight or steps above.</p>`}
    </div>

    <div class="card panel-solid">
      <div class="kicker orange">Private Transformation Photos &amp; Before/After Slider</div>
      <p class="small">Stored privately on this device only (never compulsory, separate from gym machine photos).</p>
      <div class="btn-row" style="margin-top:8px;">
        <button type="button" class="btn btn-primary btn-sm" id="pd-upload-btn">+ Add dated photo</button>
      </div>
      ${diaryPhotos.length >= 2 ? `
        <div class="field-grid-2" style="margin-top:10px;">
          <div>
            <label class="field-label" for="cmp-a">Before photo</label>
            <select id="cmp-a" class="input">${diaryPhotos.map((p, i) => `<option value="${i}" ${i === beforeIdx ? "selected" : ""}>${formatShortDate(p.date)} (${i + 1})</option>`).join("")}</select>
          </div>
          <div>
            <label class="field-label" for="cmp-b">After photo</label>
            <select id="cmp-b" class="input">${diaryPhotos.map((p, i) => `<option value="${i}" ${i === afterIdx ? "selected" : ""}>${formatShortDate(p.date)} (${i + 1})</option>`).join("")}</select>
          </div>
        </div>
        <div class="compare-stage" id="cmp-stage">
          <img src="${state.photoUrls.get(diaryPhotos[beforeIdx].id) || ""}" alt="Before photo" />
          <div class="compare-after-wrap" id="cmp-after-wrap" style="clip-path: inset(0 ${100 - pctSlider}% 0 0);">
            <img src="${state.photoUrls.get(diaryPhotos[afterIdx].id) || ""}" alt="After photo" />
          </div>
          <div class="compare-divider" id="cmp-divider" style="left:${pctSlider}%;"><div class="compare-knob">↔</div></div>
        </div>
        <input id="cmp-range" type="range" min="0" max="100" value="${pctSlider}" aria-label="Before and after slider" style="width:100%;accent-color:var(--accent-bright);" />
      ` : `<p class="small" style="margin-top:8px;">Upload ${Math.max(0, 2 - diaryPhotos.length)} more dated photo(s) to unlock the interactive Before/After comparison slider.</p>`}
    </div>

    <div class="card glass">
      <div class="kicker">Measurement guide &amp; discreet health note</div>
      <p class="small" style="margin:0;">Measure relaxed, tape level, navel after normal exhale. Keep <strong>navel</strong> separate from <strong>lower waistband</strong>. See a doctor for any distinct lump, persistent pain, nipple discharge, skin changes, concerning enlargement, or unexplained ~14–15 kg 6-month gain.</p>
    </div>
  `;

  root.querySelector("#bd-edit-base").onclick = ctx.openBaselineEditor;
  root.querySelector("#bd-open-monthly").onclick = () => ctx.openCheckInModal(todayKey, true);
  root.querySelector("#bd-open-calc").onclick = () => ctx.openNavyCalcModal();
  root.querySelector("#pd-upload-btn").onclick = () => ctx.triggerLocalPhotoUpload(`diary_${Date.now()}`, "diary");

  root.querySelector("#ql-save").onclick = async () => {
    const dk = root.querySelector("#ql-date").value || todayKey;
    const wRaw = root.querySelector("#ql-weight").value.trim();
    const sRaw = root.querySelector("#ql-steps").value.trim();
    if (!wRaw && !sRaw) { ctx.showToast("Enter weight (kg) or steps."); return; }
    const rec = {
      id: `meas_${Date.now()}`,
      date: dk,
      type: wRaw ? "weekly" : "steps",
      weightKg: wRaw ? Number(wRaw) : null,
      steps: sRaw ? parseInt(sRaw, 10) : null,
      savedAt: new Date().toISOString()
    };
    await ctx.safeDbPut("measurements", rec);
    state.measurements.push(rec);
    state.measurements.sort((a, z) => a.date.localeCompare(z.date));
    ctx.showToast("Saved!");
    renderBodyAndSteps(root, state, ctx);
  };

  root.querySelectorAll("[data-del-meas]").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Delete this measurement entry?")) return;
      await ctx.dbDelete("measurements", btn.dataset.delMeas);
      state.measurements = state.measurements.filter((m) => m.id !== btn.dataset.delMeas);
      renderBodyAndSteps(root, state, ctx);
    };
  });

  const cmpR = root.querySelector("#cmp-range");
  if (cmpR) {
    const updateSlider = (val) => {
      state.comparePct = val;
      root.querySelector("#cmp-after-wrap").style.clipPath = `inset(0 ${100 - val}% 0 0)`;
      root.querySelector("#cmp-divider").style.left = `${val}%`;
    };
    cmpR.oninput = (e) => updateSlider(Number(e.target.value));
    root.querySelector("#cmp-a").onchange = (e) => { state.compareIdxA = Number(e.target.value); renderBodyAndSteps(root, state, ctx); };
    root.querySelector("#cmp-b").onchange = (e) => { state.compareIdxB = Number(e.target.value); renderBodyAndSteps(root, state, ctx); };
  }
}

function renderMusclesAndBadges(root, state, ctx) {
  const todayKey = ctx.getTodayKey();
  const load = computeMuscleLoadMap(state.sets, todayKey);
  const challenge = computeChallengeState(state.attendance, todayKey);
  const badges = computeAchievementBadges({ workouts: state.workouts, challenge, measurements: state.measurements, equipmentMeta: state.equipmentMeta, todayKey });

  const fillCol = (g) => {
    const item = load[g];
    if (!item || item.sets === 0) return "rgba(255,240,224,0.16)";
    if (item.sets >= 4) return "#e86a33";
    if (item.sets >= 2) return "#fb923c";
    return "#fbbf24";
  };

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Muscle Recovery Heatmap (last 7 days)</div>
      <p class="small">Intensity reflects logged sets over the past 7 days. Protected right shoulder stays shaded with caution.</p>
      <div style="display:grid;grid-template-columns:130px minmax(0,1fr);gap:14px;align-items:center;margin-top:10px;">
        <svg viewBox="0 0 120 220" style="width:100%;max-width:130px;margin:0 auto;" role="img" aria-label="Body muscle recovery heatmap">
          <circle cx="60" cy="22" r="13" fill="rgba(255,240,224,0.16)" stroke="rgba(255,240,224,0.35)"/>
          <rect x="34" y="42" width="52" height="28" rx="8" fill="${fillCol("Chest")}" stroke="rgba(255,255,255,0.28)"/>
          <circle cx="28" cy="48" r="10" fill="#fb7185" fill-opacity="0.35" stroke="#fb7185"/>
          <circle cx="92" cy="48" r="10" fill="${fillCol("Shoulders")}" stroke="rgba(255,255,255,0.28)"/>
          <rect x="18" y="62" width="12" height="28" rx="5" fill="${fillCol("Arms")}"/>
          <rect x="90" y="62" width="12" height="28" rx="5" fill="${fillCol("Arms")}"/>
          <rect x="16" y="92" width="11" height="26" rx="5" fill="${fillCol("Forearms")}"/>
          <rect x="93" y="92" width="11" height="26" rx="5" fill="${fillCol("Forearms")}"/>
          <rect x="39" y="74" width="42" height="36" rx="7" fill="${fillCol("Core")}" stroke="rgba(255,255,255,0.24)"/>
          <rect x="37" y="114" width="20" height="48" rx="7" fill="${fillCol("Thighs")}" stroke="rgba(255,255,255,0.24)"/>
          <rect x="63" y="114" width="20" height="48" rx="7" fill="${fillCol("Thighs")}" stroke="rgba(255,255,255,0.24)"/>
          <rect x="39" y="166" width="16" height="40" rx="6" fill="${fillCol("Calves")}"/>
          <rect x="65" y="166" width="16" height="40" rx="6" fill="${fillCol("Calves")}"/>
        </svg>
        <div style="display:grid;gap:6px;font-size:12.5px;">
          ${Object.entries(load).map(([name, info]) => `
            <div style="display:flex;justify-content:space-between;gap:6px;border-bottom:1px solid rgba(255,240,224,0.08);padding-bottom:4px;">
              <strong>${name}</strong>
              <span class="tabular small">${info.sets} sets · ${info.caution ? "Protect" : info.recovery}</span>
            </div>`).join("")}
        </div>
      </div>
    </div>

    <div class="card panel-solid">
      <div class="kicker gold">Honest Milestone Badges</div>
      <p class="small">Unlocked strictly from verified workouts, gym-confirmed visits, and check-ins.</p>
      <div class="badge-grid">
        ${badges.map((bg) => `
          <div class="ach-card ${bg.earned ? "earned" : ""}">
            <div style="font-size:13.5px;font-weight:800;color:${bg.earned ? "#fde68a" : "var(--text-secondary)"};">${bg.earned ? "🏆 " : "🔒 "}${escapeHtml(bg.title)}</div>
            <div class="small" style="margin-top:3px;">${escapeHtml(bg.desc)}</div>
          </div>`).join("")}
      </div>
    </div>
  `;
}

function renderHistory(root, state, ctx) {
  const fType = state.histFilterType || "ALL";
  const fArea = state.histFilterArea || "ALL";
  const fMachine = state.histFilterMachine || "ALL";
  const q = (state.historyFilter || "").trim().toLowerCase();

  const matchingWorkouts = state.workouts
    .slice()
    .sort((a, b) => (b.completedAt || b.date).localeCompare(a.completedAt || a.date))
    .filter((w) => {
      if (fType !== "ALL" && w.sessionCode !== fType) return false;
      const wSets = state.sets.filter((s) => s.workoutId === w.id);
      if (fMachine !== "ALL" && !wSets.some((s) => s.machineId === fMachine)) return false;
      if (fArea !== "ALL" && !wSets.some((s) => getMoveMuscleGroup(s.moveId).primary === fArea)) return false;
      if (q) {
        const hay = `${w.date} ${w.sessionCode} ${w.note || ""} ${wSets.map((s) => s.moveName).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker orange">Workout History &amp; Personal Records</div>
      <input class="input" id="hist-search" placeholder="Search date (YYYY-MM-DD), exercise, or note…" value="${escapeHtml(state.historyFilter || "")}" />
      <div class="field-grid-2" style="margin-top:8px;">
        <select id="hist-type" class="input">
          <option value="ALL">All workout types</option>
          ${["A", "B", "C", "L1", "L2", "R"].map((t) => `<option value="${t}" ${fType === t ? "selected" : ""}>${t}</option>`).join("")}
        </select>
        <select id="hist-area" class="input">
          <option value="ALL">All muscle groups</option>
          ${["Chest", "Back", "Thighs", "Calves", "Arms", "Forearms", "Core", "Glutes"].map((g) => `<option value="${g}" ${fArea === g ? "selected" : ""}>${g}</option>`).join("")}
        </select>
      </div>
      <select id="hist-mach" class="input" style="margin-top:4px;">
        <option value="ALL">All machines (M01–M25)</option>
        ${state.equipment.machines.map((m) => `<option value="${m.id}" ${fMachine === m.id ? "selected" : ""}>${m.id} · ${escapeHtml(m.name)}</option>`).join("")}
      </select>

      <div style="margin-top:12px;display:grid;gap:8px;">
        ${matchingWorkouts.length ? matchingWorkouts.map((w) => `
          <div class="day-row">
            <div class="day-meta">
              <div class="day-title">${formatShortDate(w.date)} · ${escapeHtml(w.sessionCode)} <span class="badge ${w.status === "completed" ? "emerald" : "gold"}">${escapeHtml(w.status)}</span></div>
              <div class="day-sub">${w.completedSets || 0} sets · ${formatMmSs(w.elapsedSec || 0)} total / ${formatMmSs(w.activeSec || 0)} active${w.studyFocusRating ? ` · Study ${w.studyFocusRating}/5` : ""}</div>
            </div>
            <button type="button" class="pill-btn" data-open-wrk="${w.id}">Open</button>
          </div>
        `).join("") : `<p class="small">No matching workouts logged yet.</p>`}
      </div>
    </div>
  `;
  root.querySelector("#hist-search").oninput = (e) => { state.historyFilter = e.target.value; renderHistory(root, state, ctx); };
  root.querySelector("#hist-type").onchange = (e) => { state.histFilterType = e.target.value; renderHistory(root, state, ctx); };
  root.querySelector("#hist-area").onchange = (e) => { state.histFilterArea = e.target.value; renderHistory(root, state, ctx); };
  root.querySelector("#hist-mach").onchange = (e) => { state.histFilterMachine = e.target.value; renderHistory(root, state, ctx); };
  root.querySelectorAll("[data-open-wrk]").forEach((b) => { b.onclick = () => ctx.openWorkoutDetailModal(b.dataset.openWrk); });
}

function renderReviews(root, state, ctx) {
  const done = state.workouts.filter((w) => w.status === "completed");
  const wMeas = state.measurements.filter((m) => m.weightKg != null);
  const nMeas = state.measurements.filter((m) => m.waistNavelCm != null);
  const dW = wMeas.length ? (wMeas[wMeas.length - 1].weightKg - state.profile.baseline.weightKg).toFixed(1) : "—";
  const dN = nMeas.length ? (nMeas[nMeas.length - 1].waistNavelCm - state.profile.baseline.waistNavelCm).toFixed(1) : "—";
  const getNote = (id) => state.notes.find((n) => n.id === id)?.text || "";

  root.innerHTML = `
    <div class="card panel-solid">
      <div class="kicker sky">Weekly Self-Introspection</div>
      <p class="small">Energy levels, workout consistency, study concentration, pain/discomfort, and machine difficulties.</p>
      <textarea id="rev-wk" placeholder="This week's energy, study focus, awkward machines…">${escapeHtml(getNote("weekly_review_latest"))}</textarea>
      <button type="button" class="btn btn-sky btn-sm" style="margin-top:8px;" data-save-note="weekly_review_latest" data-src="rev-wk">Save weekly review</button>
    </div>

    <div class="card panel-solid">
      <div class="kicker gold">Monthly Self-Introspection</div>
      <p class="small">Body measurement changes, strength wins, recovery experience, T-shirt fitting, exercises needing work, machines learned.</p>
      <textarea id="rev-mo" placeholder="Monthly measurement &amp; clothing fit reflection…">${escapeHtml(getNote("monthly_review_latest"))}</textarea>
      <button type="button" class="btn btn-gold btn-sm" style="margin-top:8px;" data-save-note="monthly_review_latest" data-src="rev-mo">Save monthly review</button>
    </div>

    <div class="card panel-solid">
      <div class="kicker orange">30 June 2027 · Final 6-Month Self-Review</div>
      <div class="stats-row">
        <div class="stat-box"><div class="stat-val tabular">${done.length}</div><div class="stat-lbl">Completed</div></div>
        <div class="stat-box"><div class="stat-val tabular">${dW === "—" ? "—" : `${dW} kg`}</div><div class="stat-lbl">Weight Δ</div></div>
        <div class="stat-box"><div class="stat-val tabular">${dN === "—" ? "—" : `${dN} cm`}</div><div class="stat-lbl">Waist Δ</div></div>
      </div>
      <p class="small">Compare start vs current physique, waist &amp; chest changes, strength milestones, phase consistency, sleep &amp; IPMAT impact, what worked/didn't, and foundation for July–December.</p>
      <textarea id="rev-jun" style="min-height:120px;" placeholder="Final 6-month reflection before July–December planning…">${escapeHtml(getNote("june_2027_review"))}</textarea>
      <div class="btn-row" style="margin-top:10px;">
        <button type="button" class="btn btn-primary btn-sm" data-save-note="june_2027_review" data-src="rev-jun">Save June review</button>
        <button type="button" class="btn btn-sm" id="rev-export-btn">Export review (.txt)</button>
      </div>
    </div>
  `;

  root.querySelectorAll("[data-save-note]").forEach((btn) => {
    btn.onclick = async () => {
      const text = root.querySelector(`#${btn.dataset.src}`).value.trim();
      const rec = { id: btn.dataset.saveNote, date: ctx.getTodayKey(), text, updatedAt: new Date().toISOString() };
      await ctx.safeDbPut("notes", rec);
      state.notes = state.notes.filter((n) => n.id !== rec.id);
      state.notes.push(rec);
      ctx.showToast("Review saved.");
    };
  });
  root.querySelector("#rev-export-btn").onclick = () => {
    const txt = `GYM 2027 FINAL REVIEW (1 Jan – 30 Jun 2027)\nCompleted workouts: ${done.length}\nWeight Δ: ${dW} kg\nWaist Δ: ${dN} cm\n\nWeekly:\n${root.querySelector("#rev-wk").value}\n\nMonthly:\n${root.querySelector("#rev-mo").value}\n\n30 June Final:\n${root.querySelector("#rev-jun").value}`;
    ctx.downloadTextFile("gym-2027-review.txt", txt, "text/plain");
  };
}
