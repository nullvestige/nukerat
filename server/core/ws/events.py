import time
from typing import Any


def ws_event(event_type: str, data: Any = None) -> dict:
    return {"event": event_type, "ts": time.time(), "data": data or {}}


def session_tick(tags: list[str], activity: dict[str, str]) -> dict:
    return ws_event("session.tick", {"tags": tags, "activity": activity})


def session_new(session: dict) -> dict:
    return ws_event("session.new", {"session": session})


def session_remove(tag: str) -> dict:
    return ws_event("session.remove", {"tag": tag})


def session_update(tag: str, fields: dict) -> dict:
    return ws_event("session.update", {"tag": tag, "fields": fields})


def notification_host(host: dict) -> dict:
    return ws_event("notification.host", host)


def notification_custom(notification: dict) -> dict:
    return ws_event("notification.custom", notification)
