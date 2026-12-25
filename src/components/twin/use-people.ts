import { useEffect, useRef, useState } from "react";
import type { Scan } from "@/lib/anomaly/detect";
import type { Audit } from "@/lib/fidelity/audit";
import type { Settings } from "@/lib/mobility/settings";
import type { Agent } from "@/lib/mobility/types";
import type { City } from "@/lib/network/types";
import type { Result, Task } from "./audit.worker";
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

/** Gives a worker one task, waits for its answer and ends it. */
function ask<Answer>(worker: Worker, task: unknown, signal?: AbortSignal): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const end = (finish: () => void) => { worker.terminate(); finish(); };
    worker.onmessage = ({ data }: MessageEvent<Answer>) => end(() => resolve(data));
    worker.onerror = (event) => end(() => reject(new Error(event.message || "The worker did not start")));
    signal?.addEventListener("abort", () => end(() => reject(new Error("No longer needed"))), { once: true });
    worker.postMessage(task);
  });
}

/** Makes a population away from the page, so that the map keeps moving meanwhile. */
export const synthesizeInWorker = (order: Order) => ask<Made>(new Worker(new URL("./synthesizer.worker.ts", import.meta.url), { type: "module" }), order);

const examine = <Answer extends Result>(task: Task, signal: AbortSignal) => ask<Answer>(new Worker(new URL("./audit.worker.ts", import.meta.url), { type: "module" }), task, signal);

export type Work<T> = { state: "working" } | { state: "failed" } | { state: "ready"; result: T };

/** The result of a task about these people, worked out again when they change. Null while there is nobody. */
function useExamination<Answer extends Result>(agents: readonly Agent[] | null, make: (agents: readonly Agent[]) => Task): Work<Answer> {
  const [answer, setAnswer] = useState<{ agents: readonly Agent[]; result: Answer | null } | null>(null);
  const latest = useRef(make);
  useEffect(() => { latest.current = make; });
  useEffect(() => {
    if (!agents) return;
    const stop = new AbortController();
    examine<Answer>(latest.current(agents), stop.signal).then((result) => setAnswer({ agents, result }), () => { if (!stop.signal.aborted) setAnswer({ agents, result: null }); });
    return () => stop.abort();
  }, [agents]);
  if (!agents || answer?.agents !== agents) return { state: "working" };
  return answer.result ? { state: "ready", result: answer.result } : { state: "failed" };
}

export const useScan = (city: City, agents: readonly Agent[] | null) => useExamination<Scan>(agents, (a) => ({ kind: "scan", city, agents: a }));
export const useAudit = (city: City, agents: readonly Agent[] | null, settings: Settings, isReference: boolean) => useExamination<Audit>(agents, (a) => ({ kind: "audit", city, agents: a, settings, isReference }));
