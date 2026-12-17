import os
import sqlite3
from contextlib import closing
from pathlib import Path

from flask import current_app

DEFAULT_DATABASE = Path(os.environ.get("SHARE_DATA", "data")) / "share.sqlite3"


def connect():
    db = sqlite3.connect(current_app.config["DATABASE"], timeout=45)
    db.row_factory = sqlite3.Row
    return db


def initialize():
    Path(current_app.config["DATABASE"]).parent.mkdir(parents=True, exist_ok=True)
    with closing(connect()) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS items (
            id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL,
            note TEXT NOT NULL, size INTEGER NOT NULL, created TEXT NOT NULL,
            owner TEXT NOT NULL, content BLOB)""")
        db.execute("""CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS screen_sessions (
            id TEXT PRIMARY KEY, peer_id TEXT NOT NULL, name TEXT NOT NULL,
            owner TEXT NOT NULL, started_at REAL NOT NULL, updated_at REAL NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS screen_signals (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
            from_peer TEXT NOT NULL, to_peer TEXT NOT NULL, kind TEXT NOT NULL,
            payload TEXT NOT NULL, created_at REAL NOT NULL)""")
        db.execute("CREATE INDEX IF NOT EXISTS idx_screen_signals_target ON screen_signals (session_id, to_peer, id)")
        db.execute("""CREATE TABLE IF NOT EXISTS groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            invite_code TEXT UNIQUE NOT NULL,
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL)""")
        db.execute("""CREATE TABLE IF NOT EXISTS group_members (
            group_id INTEGER NOT NULL,
            username TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'member',
            PRIMARY KEY (group_id, username))""")
        db.execute("BEGIN IMMEDIATE")
        for tbl in ("items", "messages"):
            cols = {row["name"] for row in db.execute(f"PRAGMA table_info({tbl})")}
            if "group_id" not in cols:
                db.execute(f"ALTER TABLE {tbl} ADD COLUMN group_id INTEGER")
            if "owner_user" not in cols:
                db.execute(f"ALTER TABLE {tbl} ADD COLUMN owner_user TEXT")
        if "owner" not in {row["name"] for row in db.execute("PRAGMA table_info(messages)")}:
            db.execute("ALTER TABLE messages ADD COLUMN owner TEXT")
        db.commit()
