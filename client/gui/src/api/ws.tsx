import { useEffect, useRef, useCallback } from "react";
import { getServers, subscribeServers, type ServerEntry } from "@/api/system/config";

export interface WsEvent {
  event: string;
  ts: number;
  data: any;
}

type WsEventHandler = (event: WsEvent, server: string) => void;

const handlers = new Map<string, Set<WsEventHandler>>();

export function onWsEvent(eventType: string, handler: WsEventHandler): () => void {
  if (!handlers.has(eventType)) handlers.set(eventType, new Set());
  handlers.get(eventType)!.add(handler);
  return () => handlers.get(eventType)?.delete(handler);
}

function dispatch(event: WsEvent, server: string) {
  handlers.get(event.event)?.forEach((h) => h(event, server));
  handlers.get("*")?.forEach((h) => h(event, server));
}

function wsUrl(server: ServerEntry): string | null {
  const ip = server.ip?.trim().replace(/\/$/, "");
  const port = server.port?.trim();
  const token = server.token?.trim();
  if (!ip || !port || !token) return null;
  const proto = ip.startsWith("https") ? "wss" : "ws";
  const host = ip.replace(/^https?:\/\//, "");
  return `${proto}://${host}:${port}/ws?token=${encodeURIComponent(token)}`;
}

class NukeWebSocket {
  private ws: WebSocket | null = null;
  private alive = true;
  private retryMs = 1000;
  private maxRetryMs = 30000;
  private serverBase: string;
  private wasConnected = false;

  constructor(private url: string, private server: ServerEntry) {
    const ip = server.ip?.trim().replace(/\/$/, "") || "";
    const port = server.port?.trim() || "";
    this.serverBase = `${ip}:${port}`;
    this.connect();
  }

  private connect() {
    if (!this.alive) return;
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      const reconnected = this.wasConnected;
      this.wasConnected = true;
      this.retryMs = 1000;
      dispatch({ event: "ws.connected", ts: Date.now() / 1000, data: { serverId: this.server.id } }, this.serverBase);
      if (reconnected) {
        dispatch({ event: "ws.reconnected", ts: Date.now() / 1000, data: {} }, this.serverBase);
      }
    };

    this.ws.onmessage = (e) => {
      try {
        const event: WsEvent = JSON.parse(e.data);
        if (event?.event) dispatch(event, this.serverBase);
      } catch {}
    };

    this.ws.onclose = () => {
      this.ws = null;
      if (this.wasConnected) {
        dispatch({ event: "ws.disconnected", ts: Date.now() / 1000, data: { serverId: this.server.id } }, this.serverBase);
      }
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  private scheduleReconnect() {
    if (!this.alive) return;
    setTimeout(() => this.connect(), this.retryMs);
    this.retryMs = Math.min(this.retryMs * 1.5, this.maxRetryMs);
  }

  close() {
    this.alive = false;
    this.ws?.close();
    this.ws = null;
  }
}

const connections = new Map<string, NukeWebSocket>();

function syncConnections(servers: ServerEntry[]) {
  const keys = new Set<string>();
  for (const server of servers) {
    const url = wsUrl(server);
    if (!url) continue;
    const key = `${server.id}\0${url}`;
    keys.add(key);
    if (connections.has(key)) continue;
    connections.set(key, new NukeWebSocket(url, server));
  }
  for (const [key, conn] of connections) {
    if (!keys.has(key)) {
      conn.close();
      connections.delete(key);
    }
  }
}

export function useWsConnections() {
  useEffect(() => {
    const pull = () => {
      void getServers().then(syncConnections);
    };
    const unsub = subscribeServers(pull);
    pull();
    return () => {
      unsub();
      connections.forEach((c) => c.close());
      connections.clear();
    };
  }, []);
}

export function useWsEvent(eventType: string, handler: WsEventHandler) {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    return onWsEvent(eventType, (e, s) => ref.current(e, s));
  }, [eventType]);
}
