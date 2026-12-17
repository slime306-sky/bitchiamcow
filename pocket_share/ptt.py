import json
import queue
import threading
import time
from contextlib import closing

from flask import Response, abort, request, stream_with_context

from .database import connect
from .groups import active_group, current_user
from .routes import share

_lock = threading.Lock()
# room_key -> { client_id: {"user": str, "q": Queue, "last_seen": float} }
_rooms: dict[str, dict[str, dict]] = {}


def _room_key(db, user: str, raw_gid=None) -> str:
    if raw_gid is not None:
        raw_str = str(raw_gid).strip()
        if not raw_str or raw_str in ("0", "personal", "none"):
            return f"personal:{user}"
        try:
            gid = int(raw_str)
        except ValueError:
            abort(400)
        row = db.execute(
            "SELECT 1 FROM group_members WHERE group_id = ? AND username = ?",
            (gid, user),
        ).fetchone()
        if not row:
            abort(403)
        return f"group:{gid}"
    grp = active_group(db, user)
    return f"group:{grp['id']}" if grp else f"personal:{user}"


def _broadcast(room: str, event: str, data: dict, exclude_cid: str | None = None) -> None:
    msg = f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"
    with _lock:
        clients = list(_rooms.get(room, {}).items())
    for cid, info in clients:
        if exclude_cid and cid == exclude_cid:
            continue
        try:
            info["q"].put_nowait(msg)
        except queue.Full:
            pass


def _online_users(room: str) -> list[str]:
    with _lock:
        clients = _rooms.get(room, {})
        return sorted({info["user"] for info in clients.values()})


@share.get("/ptt/stream")
def ptt_stream():
    user = current_user()
    cid = (request.args.get("cid") or "").strip()[:48]
    if not cid:
        abort(400)
    with closing(connect()) as db:
        room = _room_key(db, user, request.args.get("group"))

    q: queue.Queue[str] = queue.Queue(maxsize=80)
    with _lock:
        _rooms.setdefault(room, {})[cid] = {"user": user, "q": q, "last_seen": time.time()}

    _broadcast(room, "presence", {"online": _online_users(room)})

    def gen():
        try:
            yield f"event: presence\ndata: {json.dumps({'online': _online_users(room)})}\n\n"
            while True:
                try:
                    msg = q.get(timeout=15)
                    yield msg
                except queue.Empty:
                    yield ": keepalive\n\n"
        finally:
            with _lock:
                r = _rooms.get(room)
                if r and cid in r:
                    del r[cid]
                    if not r:
                        del _rooms[room]
            _broadcast(room, "presence", {"online": _online_users(room)})

    return Response(
        stream_with_context(gen()),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@share.post("/ptt/send")
def ptt_send():
    data = request.get_json(silent=True) or {}
    cid = (data.get("cid") or "").strip()[:48]
    audio = data.get("audio") or ""
    if not cid or not isinstance(audio, str) or len(audio) > 65536:
        return {"error": "Invalid audio frame"}, 400
    user = current_user()
    with closing(connect()) as db:
        room = _room_key(db, user, data.get("group_id"))
    _broadcast(room, "audio", {"user": user, "cid": cid, "audio": audio}, exclude_cid=cid)
    return "", 204


@share.post("/ptt/state")
def ptt_state():
    data = request.get_json(silent=True) or {}
    cid = (data.get("cid") or "").strip()[:48]
    talking = bool(data.get("talking"))
    if not cid:
        return {"error": "Missing cid"}, 400
    user = current_user()
    with closing(connect()) as db:
        room = _room_key(db, user, data.get("group_id"))
    _broadcast(room, "talking", {"user": user, "cid": cid, "talking": talking}, exclude_cid=cid)
    return "", 204
