import json
import secrets
import time
from contextlib import closing
from uuid import UUID, uuid4

from flask import make_response, request

from .database import connect
from .http import fingerprint, remember_device
from .routes import share

SESSION_TTL = 15.0
SIGNAL_TTL = 60.0
VALID_KINDS = {"join", "offer", "answer", "ice", "leave"}


def _parse_uuid(value):
    if not isinstance(value, str):
        return None
    try:
        return str(UUID(value))
    except ValueError:
        return None


def _prune(db, now):
    db.execute("DELETE FROM screen_sessions WHERE updated_at < ?", (now - SESSION_TTL,))
    db.execute(
        "DELETE FROM screen_signals WHERE created_at < ? OR session_id NOT IN (SELECT id FROM screen_sessions)",
        (now - SIGNAL_TTL,),
    )


def _json_body():
    data = request.get_json(silent=True)
    if isinstance(data, dict):
        return data
    if request.data:
        try:
            parsed = json.loads(request.data.decode("utf-8"))
            if isinstance(parsed, dict):
                return parsed
        except (UnicodeDecodeError, json.JSONDecodeError):
            pass
    return None


@share.get("/screen/status")
def screen_status():
    owner = fingerprint(request.cookies.get("share_device", ""))
    now = time.time()
    with closing(connect()) as db, db:
        _prune(db, now)
        row = db.execute(
            "SELECT id, peer_id, name, owner FROM screen_sessions ORDER BY started_at DESC LIMIT 1"
        ).fetchone()
    if not row:
        return {"active": False}
    return {
        "active": True,
        "session_id": row["id"],
        "host_peer_id": row["peer_id"],
        "name": row["name"],
        "mine": row["owner"] == owner,
    }


@share.post("/screen/start")
def screen_start():
    if request.content_length is None or request.content_length > 4096:
        return {"error": "Invalid request."}, 413
    data = _json_body()
    if not data:
        return {"error": "Invalid request."}, 400
    peer_id = _parse_uuid(data.get("peer_id"))
    name = data.get("name", "").strip() if isinstance(data.get("name"), str) else ""
    if not peer_id or not name or len(name) > 32:
        return {"error": "Enter a name up to 32 characters."}, 400

    token = request.cookies.get("share_device") or secrets.token_urlsafe(32)
    owner = fingerprint(token)
    now = time.time()
    session_id = str(uuid4())

    with closing(connect()) as db, db:
        _prune(db, now)
        existing = db.execute(
            "SELECT id, owner FROM screen_sessions ORDER BY started_at DESC LIMIT 1"
        ).fetchone()
        if existing and existing["owner"] != owner:
            return {"error": "Someone else is already sharing their screen."}, 409
        if existing:
            db.execute("DELETE FROM screen_sessions WHERE id = ?", (existing["id"],))
            db.execute("DELETE FROM screen_signals WHERE session_id = ?", (existing["id"],))
        db.execute(
            "INSERT INTO screen_sessions (id, peer_id, name, owner, started_at, updated_at) VALUES (?,?,?,?,?,?)",
            (session_id, peer_id, name, owner, now, now),
        )

    return remember_device(make_response({"session_id": session_id}), token)


@share.post("/screen/heartbeat")
def screen_heartbeat():
    if request.content_length is None or request.content_length > 4096:
        return {"error": "Invalid request."}, 413
    data = _json_body()
    if not data:
        return {"error": "Invalid request."}, 400
    session_id = _parse_uuid(data.get("session_id"))
    peer_id = _parse_uuid(data.get("peer_id"))
    if not session_id or not peer_id:
        return {"error": "Invalid session."}, 400

    now = time.time()
    with closing(connect()) as db, db:
        _prune(db, now)
        result = db.execute(
            "UPDATE screen_sessions SET updated_at = ? WHERE id = ? AND peer_id = ?",
            (now, session_id, peer_id),
        )
        if not result.rowcount:
            return {"error": "Screen share session ended."}, 404
    return "", 204


@share.post("/screen/stop")
def screen_stop():
    if request.content_length is None or request.content_length > 4096:
        return {"error": "Invalid request."}, 413
    data = _json_body()
    if not data:
        return {"error": "Invalid request."}, 400
    session_id = _parse_uuid(data.get("session_id"))
    peer_id = _parse_uuid(data.get("peer_id"))
    if not session_id or not peer_id:
        return {"error": "Invalid session."}, 400

    owner = fingerprint(request.cookies.get("share_device", ""))
    with closing(connect()) as db, db:
        db.execute(
            "DELETE FROM screen_sessions WHERE id = ? AND (peer_id = ? OR owner = ?)",
            (session_id, peer_id, owner),
        )
        db.execute("DELETE FROM screen_signals WHERE session_id = ?", (session_id,))
    return "", 204


@share.post("/screen/signal")
def screen_signal():
    if request.content_length is None or request.content_length > 65536:
        return {"error": "Signal payload is too large."}, 413
    data = _json_body()
    if not data:
        return {"error": "Invalid signal."}, 400
    session_id = _parse_uuid(data.get("session_id"))
    from_peer = _parse_uuid(data.get("from_peer"))
    to_peer = _parse_uuid(data.get("to_peer"))
    kind = data.get("kind")
    payload = data.get("payload")
    if (
        not session_id
        or not from_peer
        or not to_peer
        or kind not in VALID_KINDS
        or not isinstance(payload, str)
        or len(payload) > 32768
    ):
        return {"error": "Invalid signal."}, 400

    now = time.time()
    with closing(connect()) as db, db:
        _prune(db, now)
        active = db.execute("SELECT 1 FROM screen_sessions WHERE id = ?", (session_id,)).fetchone()
        if not active:
            return {"error": "Screen share session ended."}, 404
        db.execute(
            "INSERT INTO screen_signals (session_id, from_peer, to_peer, kind, payload, created_at) VALUES (?,?,?,?,?,?)",
            (session_id, from_peer, to_peer, kind, payload, now),
        )
    return "", 204


@share.get("/screen/signals")
def screen_signals():
    session_id = _parse_uuid(request.args.get("session_id"))
    peer_id = _parse_uuid(request.args.get("peer_id"))
    after_id = request.args.get("after_id", default=0, type=int)
    if not session_id or not peer_id or after_id is None or after_id < 0:
        return {"error": "Invalid parameters."}, 400

    now = time.time()
    with closing(connect()) as db, db:
        _prune(db, now)
        active = db.execute("SELECT 1 FROM screen_sessions WHERE id = ?", (session_id,)).fetchone()
        if not active:
            return {"active": False, "signals": []}
        rows = db.execute(
            """SELECT id, from_peer, kind, payload
               FROM screen_signals
               WHERE session_id = ? AND to_peer = ? AND id > ?
               ORDER BY id ASC LIMIT 50""",
            (session_id, peer_id, after_id),
        ).fetchall()
    return {
        "active": True,
        "signals": [dict(row) for row in rows],
    }
