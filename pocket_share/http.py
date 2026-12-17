import hashlib
from urllib.parse import urlsplit

from flask import abort, render_template, request

BASE = "/share/bitchiamcow"
MAX_FILE = 128 * 1024**2


def fingerprint(token):
    return hashlib.sha256(token.encode()).hexdigest()


def remember_device(response, token):
    response.set_cookie("share_device", token, max_age=365 * 86400, secure=True,
                        httponly=True, samesite="Lax", path=BASE + "/")
    return response


def check_origin():
    if request.method == "POST":
        origin = request.headers.get("Origin")
        site = request.headers.get("Sec-Fetch-Site")
        if site == "cross-site":
            abort(403)
        # A browser can suppress the Origin on a same-origin form submission.
        if origin == "null" and site == "same-origin":
            return
        if origin and urlsplit(origin).netloc != request.host:
            abort(403)


def headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers.setdefault("Cache-Control", "no-store")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    )
    return response


def error(exc):
    message = "Choose a file up to 128 MiB." if exc.code == 413 else exc.description
    if "application/json" in request.headers.get("Accept", "") or request.is_json:
        return {"error": message}, exc.code
    return render_template("error.html", message=message), exc.code
