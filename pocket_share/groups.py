import secrets
from contextlib import closing
from datetime import datetime, timezone

from flask import abort, make_response, redirect, request, url_for

from .database import connect
from .routes import share


def current_user() -> str:
    return (request.headers.get("X-Auth-User") or "").strip().lower() or "anonymous"


def group_member_names(db, gid: int) -> list[str]:
    rows = db.execute(
        "SELECT username FROM group_members WHERE group_id = ? ORDER BY role DESC, username ASC",
        (gid,),
    ).fetchall()
    return [r["username"] for r in rows]


def user_groups(db, user: str) -> list[dict]:
    rows = db.execute(
        """SELECT g.id, g.name, g.invite_code, g.created_by, m.role
           FROM groups g JOIN group_members m ON g.id = m.group_id
           WHERE m.username = ? ORDER BY g.id DESC""",
        (user,),
    ).fetchall()
    return [dict(r) for r in rows]


def active_group(db, user: str) -> dict | None:
    raw = request.args.get("group")
    if raw is None:
        raw = request.cookies.get("share_group", "")
    raw = str(raw).strip()
    if not raw or raw in ("0", "personal", "none"):
        return None
    try:
        gid = int(raw)
    except ValueError:
        return None
    row = db.execute(
        """SELECT g.id, g.name, g.invite_code, g.created_by, m.role
           FROM groups g JOIN group_members m ON g.id = m.group_id
           WHERE g.id = ? AND m.username = ?""",
        (gid, user),
    ).fetchone()
    if not row:
        return None
    d = dict(row)
    d["members"] = group_member_names(db, gid)
    return d


def can_access_record(db, user: str, group_id, owner_user: str | None) -> bool:
    if group_id is None:
        return owner_user == user
    row = db.execute(
        "SELECT 1 FROM group_members WHERE group_id = ? AND username = ?",
        (group_id, user),
    ).fetchone()
    return row is not None


@share.post("/groups/create")
def create_group():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()[:48]
    if not name:
        return {"error": "Group name is required."}, 400
    user = current_user()
    code = secrets.token_urlsafe(10)
    now = datetime.now(timezone.utc).isoformat()
    with closing(connect()) as db, db:
        gid = db.execute(
            "INSERT INTO groups (name, invite_code, created_by, created_at) VALUES (?, ?, ?, ?)",
            (name, code, user, now),
        ).lastrowid
        db.execute(
            "INSERT INTO group_members (group_id, username, role) VALUES (?, ?, 'owner')",
            (gid, user),
        )
    resp = make_response({"id": gid, "name": name, "invite_code": code})
    resp.set_cookie("share_group", str(gid), httponly=True, samesite="Lax", path="/")
    return resp


@share.post("/groups/<int:gid>/invite")
def invite_friend(gid: int):
    data = request.get_json(silent=True) or {}
    friend = (data.get("username") or "").strip().lower()
    if not friend or len(friend) < 2:
        return {"error": "Enter a valid username."}, 400
    user = current_user()
    with closing(connect()) as db, db:
        member = db.execute(
            "SELECT 1 FROM group_members WHERE group_id = ? AND username = ?",
            (gid, user),
        ).fetchone()
        if not member:
            abort(403)
        db.execute(
            "INSERT OR IGNORE INTO group_members (group_id, username, role) VALUES (?, ?, 'member')",
            (gid, friend),
        )
    return {"ok": True, "username": friend}


@share.get("/join/<invite_code>")
def join_group(invite_code: str):
    user = current_user()
    with closing(connect()) as db, db:
        grp = db.execute("SELECT id, name FROM groups WHERE invite_code = ?", (invite_code,)).fetchone()
        if not grp:
            abort(404)
        db.execute(
            "INSERT OR IGNORE INTO group_members (group_id, username, role) VALUES (?, ?, 'member')",
            (grp["id"], user),
        )
    resp = redirect(url_for("share.index", group=grp["id"]), code=302)
    resp.set_cookie("share_group", str(grp["id"]), httponly=True, samesite="Lax", path="/")
    return resp


@share.post("/groups/switch")
def switch_group():
    data = request.get_json(silent=True) or {}
    gid = data.get("group_id")
    resp = make_response({"ok": True})
    if not gid:
        resp.delete_cookie("share_group", path="/")
    else:
        resp.set_cookie("share_group", str(int(gid)), httponly=True, samesite="Lax", path="/")
    return resp


@share.post("/groups/<int:gid>/clear")
def clear_group(gid: int):
    user = current_user()
    with closing(connect()) as db, db:
        member = db.execute(
            "SELECT role FROM group_members WHERE group_id = ? AND username = ?",
            (gid, user),
        ).fetchone()
        if not member:
            abort(403)
        db.execute("DELETE FROM items WHERE group_id = ?", (gid,))
        db.execute("DELETE FROM messages WHERE group_id = ?", (gid,))
    return {"ok": True}


@share.post("/groups/<int:gid>/delete")
def delete_group(gid: int):
    user = current_user()
    with closing(connect()) as db, db:
        member = db.execute(
            "SELECT role FROM group_members WHERE group_id = ? AND username = ?",
            (gid, user),
        ).fetchone()
        if not member or member["role"] != "owner":
            abort(403)
        db.execute("DELETE FROM items WHERE group_id = ?", (gid,))
        db.execute("DELETE FROM messages WHERE group_id = ?", (gid,))
        db.execute("DELETE FROM group_members WHERE group_id = ?", (gid,))
        db.execute("DELETE FROM groups WHERE id = ?", (gid,))
    resp = make_response({"ok": True})
    resp.delete_cookie("share_group", path="/")
    return resp
