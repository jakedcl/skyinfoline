export const ATLAS_SLOW_START_MS = 6000;

/** True when WebGL is not available in this browser (not viewport-based). */
export function webglUnavailable() {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !gl;
  } catch {
    return true;
  }
}