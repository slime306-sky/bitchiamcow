import secrets
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from flask import Response, abort, make_response, redirect, render_template, request, url_for
from werkzeug.utils import send_file

from .database import connect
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


@share.get("/")
def index():
    before = request.args.get("before", type=int)
    if before is None or not 0 < before < 2**63:
        before = 2**63 - 1
    with closing(connect()) as db:
        rows = db.execute("""SELECT id,kind,name,substr(note,1,320) AS preview,size,created,owner
            FROM items WHERE id < ? ORDER BY id DESC LIMIT 21""", (before,)).fetchall()
    owner = fingerprint(request.cookies.get("share_device", ""))
    # Items are immutable. IDs, order and removal permissions determine the list.
    version = fingerprint(",".join(f"{row['id']}-{int(row['owner'] == owner)}" for row in rows))
    fragment = request.args.get("items") == "1"
    if fragment and request.if_none_match.contains(version):
        response = make_response("", 304)
    else:
        template = "items.html" if fragment else "index.html"
        response = make_response(render_template(template, items=rows[:20], older=len(rows) > 20,
                                                 owner=owner, version=version))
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

    token = request.cookies.get("share_device") or secrets.token_urlsafe(32)
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        used = db.execute("SELECT coalesce(sum(size),0) FROM items").fetchone()[0]
        if used + size > CAPACITY:
            abort(409, "The share is full. Remove an upload from this browser to free up space.")
        item = db.execute("""INSERT INTO items(kind,name,note,size,created,owner,content)
            VALUES (?,?,?,?,?,?,zeroblob(?))""", (kind, name, note, size, datetime.now(timezone.utc).isoformat(),
            fingerprint(token), size if kind == "file" else 0)).lastrowid
        if kind == "file" and size:
            with db.blobopen("items", "content", item, readonly=False) as blob:
                while chunk := upload.stream.read(CHUNK):
                    blob.write(chunk)
    response = redirect(url_for("share.index", shared=item), code=303)
    return remember_device(response, token)


@share.get("/item/<int:item_id>")
def get_item(item_id):
    if item_id >= 2**63:
        abort(404)
    db = connect()
    try:
        item = db.execute("SELECT kind,name,note,size FROM items WHERE id=?", (item_id,)).fetchone()
        if item is None:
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
    owner = fingerprint(request.cookies.get("share_device", ""))
    with closing(connect()) as db, db:
        if not db.execute("DELETE FROM items WHERE id=? AND owner=?", (item_id, owner)).rowcount:
            abort(404)
    return redirect(url_for("share.index"), code=303)
