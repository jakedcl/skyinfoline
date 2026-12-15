/** Heuristic for mid-tier phones: skip heavy citywide 3D extrusions. */
export function prefersAtlas2dFallback() {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl");
    if (!gl) return true;
  } catch {
    return true;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 3) return true;
  const narrow = window.matchMedia("(max-width: 48rem)").matches;
  if (narrow && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) return true;
  return false;
}