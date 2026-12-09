import secrets
from contextlib import closing
from datetime import datetime, timezone
from uuid import UUID

from flask import abort, make_response, request

from .database import connect
from .http import fingerprint, remember_device
from .routes import share


@share.get("/chat")
def chat_history():
    owner = fingerprint(request.cookies.get("share_device", ""))
    with closing(connect()) as db:
        rows = db.execute("""SELECT id, name, body, created, owner IS ? AS mine
            FROM messages ORDER BY id DESC LIMIT 80""", (owner,)).fetchall()
    version = fingerprint(",".join(f"{row['id']}-{row['mine']}" for row in rows))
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
    name, body = data["name"].strip(), data["body"].strip()
    if not name or len(name) > 32 or not body or len(body) > 2000:
        return {"error": "Use a name up to 32 characters and a message up to 2,000 characters."}, 400
    try:
        request_id = str(UUID(data["request_id"]))
    except ValueError:
        return {"error": "Invalid message ID."}, 400
    token = request.cookies.get("share_device") or secrets.token_urlsafe(32)
    with closing(connect()) as db, db:
        db.execute("""INSERT INTO messages (request_id,name,body,created,owner) VALUES (?,?,?,?,?)
            ON CONFLICT(request_id) DO NOTHING""",
            (request_id, name, body, datetime.now(timezone.utc).isoformat(), fingerprint(token)))
    return remember_device(make_response("", 204), token)


@share.post("/chat/<int:message_id>/remove")
def remove_message(message_id):
    token = request.cookies.get("share_device")
    if not token or message_id >= 2**63:
        abort(404)
    with closing(connect()) as db, db:
        result = db.execute("DELETE FROM messages WHERE id=? AND owner=?", (message_id, fingerprint(token)))
        if not result.rowcount:
            abort(404)
    return "", 204
