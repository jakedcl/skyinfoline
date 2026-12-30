"use client";

import { useEffect, useState } from "react";
import type { Stage, Study, Target } from "@/lib/sightlines-study";
import type { StudyError, StudyReply } from "@/lib/sightlines.worker";

const KEPT = 4;
const finished = new Map<string, Study>();
let worker: Worker | null = null;
let requests = 0;

export type StudyState = { study: Study | null; stage: Stage | null; error: StudyError | null };
type Update = StudyState & { target: string; attempt: number };

/** Runs the sightline math for a building off the main thread, and keeps the last few results. */
export function useStudy(target: Target | null, attempt: number): StudyState {
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    if (!target || finished.has(target.id)) return;
    const request = ++requests;
    const show = (state: Partial<StudyState>) => setUpdate({ study: null, stage: null, error: null, ...state, target: target.id, attempt });
    worker ??= new Worker(new URL("../../lib/sightlines.worker.ts", import.meta.url), { type: "module" });
    const current = worker;
    const receive = ({ data }: MessageEvent<StudyReply>) => {
      if (data.id !== request) return;
      if ("progress" in data) show({ stage: data.progress });
      else if ("error" in data) show({ error: data.error });
      else {
        finished.set(target.id, data.study);
        if (finished.size > KEPT) finished.delete(finished.keys().next().value!);
        show({ study: data.study });
      }
    };
    const crash = () => { worker = null; show({ error: "failed" }); };
    current.addEventListener("message", receive);
    current.addEventListener("error", crash);
    current.postMessage({ id: request, target });
    return () => { current.removeEventListener("message", receive); current.removeEventListener("error", crash); };
  }, [target, attempt]);

  const kept = target && finished.get(target.id);
  if (kept) return { study: kept, stage: null, error: null };
  if (update && update.target === target?.id && update.attempt === attempt) return update;
  return { study: null, stage: { stage: "buildings" }, error: null };
}
