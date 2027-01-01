/* ==========================================================================
   GPU-Smooth Live Motion Engine on POCO_F6_IIM_Indore_Kabir_Wallpaper_1220x2712
   Renders directly on the static mobile portrait wallpaper across ALL screens:
   - Real pixel-strip wind ripple across the Indian flag crest
   - Organic breeze sway on the wildflower meadow & astronaut layer
   - Drifting feathered sky clouds, golden wind ribbons & sunlit god-rays
   - Floating wildflower petals & luminous golden pollen motes
   ========================================================================== */

let started = false;

export function initLiveWallpaper() {
  if (started) return;
  const layer = document.querySelector(".wallpaper-layer");
  const baseImg = layer?.querySelector(".wallpaper-portrait-bg");
  const cv = document.getElementById("wallpaper-fx-canvas");
  if (!layer || !cv || !baseImg) return;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  started = true;

  let imgReady = false;
  const reveal = () => {
    imgReady = true;
    layer.classList.add("is-bg-ready");
  };
  if (baseImg.complete && baseImg.naturalWidth > 0) {
    if (baseImg.decode) baseImg.decode().then(reveal).catch(reveal);
    else reveal();
  } else {
    baseImg.addEventListener("load", reveal, { once: true });
    baseImg.addEventListener("error", reveal, { once: true });
    setTimeout(reveal, 900);
  }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return;

  layer.classList.add("is-living");

  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener("resize", resize, { passive: true });

  const clouds = Array.from({ length: 6 }, (_, i) => ({
    x: (i / 6) * 1.4 - 0.2,
    y: 0.05 + Math.random() * 0.16,
    w: 0.24 + Math.random() * 0.22,
    h: 0.048 + Math.random() * 0.05,
    sp: 0.008 + Math.random() * 0.007,
    a: 0.10 + Math.random() * 0.09,
    ph: Math.random() * Math.PI * 2,
    warm: i % 2 === 0
  }));

  const gusts = Array.from({ length: 8 }, () => ({
    x: Math.random() * 1.3 - 0.15,
    y: 0.20 + Math.random() * 0.58,
    len: 0.18 + Math.random() * 0.20,
    sp: 0.052 + Math.random() * 0.06,
    amp: 9 + Math.random() * 14,
    ph: Math.random() * Math.PI * 2,
    a: 0.08 + Math.random() * 0.10,
    lw: 1.0 + Math.random() * 1.15
  }));

  const petalCols = ["#fb7185", "#fbbf24", "#f472b6", "#fb923c", "#fde68a", "#fff7ed"];
  const petals = Array.from({ length: 34 }, () => {
    const depth = 0.45 + Math.random() * 0.85;
    return {
      x: Math.random(),
      y: 0.16 + Math.random() * 0.82,
      sz: (2.8 + Math.random() * 4.0) * depth,
      vx: (0.016 + Math.random() * 0.024) * depth,
      vy: (-0.005 + Math.random() * 0.015) * depth,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 2.4,
      swayPh: Math.random() * Math.PI * 2,
      swayFrq: 1.0 + Math.random() * 1.8,
      tiltPh: Math.random() * Math.PI * 2,
      a: 0.40 + Math.random() * 0.42,
      c: petalCols[Math.floor(Math.random() * petalCols.length)]
    };
  });

  const motes = Array.from({ length: 28 }, () => ({
    x: Math.random(),
    y: 0.44 + Math.random() * 0.52,
    r: 0.9 + Math.random() * 2.0,
    vx: 0.008 + Math.random() * 0.014,
    vy: -0.004 - Math.random() * 0.009,
    ph: Math.random() * Math.PI * 2,
    sp: 1.1 + Math.random() * 1.6
  }));

  // Compute exact rendered rect of cover/portrait image so pixel-wave regions align 1:1
  function getDrawRect() {
    const isDesktop = W > 760;
    const natW = baseImg.naturalWidth || 1220;
    const natH = baseImg.naturalHeight || 2712;
    if (isDesktop) {
      // Portrait card centered cleanly on desktop over blurred copy
      const drawH = H;
      const drawW = Math.min(W, Math.round(drawH * (natW / natH)));
      const dx = (W - drawW) / 2;
      return { dx, dy: 0, dw: drawW, dh: drawH, natW, natH, isDesktop: true };
    }
    const scale = Math.max(W / natW, H / natH);
    const dw = natW * scale;
    const dh = natH * scale;
    const dx = (W - dw) * 0.5;
    const dy = (H - dh) * 0.42;
    return { dx, dy, dw, dh, natW, natH, isDesktop: false };
  }

  let last = performance.now();
  let tGlobal = 0;

  const draw = (now) => {
    if (document.hidden || document.body.classList.contains("why-modal-open")) {
      last = now;
      requestAnimationFrame(draw);
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const isWhy = document.body.classList.contains("why-active");
    const speedMul = isWhy ? 1.55 : 1.0;
    tGlobal += dt * speedMul;
    const gustWave = 0.72 + 0.50 * (0.5 + 0.5 * Math.sin(tGlobal * 0.65));
    const effDt = dt * speedMul * gustWave;

    ctx.clearRect(0, 0, W, H);

    // 1. Live pixel-displacement wind ripple on the Indian Flag & swaying wildflower foreground strips
    if (imgReady && baseImg.naturalWidth > 0) {
      const rect = getDrawRect();
      // Flag region in normalized portrait image coords: x ~0.46..0.54, y ~0.22..0.28
      const flagSy = rect.natH * 0.215;
      const flagSh = rect.natH * 0.055;
      const flagSx = rect.natW * 0.455;
      const flagSw = rect.natW * 0.095;
      const flagDx = rect.dx + rect.dw * 0.455;
      const flagDy = rect.dy + rect.dh * 0.215;
      const flagDw = rect.dw * 0.095;
      const flagDh = rect.dh * 0.055;

      const slices = 10;
      for (let i = 0; i < slices; i++) {
        const t = i / slices;
        const waveY = Math.sin(tGlobal * 4.4 - t * 5.2) * (1.2 + t * 2.1);
        ctx.drawImage(
          baseImg,
          flagSx + flagSw * t, flagSy, flagSw / slices + 1, flagSh,
          flagDx + flagDw * t, flagDy + waveY, flagDw / slices + 0.8, flagDh
        );
      }

      // Soft lower-meadow gentle breeze shimmer (slices in wildflower band 0.50..0.80)
      const meadowSlices = 8;
      const mSy0 = rect.natH * 0.52;
      const mShTotal = rect.natH * 0.27;
      for (let i = 0; i < meadowSlices; i++) {
        const f0 = i / meadowSlices;
        const f1 = 1 / meadowSlices;
        const swayX = Math.sin(tGlobal * 1.45 + i * 0.85) * (1.4 + (1 - f0) * 1.8);
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(
          baseImg,
          0, mSy0 + mShTotal * f0, rect.natW, mShTotal * f1,
          rect.dx + swayX, rect.dy + rect.dh * (0.52 + 0.27 * f0), rect.dw, rect.dh * 0.27 * f1
        );
        ctx.restore();
      }
    }

    // 2. Diagonal warm golden sunlight & meadow breeze band
    const bandX = ((tGlobal * 0.085) % 1.8) - 0.4;
    const mg = ctx.createLinearGradient(bandX * W, H * 0.48, (bandX + 0.35) * W, H);
    mg.addColorStop(0, "rgba(255, 220, 145, 0)");
    mg.addColorStop(0.5, "rgba(255, 206, 128, 0.14)");
    mg.addColorStop(1, "rgba(255, 220, 145, 0)");
    ctx.fillStyle = mg;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);

    // 3. Drifting sky clouds
    for (const cl of clouds) {
      cl.x += cl.sp * effDt;
      if (cl.x - cl.w > 1.18) cl.x = -cl.w - 0.1;
      const cx = cl.x * W;
      const cy = (cl.y + Math.sin(tGlobal * 0.35 + cl.ph) * 0.008) * H;
      const rx = cl.w * W;
      const ry = cl.h * H;
      const g = ctx.createRadialGradient(cx, cy, ry * 0.1, cx, cy, rx);
      const col = cl.warm ? "255, 224, 185" : "255, 246, 236";
      g.addColorStop(0, `rgba(${col}, ${cl.a.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${col}, ${(cl.a * 0.42).toFixed(3)})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Curved translucent wind gusts
    for (const gs of gusts) {
      gs.x += gs.sp * effDt;
      if (gs.x - gs.len > 1.2) { gs.x = -gs.len - 0.1; gs.y = 0.20 + Math.random() * 0.58; }
      const x0 = gs.x * W;
      const x1 = (gs.x + gs.len) * W;
      const yb = gs.y * H;
      const wave = Math.sin(tGlobal * 1.35 + gs.ph) * gs.amp;
      const wg = ctx.createLinearGradient(x0, yb, x1, yb);
      wg.addColorStop(0, "rgba(255,244,226,0)");
      wg.addColorStop(0.48, `rgba(255,238,214,${(gs.a * gustWave).toFixed(3)})`);
      wg.addColorStop(1, "rgba(255,244,226,0)");
      ctx.strokeStyle = wg;
      ctx.lineWidth = gs.lw;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, yb);
      ctx.bezierCurveTo(x0 + (x1 - x0) * 0.35, yb - wave, x0 + (x1 - x0) * 0.68, yb + wave * 0.85, x1, yb - wave * 0.2);
      ctx.stroke();
    }

    // 5. Fluttering wildflower petals
    for (const p of petals) {
      p.x += (p.vx + Math.sin(tGlobal * p.swayFrq + p.swayPh) * 0.01) * effDt;
      p.y += (p.vy + Math.cos(tGlobal * p.swayFrq * 0.82 + p.swayPh) * 0.011) * effDt;
      p.rot += p.vr * effDt;
      if (p.x > 1.08) { p.x = -0.05; p.y = 0.2 + Math.random() * 0.78; }
      if (p.y > 1.06) p.y = 0.16;
      if (p.y < -0.05) p.y = 0.94;
      const squash = 0.38 + 0.62 * Math.abs(Math.sin(tGlobal * 2.0 + p.tiltPh));
      ctx.save();
      ctx.translate(p.x * W, p.y * H);
      ctx.rotate(p.rot);
      ctx.scale(1, squash);
      ctx.globalAlpha = p.a;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.sz, p.sz * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Golden pollen motes
    for (const m of motes) {
      m.x += m.vx * effDt;
      m.y += (m.vy + Math.sin(tGlobal * m.sp + m.ph) * 0.007) * effDt;
      if (m.x > 1.04) m.x = -0.03;
      if (m.y < 0.38) { m.y = 0.98; m.x = Math.random(); }
      const pulse = 0.30 + 0.65 * (0.5 + 0.5 * Math.sin(tGlobal * m.sp * 1.25 + m.ph));
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(m.x * W, m.y * H, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
