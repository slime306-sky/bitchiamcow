import secrets
from contextlib import closing
from datetime import datetime, timezone
from uuid import UUID

from flask import abort, make_response, request

from .database import connect
from .groups import active_group, current_user
from .http import fingerprint, remember_device
from .routes import share


@share.get("/chat")
def chat_history():
    user = current_user()
    owner = fingerprint(request.cookies.get("share_device", ""))
    with closing(connect()) as db:
        grp = active_group(db, user)
        if grp:
            rows = db.execute(
                """SELECT id, name, body, created, owner IS ? AS mine
                   FROM messages WHERE group_id = ? ORDER BY id DESC LIMIT 80""",
                (owner, grp["id"]),
            ).fetchall()
        else:
            rows = db.execute(
                """SELECT id, name, body, created, owner IS ? AS mine
                   FROM messages WHERE group_id IS NULL AND owner_user = ? ORDER BY id DESC LIMIT 80""",
                (owner, user),
            ).fetchall()
    gid_tag = grp["id"] if grp else "personal"
    version = fingerprint(f"{user}:{gid_tag}:" + ",".join(f"{row['id']}-{row['mine']}" for row in rows))
    if request.if_none_match.contains(version):
        response = make_response("", 304)
    else:
        response = make_response({"messages": [dict(row) for row in reversed(rows)]})
    response.set_etag(version)
    response.vary.add("Cookie")
    return response


@share.post("/chat")
def send_message():
    if request.content_length is None or request.content_length > 32768:
        return {"error": "The message is too long."}, 413
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not all(isinstance(data.get(k), str) for k in ("name", "body", "request_id")):
        return {"error": "Enter a name and message."}, 400
    name, body = current_user(), data["body"].strip()
    if not name or len(name) > 32 or not body or len(body) > 2000:
        return {"error": "Use a name up to 32 characters and a message up to 2,000 characters."}, 400
    try:
        request_id = str(UUID(data["request_id"]))
    except ValueError:
        return {"error": "Invalid message ID."}, 400
    user = current_user()
    token = request.cookies.get("share_device") or secrets.token_urlsafe(32)
    with closing(connect()) as db, db:
        grp = active_group(db, user)
        gid = grp["id"] if grp else None
        db.execute(
            """INSERT INTO messages (request_id,name,body,created,owner,group_id,owner_user) VALUES (?,?,?,?,?,?,?)
               ON CONFLICT(request_id) DO NOTHING""",
            (request_id, name, body, datetime.now(timezone.utc).isoformat(), fingerprint(token), gid, user),
        )
    return remember_device(make_response("", 204), token)


@share.post("/chat/<int:message_id>/remove")
def remove_message(message_id):
    token = request.cookies.get("share_device")
    if not token or message_id >= 2**63:
        abort(404)
    user = current_user()
    with closing(connect()) as db, db:
        result = db.execute(
            "DELETE FROM messages WHERE id=? AND (owner=? OR owner_user=?)",
            (message_id, fingerprint(token), user),
        )
        if not result.rowcount:
            abort(404)
    return "", 204
