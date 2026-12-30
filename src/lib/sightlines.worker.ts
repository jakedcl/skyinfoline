import { NoShape, study, type Stage, type Study, type Target } from "./sightlines-study";

export type StudyReply = { id: number } & ({ progress: Stage } | { study: Study } | { error: "no-shape" | "failed" });

const post = (reply: StudyReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, transfer);

self.addEventListener("message", async (event: MessageEvent<{ id: number; target: Target }>) => {
  const { id, target } = event.data;
  try {
    const result = await study(target, (progress) => post({ id, progress }));
    post({ id, study: result }, [result.seen.buffer, result.rise.buffer, result.ground.buffer, result.parkAt.buffer] as ArrayBuffer[]);
  } catch (error) {
    post({ id, error: error instanceof NoShape ? "no-shape" : "failed" });
  }
});
