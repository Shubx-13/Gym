/* ==========================================================================
   GYM 2027 — Photo-Only WHY Vision Board (Mobile-Optimized, ZERO Videos)
   Music (no-cap.mp3 intro + wavy.mp3 calm loop) plays strictly inside Why tab.
   ========================================================================== */

const WHY_ALL_PHOTOS = [
  { src: "assets/why/villa.webp", alt: "Shubham beside pink bougainvillea" },
  { src: "assets/why/mountain.webp", alt: "Mountain view" },
  { src: "assets/why/trophy.webp", alt: "Trophies and awards" },
  { src: "assets/why/foundation-day.webp", alt: "Foundation Day stage" },
  { src: "assets/iim-indore-portrait.jpg", alt: "IIM Indore Kabir wallpaper" },
  { src: "assets/why/podium.webp", alt: "Podium" },
  { src: "assets/why/butterfly-effect.webp", alt: "The Butterfly Effect" },
  { src: "assets/why/flower-bicycle.webp", alt: "Flower bicycle" },
  { src: "assets/why/iim-badminton-2.webp", alt: "Inside badminton court" },
  { src: "assets/why/iim-badminton-1.webp", alt: "IIM Indore badminton court" }
];

let built = false;
let active = false;
let introLocked = false;
let muted = false;
let flagClicks = 0;
let flagTimer = 0;
let fallbackTimer = 0;
let wavyTimer = 0;
let curPhotoIdx = 0;
let onExitCallback = null;

function getAudioEls() {
  return {
    noCap: document.getElementById("why-no-cap-audio"),
    wavy: document.getElementById("why-wavy-audio")
  };
}

function silenceAllWhyAudio() {
  clearTimeout(fallbackTimer);
  clearTimeout(wavyTimer);
  const { noCap, wavy } = getAudioEls();
  if (noCap) { noCap.pause(); noCap.currentTime = 0; }
  if (wavy) { wavy.pause(); }
}

function startWavyLoop() {
  if (!active || muted) return;
  const { wavy } = getAudioEls();
  if (!wavy) return;
  if (!wavy.getAttribute("src")) wavy.src = "assets/why/wavy.mp3";
  wavy.volume = 0.45;
  wavy.play().catch(() => {});
}

function unlockWhyMain(autoScroll = false) {
  if (!active) return;
  clearTimeout(fallbackTimer);
  introLocked = false;
  const { noCap } = getAudioEls();
  if (noCap && !noCap.paused) { noCap.pause(); noCap.currentTime = 0; }
  document.getElementById("why-tap-gate")?.classList.remove("show");
  document.body.classList.remove("why-intro-locked");
  document.body.classList.add("why-unlocked");
  clearTimeout(wavyTimer);
  wavyTimer = setTimeout(startWavyLoop, 300);
  if (autoScroll) {
    setTimeout(() => document.getElementById("why-main")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  }
}

function startNoCapIntro() {
  const { noCap } = getAudioEls();
  const gate = document.getElementById("why-tap-gate");
  if (!noCap) { unlockWhyMain(false); return; }
  if (!noCap.getAttribute("src")) noCap.src = "assets/why/no-cap.mp3";
  noCap.currentTime = 0;
  noCap.volume = muted ? 0 : 0.85;
  noCap.play().then(() => {
    gate?.classList.remove("show");
    clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(() => { if (introLocked && active) unlockWhyMain(true); }, 18500);
  }).catch(() => {
    gate?.classList.add("show");
  });
}

function renderLightbox(idx) {
  curPhotoIdx = (idx + WHY_ALL_PHOTOS.length) % WHY_ALL_PHOTOS.length;
  const modal = document.getElementById("why-img-modal");
  const img = modal?.querySelector("img");
  if (!modal || !img) return;
  img.src = WHY_ALL_PHOTOS[curPhotoIdx].src;
  img.alt = WHY_ALL_PHOTOS[curPhotoIdx].alt;
  modal.classList.add("open");
  document.body.classList.add("why-modal-open");
}

function closeLightbox() {
  document.getElementById("why-img-modal")?.classList.remove("open");
  document.body.classList.remove("why-modal-open");
}

export function buildWhyDOM(onExit) {
  onExitCallback = onExit;
  if (built) return;
  built = true;
  const root = document.getElementById("view-why");
  if (!root) return;

  root.innerHTML = `
    <div class="why-float-bar">
      <button class="why-float-pill" id="why-back-home" type="button">← Back</button>
      <div class="why-float-actions">
        <button class="why-float-pill" id="why-replay-intro" type="button">↺ Intro</button>
        <button class="why-float-pill" id="why-mute-btn" type="button">♪ Wavy</button>
      </div>
    </div>

    <div class="why-intro" id="why-intro">
      <button class="why-flag-unlock" id="why-flag-unlock" type="button" aria-label="Hidden unlock hotspot"></button>
      <button class="why-tap-gate show" id="why-tap-gate" type="button">▶ Tap to begin</button>
      <button class="why-skip-intro" id="why-skip-intro" type="button">Skip intro →</button>
    </div>

    <div class="why-main" id="why-main">
      <div class="why-villa-hero">
        <div class="why-villa-stage">
          <aside class="why-scribble left" aria-hidden="true">
            <svg class="scribble-doodle" viewBox="0 0 180 28" fill="none"><path d="M8 20 C40 4, 72 28, 108 12 C136 0, 154 24, 172 12" stroke="#fbbf24" stroke-width="3.2" stroke-linecap="round"/></svg>
            <p class="scribble-hand">You are more <span class="ink-amber">powerful</span> than you think.</p>
          </aside>

          <div class="why-villa-col">
            <button class="why-villa-link" type="button" data-open-photo="0" aria-label="Open portrait">
              <div class="why-villa-frame"><img src="assets/why/villa.webp" alt="Shubham beside pink bougainvillea" decoding="async" /></div>
            </button>
            <div class="why-villa-quote">
              <p><em>“Sometimes you <strong>BECOME</strong> what you don't want to be..</em></p>
              <p><em>But maybe it's the <strong>JOURNEY</strong> you need to cross to <strong>BECOME</strong> what you want to be.”</em></p>
            </div>
          </div>

          <aside class="why-scribble right" aria-hidden="true">
            <p class="scribble-hand is-vivek">“Never mind failures; they are quite natural, they are the <span class="ink-rose">beauty of life</span>, these failures. What would life be without them? It would not be worth having if it were not for struggles. Where would be the <span class="ink-gold">poetry of life?</span>”</p>
            <span class="scribble-author">— Swami Vivekananda</span>
          </aside>
        </div>
      </div>

      <div class="why-container">
        <div class="why-board-row-2">
          <figure class="why-shot tall" data-open-photo="1"><img src="assets/why/mountain.webp" alt="Mountain view" loading="lazy" /></figure>
          <figure class="why-shot tall" data-open-photo="2"><img src="assets/why/trophy.webp" alt="Trophies and awards" loading="lazy" /></figure>
        </div>

        <div class="why-board-full">
          <figure class="why-shot natural" data-open-photo="3"><img src="assets/why/foundation-day.webp" alt="Foundation Day" loading="lazy" /></figure>
        </div>

        <div class="why-board-row-2">
          <figure class="why-shot poster" data-open-photo="4"><img src="assets/iim-indore-portrait.jpg" class="pos-indore-full" alt="IIM Indore Kabir wallpaper" loading="lazy" /></figure>
          <figure class="why-shot poster" data-open-photo="5"><img src="assets/why/podium.webp" alt="Podium" loading="lazy" /></figure>
        </div>

        <div class="why-board-center">
          <figure class="why-shot butterfly" data-open-photo="6"><img src="assets/why/butterfly-effect.webp" alt="Butterfly Effect" loading="lazy" /></figure>
        </div>

        <div class="why-board-row-3">
          <figure class="why-shot wide" data-open-photo="7"><img src="assets/why/flower-bicycle.webp" alt="Flower bicycle" loading="lazy" /></figure>
          <figure class="why-shot wide" data-open-photo="8"><img src="assets/why/iim-badminton-2.webp" alt="Inside badminton court" loading="lazy" /></figure>
          <figure class="why-shot wide" data-open-photo="9"><img src="assets/why/iim-badminton-1.webp" class="pos-court-sign" alt="IIM Indore badminton court" loading="lazy" /></figure>
        </div>

        <div class="why-closing">
          <blockquote>“सूरा सोई सराहिये, लड़े मुक्ति के हेत। पुर्जा पुर्जा कट पड़े, तो भी ना छाड़े खेत।।”</blockquote>
          <cite>— कबीर साहब</cite>
          <button class="btn btn-primary" id="why-closing-back" type="button">← Back to Gym Home</button>
        </div>
      </div>
    </div>

    <div class="why-modal" id="why-img-modal" role="dialog" aria-modal="true" aria-label="Image viewer">
      <button class="why-modal-close" type="button" id="why-img-close" aria-label="Close">×</button>
      <button class="why-modal-nav prev" type="button" id="why-img-prev" aria-label="Previous photo">‹</button>
      <img src="" alt="" />
      <button class="why-modal-nav next" type="button" id="why-img-next" aria-label="Next photo">›</button>
    </div>
  `;

  const { noCap } = getAudioEls();
  noCap?.addEventListener("ended", () => { if (introLocked && active) unlockWhyMain(true); });

  root.querySelector("#why-tap-gate").addEventListener("click", () => startNoCapIntro());
  root.querySelector("#why-skip-intro").addEventListener("click", () => unlockWhyMain(true));
  root.querySelector("#why-flag-unlock").addEventListener("click", () => {
    if (!introLocked) return;
    flagClicks++;
    clearTimeout(flagTimer);
    if (flagClicks >= 3) { unlockWhyMain(true); return; }
    flagTimer = setTimeout(() => { flagClicks = 0; }, 1600);
  });

  root.querySelector("#why-back-home").addEventListener("click", () => onExitCallback?.());
  root.querySelector("#why-closing-back").addEventListener("click", () => onExitCallback?.());
  root.querySelector("#why-replay-intro").addEventListener("click", () => {
    silenceAllWhyAudio();
    introLocked = true;
    document.body.classList.remove("why-unlocked");
    document.body.classList.add("why-intro-locked");
    document.getElementById("why-tap-gate")?.classList.add("show");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  const muteBtn = root.querySelector("#why-mute-btn");
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    const { noCap: nc, wavy } = getAudioEls();
    if (nc) nc.muted = muted;
    if (wavy) {
      wavy.muted = muted;
      if (muted) wavy.pause();
      else if (active && !introLocked) startWavyLoop();
    }
    muteBtn.classList.toggle("is-muted", muted);
    muteBtn.textContent = muted ? "♪ Muted" : "♪ Wavy";
  });

  root.querySelectorAll("[data-open-photo]").forEach((el) => {
    el.addEventListener("click", () => renderLightbox(Number(el.dataset.openPhoto)));
  });
  root.querySelector("#why-img-close").addEventListener("click", closeLightbox);
  root.querySelector("#why-img-prev").addEventListener("click", () => renderLightbox(curPhotoIdx - 1));
  root.querySelector("#why-img-next").addEventListener("click", () => renderLightbox(curPhotoIdx + 1));
  root.querySelector("#why-img-modal").addEventListener("click", (e) => { if (e.target.id === "why-img-modal") closeLightbox(); });
}

export function enterWhy(onExit) {
  buildWhyDOM(onExit);
  active = true;
  introLocked = true;
  document.body.classList.add("why-active", "why-intro-locked");
  document.body.classList.remove("why-unlocked");
  document.getElementById("why-tap-gate")?.classList.add("show");
  window.scrollTo({ top: 0 });
}

export function leaveWhy() {
  active = false;
  introLocked = false;
  closeLightbox();
  silenceAllWhyAudio();
  document.body.classList.remove("why-active", "why-intro-locked", "why-unlocked", "why-modal-open");
}
