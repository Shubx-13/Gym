/* ==========================================================================
   Crisp Static Mobile Portrait Wallpaper Loader
   Uses pure POCO_F6_IIM_Indore_Kabir_Wallpaper_1220x2712.png cleanly with
   zero background video, wave distortion, or battery drain.
   ========================================================================== */

let initialized = false;

export function initLiveWallpaper() {
  if (initialized) return;
  const layer = document.querySelector(".wallpaper-layer");
  const baseImg = layer?.querySelector(".wallpaper-portrait-bg");
  if (!layer || !baseImg) return;
  initialized = true;

  const reveal = () => layer.classList.add("is-bg-ready");
  if (baseImg.complete && baseImg.naturalWidth > 0) {
    if (baseImg.decode) baseImg.decode().then(reveal).catch(reveal);
    else reveal();
  } else {
    baseImg.addEventListener("load", reveal, { once: true });
    baseImg.addEventListener("error", reveal, { once: true });
    setTimeout(reveal, 600);
  }
}
