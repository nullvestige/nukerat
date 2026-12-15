import asyncio
from datetime import datetime, timezone
from typing import Optional

import orjson
from fastapi import WebSocket
from infra.database.database import Host, sqlite_db
from infra.general.create_log import logger, write_log
from ws.events import session_tick


class ClientConn:
    __slots__ = ("ws", "username", "queue", "_closed")

    def __init__(self, ws: WebSocket, username: str):
        self.ws = ws
        self.username = username
        self.queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=512)
        self._closed = False

    async def send_loop(self):
        try:
            while not self._closed:
                data = await self.queue.get()
                await self.ws.send_text(data.decode("utf-8"))
        except Exception:
            self._closed = True

    def enqueue(self, payload: bytes) -> bool:
        if self._closed:
            return False
        try:
            self.queue.put_nowait(payload)
            return True
        except asyncio.QueueFull:
            self._closed = True
            return False

    def close(self):
        self._closed = True


class Broker:
    def __init__(self):
        self._clients: dict[int, ClientConn] = {}
        self._lock = asyncio.Lock()
        self._tick_task: Optional[asyncio.Task] = None

    async def register(self, conn: ClientConn):
        async with self._lock:
            self._clients[id(conn)] = conn

    async def unregister(self, conn: ClientConn):
        async with self._lock:
            self._clients.pop(id(conn), None)

    def broadcast(self, event: dict):
        payload = orjson.dumps(event)
        to_remove = []
        for cid, conn in self._clients.items():
            if not conn.enqueue(payload):
                to_remove.append(cid)
        for cid in to_remove:
            self._clients.pop(cid, None)

    def broadcast_threadsafe(self, event: dict, loop: asyncio.AbstractEventLoop):
        loop.call_soon_threadsafe(self.broadcast, event)

    @property
    def client_count(self) -> int:
        return len(self._clients)

    async def _tick_loop(self):
        while True:
            try:
                await asyncio.sleep(1.0)
                if not self._clients:
                    continue
                hosts = await sqlite_db.read(Host)
                if not hosts:
                    continue

                now = datetime.now(timezone.utc)
                activity = {}

                for host in hosts:
                    tag = host.tag
                    last_seen = host.last_seen
                    if last_seen is None:
                        continue
                    if last_seen.tzinfo is None:
                        last_seen = last_seen.replace(tzinfo=timezone.utc)
                    secs = int((now - last_seen).total_seconds())
                    if secs < 1:
                        activity[tag] = "< 1s"
                    elif secs < 60:
                        activity[tag] = f"{secs}s"
                    elif secs < 3600:
                        activity[tag] = f"{secs // 60}m"
                    elif secs < 86400:
                        activity[tag] = f"{secs // 3600}h"
                    else:
                        activity[tag] = f"{secs // 86400}d"

                if activity:
                    self.broadcast(session_tick(list(activity.keys()), activity))

            except asyncio.CancelledError:
                return
            except Exception as e:
                write_log(logger, "error", f"Unhandled exception | ws tick loop | {e}")
                await asyncio.sleep(2.0)

    def start_tick_loop(self):
        if self._tick_task is None or self._tick_task.done():
            self._tick_task = asyncio.create_task(self._tick_loop())

    def stop_tick_loop(self):
        if self._tick_task and not self._tick_task.done():
            self._tick_task.cancel()


broker = Broker()
