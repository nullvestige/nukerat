import asyncio

import jwt
from jwt.exceptions import InvalidTokenError
from fastapi import WebSocket, WebSocketDisconnect
from launcher.utils.config import config
from infra.database.database import User, sqlite_db
from infra.general.create_log import logger, write_log
from ws.broker import broker, ClientConn

_cfg = config.get("config") or {}
_jwt_secret = _cfg.get("jwt_secret") or ""
_jwt_algorithm = "HS256"


async def _authenticate(websocket: WebSocket) -> str | None:
    token = websocket.query_params.get("token", "").strip()
    if not token:
        return None
    try:
        payload = jwt.decode(token, _jwt_secret, algorithms=[_jwt_algorithm])
        sub = str(payload.get("sub") or "").strip()
        if not sub:
            return None
        if not await sqlite_db.read(User, user=sub):
            return None
        return sub
    except InvalidTokenError:
        return None


async def ws_endpoint(websocket: WebSocket):
    username = await _authenticate(websocket)
    if not username:
        await websocket.close(code=4001, reason="Unauthorized")
        return

    await websocket.accept()
    conn = ClientConn(websocket, username)
    await broker.register(conn)
    send_task = None

    try:
        send_task = asyncio.create_task(conn.send_loop())
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception as e:
        write_log(logger, "error", f"Unhandled exception | ws connection {username} | {e}")
    finally:
        conn.close()
        if send_task:
            send_task.cancel()
        await broker.unregister(conn)
