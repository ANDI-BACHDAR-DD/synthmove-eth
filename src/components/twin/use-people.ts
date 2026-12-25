import { useEffect, useState } from "react";
import type { Agent } from "@/lib/mobility/types";
import type { Made, Order } from "./synthesizer.worker";

export type People = { state: "loading" } | { state: "failed"; retry: () => void } | { state: "ready"; agents: Agent[] };

/** The people of a run, fetched once per run and version. */
export function useRunPeople(run: string, version: number): People {
  const [attempt, setAttempt] = useState(0);
  const key = `${run}:${version}:${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; agents: Agent[] | null } | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/runs/${run}/trajectories?v=${version}`, { signal: stop.signal })
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as Agent[]; })
      .then((agents) => setAnswer({ key, agents }), () => { if (!stop.signal.aborted) setAnswer({ key, agents: null }); });
    return () => stop.abort();
  }, [run, version, key]);
  if (answer?.key !== key) return { state: "loading" };
  return answer.agents ? { state: "ready", agents: answer.agents } : { state: "failed", retry: () => setAttempt((n) => n + 1) };
}

/** Makes a population away from the page, so that the map keeps moving meanwhile. */
export const synthesizeInWorker = (order: Order) =>
  new Promise<Made>((resolve, reject) => {
    const worker = new Worker(new URL("./synthesizer.worker.ts", import.meta.url), { type: "module" });
    const end = (finish: () => void) => { worker.terminate(); finish(); };
    worker.onmessage = ({ data }: MessageEvent<Made>) => end(() => resolve(data));
    worker.onerror = (event) => end(() => reject(new Error(event.message || "The worker did not start")));
    worker.postMessage(order);
  });
