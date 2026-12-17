import secrets
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from flask import Response, abort, make_response, redirect, render_template, request, send_from_directory, url_for
from werkzeug.utils import send_file

from .database import connect
from .groups import active_group, can_access_record, current_user, user_groups
from .http import MAX_FILE, fingerprint, remember_device
from .routes import share

CAPACITY = 5 * 1024**3
CHUNK = 256 * 1024
PREVIEW_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif",
    ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm",
    ".mov": "video/quicktime", ".ogv": "video/ogg",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
    ".oga": "audio/ogg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac",
    ".pdf": "application/pdf",
    **dict.fromkeys((".txt", ".md", ".csv", ".log", ".json"), "text/plain"),
}


@share.app_template_filter("preview_type")
def preview_type(name):
    return PREVIEW_TYPES.get(Path(name).suffix.lower(), "")


DIST_DIR = Path(__file__).parent / "static" / "dist"


def _query_state(before: int, user: str):
    with closing(connect()) as db:
        grp = active_group(db, user)
        grps = user_groups(db, user)
        if grp:
            rows = db.execute(
                """SELECT id,kind,name,substr(note,1,320) AS preview,size,created,owner,owner_user
                   FROM items WHERE id < ? AND group_id = ? ORDER BY id DESC LIMIT 21""",
                (before, grp["id"]),
            ).fetchall()
        else:
            rows = db.execute(
                """SELECT id,kind,name,substr(note,1,320) AS preview,size,created,owner,owner_user
                   FROM items WHERE id < ? AND group_id IS NULL AND owner_user = ? ORDER BY id DESC LIMIT 21""",
                (before, user),
            ).fetchall()
    return grp, grps, rows


@share.get("/api/state")
def api_state():
    before = request.args.get("before", type=int)
    if before is None or not 0 < before < 2**63:
        before = 2**63 - 1
    user = current_user()
    grp, grps, rows = _query_state(before, user)
    owner = fingerprint(request.cookies.get("share_device", ""))
    gid_tag = grp["id"] if grp else "personal"
    version = fingerprint(
        f"{user}:{gid_tag}:{len(grps)}:" + ",".join(f"{row['id']}-{int(row['owner'] == owner or row['owner_user'] == user)}" for row in rows)
    )
    if request.if_none_match.contains(version):
        response = make_response("", 304)
    else:
        page_rows = rows[:20]
        older = len(rows) > 20
        items_payload = [
            {
                "id": row["id"],
                "kind": row["kind"],
                "name": row["name"],
                "preview": row["preview"],
                "size": row["size"],
                "created": row["created"],
                "mine": bool(row["owner"] == owner or row["owner_user"] == user),
                "preview_type": preview_type(row["name"]) if row["kind"] == "file" else "",
            }
            for row in page_rows
        ]
        response = make_response(
            {
                "current_user": user,
                "groups": grps,
                "active_group": grp,
                "items": items_payload,
                "older": older,
                "next_before": page_rows[-1]["id"] if older and page_rows else None,
                "version": version,
            }
        )
    response.set_etag(version)
    response.vary.add("Cookie")
    if not request.cookies.get("share_device"):
        remember_device(response, secrets.token_urlsafe(32))
    return response


@share.get("/")
def index():
    fragment = request.args.get("items") == "1"
    if not fragment and (DIST_DIR / "index.html").is_file():
        response = make_response(send_from_directory(DIST_DIR, "index.html"))
        if not request.cookies.get("share_device"):
            remember_device(response, secrets.token_urlsafe(32))
        return response

    before = request.args.get("before", type=int)
    if before is None or not 0 < before < 2**63:
        before = 2**63 - 1
    user = current_user()
    grp, grps, rows = _query_state(before, user)

    owner = fingerprint(request.cookies.get("share_device", ""))
    gid_tag = grp["id"] if grp else "personal"
    version = fingerprint(f"{user}:{gid_tag}:" + ",".join(f"{row['id']}-{int(row['owner'] == owner)}" for row in rows))
    if fragment and request.if_none_match.contains(version):
        response = make_response("", 304)
    else:
        template = "items.html" if fragment else "index.html"
        response = make_response(
            render_template(
                template,
                items=rows[:20],
                older=len(rows) > 20,
                owner=owner,
                version=version,
                current_user=user,
                groups=grps,
                active_group=grp,
            )
        )
    if fragment:
        response.set_etag(version)
        response.vary.add("Cookie")
    elif not request.cookies.get("share_device"):
        remember_device(response, secrets.token_urlsafe(32))
    return response


@share.post("/add")
def add():
    upload = request.files.get("file")
    note = request.form.get("note", "")
    if upload and upload.filename:
        name = "".join(c for c in upload.filename.replace("\\", "/").split("/")[-1] if c.isprintable())[:180] or "download"
        size = upload.stream.seek(0, 2)
        upload.stream.seek(0)
        if size > MAX_FILE:
            abort(413)
        kind, note = "file", ""
    elif note.strip():
        size = len(note.encode())
        if size > 256 * 1024:
            abort(400, "Text must fit within 256 KiB.")
        kind, name = "text", "Text note"
    else:
        abort(400, "Choose a file or enter some text to share.")

    user = current_user()
    token = request.cookies.get("share_device") or secrets.token_urlsafe(32)
    with closing(connect()) as db, db:
        grp = active_group(db, user)
        gid = grp["id"] if grp else None
        db.execute("BEGIN IMMEDIATE")
        used = db.execute("SELECT coalesce(sum(size),0) FROM items").fetchone()[0]
        if used + size > CAPACITY:
            abort(409, "The share is full. Remove an upload from this browser to free up space.")
        item = db.execute(
            """INSERT INTO items(kind,name,note,size,created,owner,group_id,owner_user,content)
               VALUES (?,?,?,?,?,?,?,?,zeroblob(?))""",
            (kind, name, note, size, datetime.now(timezone.utc).isoformat(), fingerprint(token), gid, user, size if kind == "file" else 0),
        ).lastrowid
        if kind == "file" and size:
            with db.blobopen("items", "content", item, readonly=False) as blob:
                while chunk := upload.stream.read(CHUNK):
                    blob.write(chunk)
    if "application/json" in request.headers.get("Accept", ""):
        response = make_response({"ok": True, "id": item}, 201)
    else:
        response = redirect(url_for("share.index", shared=item), code=303)
    return remember_device(response, token)


@share.get("/item/<int:item_id>")
def get_item(item_id):
    if item_id >= 2**63:
        abort(404)
    user = current_user()
    db = connect()
    try:
        item = db.execute("SELECT kind,name,note,size,group_id,owner_user FROM items WHERE id=?", (item_id,)).fetchone()
        if item is None or not can_access_record(db, user, item["group_id"], item["owner_user"]):
            abort(404)
        if item["kind"] == "text":
            response = Response(item["note"], content_type="text/plain; charset=utf-8")
        else:
            inline = request.args.get("preview") == "1"
            mime = preview_type(item["name"]) if inline else "application/octet-stream"
            if not mime:
                abort(404)
            blob = db.blobopen("items", "content", item_id, readonly=True)
            response = send_file(blob, request.environ, mimetype=mime,
                                 as_attachment=not inline, download_name=item["name"], conditional=False)
            response.content_length = item["size"]
            if inline:
                response.make_conditional(request, accept_ranges=True, complete_length=item["size"])
            response.direct_passthrough = False
            response.call_on_close(db.close)
            db = None
        policy = "default-src 'none'; frame-ancestors 'none'"
        if response.mimetype != "application/pdf":
            policy = "sandbox; " + policy
        response.headers["Content-Security-Policy"] = policy
        return response
    finally:
        if db is not None:
            db.close()


@share.post("/item/<int:item_id>/remove")
def remove(item_id):
    if item_id >= 2**63:
        abort(404)
    user = current_user()
    owner = fingerprint(request.cookies.get("share_device", ""))
    with closing(connect()) as db, db:
        item = db.execute("SELECT group_id,owner_user,owner FROM items WHERE id=?", (item_id,)).fetchone()
        if not item or not can_access_record(db, user, item["group_id"], item["owner_user"]):
            abort(404)
        if item["owner"] != owner and item["owner_user"] != user:
            abort(403)
        db.execute("DELETE FROM items WHERE id=?", (item_id,))
    if "application/json" in request.headers.get("Accept", ""):
        return {"ok": True}, 200
    return redirect(url_for("share.index"), code=303)
