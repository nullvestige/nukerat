import asyncio

_events: dict[str, asyncio.Event] = {}


def register(tag: str) -> asyncio.Event:
    event = asyncio.Event()
    _events[tag] = event
    return event


def notify(tag: str):
    event = _events.pop(tag, None)
    if event:
        event.set()


def notify_threadsafe(tag: str):
    from ws.loop_ref import get_main_loop
    loop = get_main_loop()
    if loop and loop.is_running():
        loop.call_soon_threadsafe(notify, tag)


def unregister(tag: str):
    _events.pop(tag, None)
