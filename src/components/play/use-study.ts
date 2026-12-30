"use client";

import { useEffect, useState } from "react";
import type { LngLat } from "@/lib/sightlines";
import type { Stage, StandingSpot, Study, Target } from "@/lib/sightlines-study";
import type { StudyError, StudyReply, StudyRequest } from "@/lib/sightlines.worker";

const KEPT = 4;
const finished = new Map<string, Study>();
let worker: Worker | null = null;
let requests = 0;

export type StudyState = { study: Study | null; stage: Stage | null; error: StudyError | null };
type Update = StudyState & { target: string; attempt: number };

function send(request: StudyRequest, receive: (reply: StudyReply) => void, crash: () => void) {
  worker ??= new Worker(new URL("../../lib/sightlines.worker.ts", import.meta.url), { type: "module" });
  const current = worker;
  const answer = ({ data }: MessageEvent<StudyReply>) => { if (data.id === request.id) receive(data); };
  const failed = () => { if (worker === current) worker = null; crash(); };
  current.addEventListener("message", answer);
  current.addEventListener("error", failed);
  current.postMessage(request);
  return () => { current.removeEventListener("message", answer); current.removeEventListener("error", failed); };
}

/** The nearest place someone can stand, or null when there is none within `reach` meters. */
export function findStanding(at: LngLat, reach: number) {
  return new Promise<StandingSpot | null>((resolve, reject) => {
    const stop = send({ id: ++requests, stand: { lng: at.lng, lat: at.lat }, reach }, (reply) => {
      stop();
      if ("spot" in reply) resolve(reply.spot); else reject(new Error("stand"));
    }, () => { stop(); reject(new Error("stand")); });
  });
}

/** Runs the sightline math for a building off the main thread, and keeps the last few results. */
export function useStudy(target: Target | null, attempt: number): StudyState {
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    if (!target || finished.has(target.id)) return;
    const show = (state: Partial<StudyState>) => setUpdate({ study: null, stage: null, error: null, ...state, target: target.id, attempt });
    return send({ id: ++requests, target }, (reply) => {
      if ("progress" in reply) show({ stage: reply.progress });
      else if ("error" in reply) show({ error: reply.error });
      else if ("study" in reply) {
        finished.set(target.id, reply.study);
        if (finished.size > KEPT) finished.delete(finished.keys().next().value!);
        show({ study: reply.study });
      }
    }, () => show({ error: "failed" }));
  }, [target, attempt]);

  const kept = target && finished.get(target.id);
  if (kept) return { study: kept, stage: null, error: null };
  if (update && update.target === target?.id && update.attempt === attempt) return update;
  return { study: null, stage: { stage: "buildings" }, error: null };
}
