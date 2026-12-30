import { NoShape, standAt, study, WrongShape, type Stage, type StandingSpot, type Study, type Target } from "./sightlines-study";
import type { LngLat } from "./sightlines";

export type StudyError = "no-shape" | "wrong-shape" | "failed";
export type StudyRequest = { id: number } & ({ target: Target } | { stand: LngLat; reach: number });
export type StudyReply = { id: number } & ({ progress: Stage } | { study: Study } | { spot: StandingSpot | null } | { error: StudyError });

const post = (reply: StudyReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, transfer);

self.addEventListener("message", async (event: MessageEvent<StudyRequest>) => {
  const request = event.data, { id } = request;
  try {
    if ("stand" in request) { post({ id, spot: await standAt(request.stand, request.reach) }); return; }
    const result = await study(request.target, (progress) => post({ id, progress }));
    post({ id, study: result }, [result.seen.buffer, result.rise.buffer, result.ground.buffer, result.parkAt.buffer, result.walls.sides.buffer, result.walls.blocks.buffer] as ArrayBuffer[]);
  } catch (error) {
    post({ id, error: error instanceof NoShape ? "no-shape" : error instanceof WrongShape ? "wrong-shape" : "failed" });
  }
});
