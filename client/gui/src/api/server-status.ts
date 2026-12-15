import { useEffect, useSyncExternalStore } from "react";
import { getServers, subscribeServers, type ServerEntry } from "@/api/system/config";
import { testConnection, type ConnectionStatus } from "@/api/servers";
import { onWsEvent } from "@/api/ws";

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

function checkServer(entry: ServerEntry) {
  setServerStatus(entry.id, "checking");
  testConnection(entry).then((res) => {
    setServerStatus(
      entry.id,
      res.online && res.auth === true
        ? "online"
        : res.online
          ? "unauthorized"
          : "offline",
    );
  });
}

function checkAllServers() {
  getServers().then((servers) => {
    const currentIds = new Set(servers.map((s) => s.id));
    for (const id of Object.keys(statuses)) {
      if (!currentIds.has(id)) removeServerStatus(id);
    }
    servers.forEach(checkServer);
  });
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

const POLL_INTERVAL_MS = 30_000;

export function useServerStatusSync() {
  useEffect(() => {
    checkAllServers();

    const unsub = subscribeServers(() => checkAllServers());

    const unsubConnected = onWsEvent("ws.connected", (e) => {
      const id = e.data?.serverId;
      if (id) setServerStatus(id, "online");
    });
    const unsubDisconnected = onWsEvent("ws.disconnected", (e) => {
      const id = e.data?.serverId;
      if (id) setServerStatus(id, "offline");
    });

    pollTimer = setInterval(checkAllServers, POLL_INTERVAL_MS);

    return () => {
      unsub();
      unsubConnected();
      unsubDisconnected();
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
  }, []);
}

function aggregate(s: Record<string, ConnectionStatus>): AggregatedStatus {
  const vals = Object.values(s);
  if (vals.length === 0) return "none";
  if (vals.some((v) => v === "checking")) return "checking";
  const online = vals.filter((v) => v === "online").length;
  const unauthorized = vals.filter((v) => v === "unauthorized").length;
  if (online === vals.length) return "online";
  if (online > 0 || unauthorized > 0) return "partial";
  return "offline";
}

export function useAggregatedServerStatus(): AggregatedStatus {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  return aggregate(snap);
}
