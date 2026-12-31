"""
Minimal GitHub OAuth + HMAC-SHA256 signed session cookie auth.
Zero external dependencies — uses Python stdlib only.

Admin access to view & fix question reports is strictly restricted to
ADMIN_GITHUB_USER (default: "dweep-js").
"""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.parse
import urllib.request
from http.cookies import SimpleCookie

COOKIE_NAME = "dp_session"
SESSION_TTL = 60 * 60 * 24 * 14  # 14 days


def admin_username():
    return (os.environ.get("ADMIN_GITHUB_USER", "dweep-js") or "dweep-js").strip().lower()


def is_configured():
    return bool(os.environ.get("GITHUB_CLIENT_ID") and os.environ.get("GITHUB_CLIENT_SECRET"))


def _secret():
    s = os.environ.get("SESSION_SECRET", "")
    if s:
        return s.encode("utf-8")
    # Ephemeral fallback for local dev only — always set SESSION_SECRET on Vercel!
    if not hasattr(_secret, "_fallback"):
        _secret._fallback = secrets.token_bytes(32)
    return _secret._fallback


def _sign(payload_b64):
    return hmac.new(_secret(), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()


def encode_session(user):
    data = {
        "login": user["login"],
        "avatar_url": user.get("avatar_url", ""),
        "exp": int(time.time()) + SESSION_TTL,
    }
    raw = json.dumps(data, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = _sign(b64)
    return f"{b64}.{sig}"


def decode_session(token):
    if not token or "." not in token:
        return None
    b64, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(_sign(b64), sig):
        return None
    pad = "=" * ((4 - len(b64) % 4) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        if not data.get("login"):
            return None
        return data
    except Exception:
        return None


def get_current_user(headers):
    cookie_hdr = headers.get("Cookie", "")
    if not cookie_hdr:
        return None
    c = SimpleCookie()
    try:
        c.load(cookie_hdr)
    except Exception:
        return None
    morsel = c.get(COOKIE_NAME)
    if not morsel:
        return None
    user = decode_session(morsel.value)
    if user:
        user["is_admin"] = user["login"].lower() == admin_username()
    return user


def is_admin(user):
    return bool(user and user.get("login", "").lower() == admin_username())


def make_cookie_header(value, max_age=SESSION_TTL):
    secure = "; Secure" if os.environ.get("VERCEL") else ""
    return f"{COOKIE_NAME}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}"


def clear_cookie_header():
    secure = "; Secure" if os.environ.get("VERCEL") else ""
    return f"{COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{secure}"


def build_login_url(redirect_uri):
    params = {
        "client_id": os.environ["GITHUB_CLIENT_ID"],
        "redirect_uri": redirect_uri,
        "scope": "read:user",
    }
    return "https://github.com/login/oauth/authorize?" + urllib.parse.urlencode(params)


def exchange_code_for_user(code, redirect_uri):
    body = json.dumps({
        "client_id": os.environ["GITHUB_CLIENT_ID"],
        "client_secret": os.environ["GITHUB_CLIENT_SECRET"],
        "code": code,
        "redirect_uri": redirect_uri,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://github.com/login/oauth/access_token",
        data=body,
        headers={"Accept": "application/json", "Content-Type": "application/json", "User-Agent": "DailyProof/1.0"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        token_data = json.loads(resp.read().decode("utf-8"))
    access_token = token_data.get("access_token")
    if not access_token:
        raise ValueError(token_data.get("error_description") or "GitHub OAuth token exchange failed")

    ureq = urllib.request.Request(
        "https://api.github.com/user",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "DailyProof/1.0",
        },
    )
    with urllib.request.urlopen(ureq, timeout=15) as resp:
        u = json.loads(resp.read().decode("utf-8"))
    return {
        "login": u["login"],
        "avatar_url": u.get("avatar_url", ""),
    }
