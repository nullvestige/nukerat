import { useSyncExternalStore } from "react";
import type { ConnectionStatus } from "@/api/servers";

type AggregatedStatus = "none" | "online" | "partial" | "offline" | "checking";

let statuses: Record<string, ConnectionStatus> = {};
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function setServerStatus(id: string, status: ConnectionStatus) {
  statuses = { ...statuses, [id]: status };
  notify();
}

export function removeServerStatus(id: string) {
  const { [id]: _, ...rest } = statuses;
  statuses = rest;
  notify();
}

export function resetServerStatuses() {
  statuses = {};
  notify();
}

function getSnapshot(): Record<string, ConnectionStatus> {
  return statuses;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function aggregate(s: Record<string, ConnectionStatus>): AggregatedStatus {
  const vals = Object.values(s);
  if (vals.length === 0) return "none";
  if (vals.some((v) => v === "checking")) return "checking";
  const online = vals.filter((v) => v === "online").length;
  if (online === vals.length) return "online";
  if (online > 0) return "partial";
  return "offline";
}

export function useAggregatedServerStatus(): AggregatedStatus {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  return aggregate(snap);
}
