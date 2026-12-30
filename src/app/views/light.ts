/** The heatmap's look: light from the building falling on the streets that can see it. */
import { NOT_PUBLIC, type Sight } from "@/lib/sightlines";

/** One amber hue from dim to bright. Dim places let the dark map show through. */
const RAMP: [at: number, red: number, green: number, blue: number, alpha: number][] = [
  [0, 58, 78, 138, 0.55],
  [0.12, 112, 84, 78, 0.8],
  [0.35, 178, 112, 34, 0.95],
  [0.65, 244, 176, 38, 1],
  [0.85, 255, 214, 74, 1],
  [1, 255, 247, 206, 1],
];

export function light(value: number): [number, number, number, number] {
  const upper = RAMP.findIndex(([at]) => at >= value);
  if (upper <= 0) return RAMP[upper === 0 ? 0 : RAMP.length - 1].slice(1) as [number, number, number, number];
  const [low, ...from] = RAMP[upper - 1], [high, ...to] = RAMP[upper];
  const t = (value - low) / (high - low);
  return from.map((channel, index) => channel + (to[index] - channel) * t) as [number, number, number, number];
}
export function lightCss(value: number) {
  const [red, green, blue] = light(value).map(Math.round);
  return `rgb(${red} ${green} ${blue})`;
}
export const LIGHT_GRADIENT = `linear-gradient(90deg, ${RAMP.map(([at, red, green, blue]) => `rgb(${red} ${green} ${blue}) ${at * 100}%`).join(", ")})`;

/** The score that gets the brightest color, so a building with no perfect view still shows its best ones. */
export function brightest(scores: Float32Array) {
  const counts = new Uint32Array(101);
  let total = 0;
  for (const score of scores) if (score > 0.01) { counts[Math.round(score * 100)]++; total++; }
  let above = 0;
  for (let level = 100; level > 0; level--) { above += counts[level]; if (above > total * 0.002) return Math.max(0.2, level / 100); }
  return 1;
}

export function brightness(score: number, top: number) { return Math.min(1, score / top) ** 0.7; }

export function paintLight(canvas: HTMLCanvasElement, size: number, seen: Sight["seen"], scores: Float32Array) {
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return;
  const image = context.createImageData(size, size), top = brightest(scores);
  const colors = Array.from({ length: 256 }, (_, index) => light(index / 255).map((channel, at) => Math.round(at === 3 ? channel * 255 : channel)));
  for (let index = 0; index < scores.length; index++) {
    if (seen[index] !== NOT_PUBLIC) image.data.set(colors[Math.round(brightness(scores[index], top) * 255)], index * 4);
  }
  context.putImageData(image, 0, 0);
}
