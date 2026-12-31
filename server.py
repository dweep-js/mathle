import datetime
import json
import mimetypes
import os
import re
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import auth
import db
import github_bank
import github_reports
import question_gen

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CACHE_VIDEOS = BASE_DIR / "cache" / "videos"

RENDER_LOCK = threading.Lock()


def _public_question(q, include_answer=False):
    out = {
        "id": q["id"],
        "date": q.get("date") or q.get("created_date") or datetime.date.today().isoformat(),
        "created_date": q.get("created_date") or q.get("date") or datetime.date.today().isoformat(),
        "created_at": q.get("created_at") or "",
        "topic_key": q.get("topic_key", ""),
        "topics": q.get("topics") or [q.get("chapter", "Class 11 ISC")],
        "chapter": q.get("chapter", "Class 11 ISC"),
        "difficulty": q.get("difficulty", "Core"),
        "source": q.get("source", "Free Verified API"),
        "title": q.get("title", "Daily Math"),
        "question": q["question"],
        "visual": q.get("visual", {}),
        "verified": bool(q.get("verified", True)),
        "likes": int(q.get("likes", 0)),
        "steps": q.get("steps", []),
    }
    if include_answer:
        out["answer_display"] = q["answer_display"]
    return out


def _get_target_date(q):
    return q.get("date") or datetime.date.today().isoformat()


def _progress_payload():
    return {
        "heatmap": db.get_heatmap(112),
        "library": db.get_library_stats(),
        "chapters": db.get_chapter_mastery(),
        "popularity": db.get_popularity_stats(),
    }


class DailyProofHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[HTTP] {self.address_string()} - {fmt % args}")

    def _send_json(self, payload, status=200, extra_headers=None, cache_control="no-store"):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        for k, v in (extra_headers or []):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _redirect(self, location, extra_headers=None):
        self.send_response(302)
        self.send_header("Location", location)
        for k, v in (extra_headers or []):
            self.send_header(k, v)
        self.end_headers()

    def _callback_url(self):
        if os.environ.get("GITHUB_REDIRECT_URI"):
            return os.environ["GITHUB_REDIRECT_URI"].strip()
        host = self.headers.get("Host", "127.0.0.1:8765")
        proto = self.headers.get("X-Forwarded-Proto", "https" if os.environ.get("VERCEL") else "http")
        return f"{proto}://{host}/api/auth/callback"

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def _serve_file(self, fp, support_range=False):
        if not fp.exists() or not fp.is_file():
            self.send_error(404)
            return
        mime, _ = mimetypes.guess_type(str(fp))
        mime = mime or "application/octet-stream"
        size = fp.stat().st_size

        range_header = self.headers.get("Range") if support_range else None
        if range_header and range_header.startswith("bytes="):
            m = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if m:
                start = int(m.group(1)) if m.group(1) else 0
                end = int(m.group(2)) if m.group(2) else size - 1
                end = min(end, size - 1)
                if start <= end:
                    length = end - start + 1
                    self.send_response(206)
                    self.send_header("Content-Type", mime)
                    self.send_header("Accept-Ranges", "bytes")
                    self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                    self.send_header("Content-Length", str(length))
                    self.end_headers()
                    with fp.open("rb") as f:
                        f.seek(start)
                        self.wfile.write(f.read(length))
                    return

        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(size))
        if support_range:
            self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        with fp.open("rb") as f:
            while chunk := f.read(65536):
                self.wfile.write(chunk)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/daily":
            try:
                q = question_gen.get_daily_question()
                act = db.get_activity(_get_target_date(q))
                show_ans = act["revealed"] or act["solved"]
                payload = _progress_payload()
                payload.update({
                    "question": _public_question(q, include_answer=show_ans),
                    "activity": act,
                })
                self._send_json(payload, cache_control="public, s-maxage=300, stale-while-revalidate=600")
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/feed":
            try:
                question_gen.get_daily_question()
                raw_feed = db.get_feed(limit=30)
                items = []
                for item in raw_feed:
                    q = item["question"]
                    act = item["activity"]
                    show_ans = act["revealed"] or act["solved"]
                    items.append({
                        "question": _public_question(q, include_answer=show_ans),
                        "activity": act,
                    })
                payload = _progress_payload()
                payload.update({
                    "items": items,
                    "today": datetime.date.today().isoformat(),
                })
                self._send_json(payload, cache_control="public, s-maxage=300, stale-while-revalidate=600")
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/random-unsolved":
            try:
                exclude_id = (qs.get("exclude") or [""])[0]
                q = db.get_random_unsolved_question(exclude_id=exclude_id or None)
                if not q:
                    q = question_gen.get_new_question()
                act = db.get_activity_by_question(q["id"], q.get("date"))
                payload = _progress_payload()
                payload.update({
                    "question": _public_question(q, include_answer=act["revealed"] or act["solved"]),
                    "activity": act,
                })
                self._send_json(payload)
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/auth/me":
            user = auth.get_current_user(self.headers)
            self._send_json({
                "user": user,
                "oauth_configured": auth.is_configured(),
                "admin_user": auth.admin_username(),
                "open_reports": db.count_open_reports() if auth.is_admin(user) else 0,
            })
            return

        if path == "/api/auth/login":
            if not auth.is_configured():
                self._send_json({
                    "error": "GitHub OAuth is not configured. Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SESSION_SECRET in Environment Variables."
                }, 501)
                return
            self._redirect(auth.build_login_url(self._callback_url()))
            return

        if path == "/api/auth/callback":
            code = (qs.get("code") or [""])[0]
            if not code:
                self._redirect("/?auth_error=missing_code")
                return
            try:
                user = auth.exchange_code_for_user(code, self._callback_url())
                token = auth.encode_session(user)
                self._redirect("/", extra_headers=[("Set-Cookie", auth.make_cookie_header(token))])
            except Exception as e:
                traceback.print_exc()
                self._redirect("/?auth_error=oauth_failed")
            return

        if path == "/api/auth/logout":
            self._redirect("/", extra_headers=[("Set-Cookie", auth.clear_cookie_header())])
            return

        if path == "/api/reports":
            user = auth.get_current_user(self.headers)
            if not user:
                self._send_json({"error": "Sign in with GitHub first."}, 401)
                return
            if not auth.is_admin(user):
                self._send_json({"error": f"Forbidden: only @{auth.admin_username()} can view and fix reports."}, 403)
                return
            try:
                reps = github_reports.list_report_issues() if github_reports.is_enabled() else db.list_reports()
                self._send_json({"reports": reps, "backend": "github" if github_reports.is_enabled() else "db"})
            except Exception as e:
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/config":
            cfg = question_gen.load_config()
            self._send_json({
                "provider": cfg["provider"],
                "has_gemini": bool(cfg.get("gemini_api_key")),
                "has_groq": bool(cfg.get("groq_api_key")),
                "has_github_bank": github_bank.is_enabled(),
                "has_github_oauth": auth.is_configured(),
                "has_postgres": db.is_postgres(),
                "has_video_base": bool(os.environ.get("VIDEO_BASE_URL")),
                "tts_voice": cfg["tts_voice"],
                "quality": cfg["quality"],
            })
            return

        if path.startswith("/cache/videos/"):
            fname = Path(path).name
            if not re.fullmatch(r"[a-zA-Z0-9._-]+\.mp4", fname):
                self.send_error(400)
                return
            self._serve_file(CACHE_VIDEOS / fname, support_range=True)
            return

        if path == "/":
            self._serve_file(STATIC_DIR / "index.html")
            return

        rel = path.lstrip("/")
        target = (STATIC_DIR / rel).resolve()
        if str(target).startswith(str(STATIC_DIR.resolve())) and target.is_file():
            self._serve_file(target)
            return

        self.send_error(404)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/generate":
            try:
                q = question_gen.get_new_question()
                act = db.get_activity_by_question(q["id"], q.get("created_date"))
                payload = _progress_payload()
                payload.update({
                    "question": _public_question(q, include_answer=False),
                    "activity": act,
                })
                self._send_json(payload)
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/reveal":
            body = self._read_json()
            qid = body.get("question_id", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            d = _get_target_date(q)
            act = db.update_activity(d, q["id"], revealed=True)
            payload = _progress_payload()
            payload.update({
                "answer_display": q["answer_display"],
                "locked": True,
                "activity": act,
            })
            self._send_json(payload)
            return

        if path == "/api/check":
            body = self._read_json()
            qid = body.get("question_id", "")
            user_ans = body.get("answer", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            d = _get_target_date(q)
            cur = db.get_activity(d)

            if cur["revealed"] and not cur["solved"]:
                payload = _progress_payload()
                payload.update({
                    "locked": True,
                    "correct": False,
                    "expected": q["answer_display"],
                    "message": "Locked — you already clicked Show Answer for this question.",
                    "activity": cur,
                })
                self._send_json(payload, status=409)
                return

            if cur["solved"]:
                payload = _progress_payload()
                payload.update({
                    "locked": False,
                    "already_solved": True,
                    "correct": True,
                    "expected": q["answer_display"],
                    "activity": cur,
                })
                self._send_json(payload)
                return

            res = question_gen.check_answer(q, user_ans)
            if res.get("correct"):
                act = db.update_activity(d, q["id"], solved=True, attempted=True, typed_answer=user_ans)
            else:
                act = db.update_activity(d, q["id"], attempted=True, typed_answer=user_ans)
            res.update(_progress_payload())
            res["activity"] = act
            self._send_json(res)
            return

        if path == "/api/report":
            body = self._read_json()
            qid = body.get("question_id", "")
            reason = body.get("reason", "Wrong answer")
            note = body.get("note", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            user = auth.get_current_user(self.headers)
            reporter = user["login"] if user else "anonymous"
            try:
                if github_reports.is_enabled():
                    rep = github_reports.create_report_issue(q, reporter, reason, note)
                    self._send_json({"ok": True, "report": rep, "backend": "github"})
                else:
                    rep = db.create_report(q["id"], reporter, reason, note)
                    self._send_json({"ok": True, "report": rep, "backend": "db"})
            except Exception as e:
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/reports/fix":
            user = auth.get_current_user(self.headers)
            if not user:
                self._send_json({"error": "Sign in with GitHub first."}, 401)
                return
            if not auth.is_admin(user):
                self._send_json({"error": f"Forbidden: only @{auth.admin_username()} can fix reports."}, 403)
                return
            body = self._read_json()
            rid = body.get("report_id")
            qid = body.get("question_id", "")
            new_q = body.get("question")
            new_ans = body.get("answer_display")
            summary = body.get("fix_summary", f"Fixed by @{user['login']}")
            updated = db.fix_question_and_resolve_report(rid, qid, new_q, new_ans, summary)
            if updated and github_bank.is_enabled():
                try:
                    github_bank.save_question_to_bank(updated)
                except Exception:
                    pass
            if github_reports.is_enabled():
                try:
                    github_reports.close_report_issue(rid, summary)
                    reps = github_reports.list_report_issues()
                except Exception:
                    reps = db.list_reports()
            else:
                reps = db.list_reports()
            self._send_json({"ok": True, "reports": reps})
            return

        if path == "/api/like":
            body = self._read_json()
            qid = body.get("question_id", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            d = _get_target_date(q)
            res = db.toggle_like(q["id"], d)
            res.update(_progress_payload())
            self._send_json(res)
            return

        if path == "/api/config":
            body = self._read_json()
            allowed = {}
            for k in ("provider", "gemini_api_key", "groq_api_key", "tts_voice", "quality"):
                if k in body:
                    allowed[k] = body[k]
            cfg = question_gen.save_config(allowed)
            self._send_json({
                "ok": True,
                "provider": cfg["provider"],
                "has_gemini": bool(cfg.get("gemini_api_key")),
                "has_groq": bool(cfg.get("groq_api_key")),
                "has_github_bank": github_bank.is_enabled(),
                "has_postgres": db.is_postgres(),
                "tts_voice": cfg["tts_voice"],
                "quality": cfg["quality"],
            })
            return

        if path == "/api/video":
            body = self._read_json()
            qid = body.get("question_id", "")
            force = bool(body.get("force", False))
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()

            video_base = os.environ.get("VIDEO_BASE_URL", "").rstrip("/")
            if video_base:
                self._send_json({
                    "video_url": f"{video_base}/{q['id']}.mp4",
                    "cached": True,
                    "remote": True,
                })
                return

            if os.environ.get("VERCEL"):
                self._send_json({
                    "error": "Set VIDEO_BASE_URL in Vercel Environment Variables to stream daily Manim + Neural TTS MP4 videos."
                }, 501)
                return

            cfg = question_gen.load_config()
            try:
                import video_gen
                with RENDER_LOCK:
                    out_mp4, cached = video_gen.render_question_video(
                        q,
                        voice=cfg.get("tts_voice", "en-US-AndrewMultilingualNeural"),
                        quality=cfg.get("quality", "l"),
                        force=force,
                    )
                self._send_json({
                    "video_url": f"/cache/videos/{out_mp4.name}",
                    "cached": cached,
                    "voice": cfg.get("tts_voice"),
                })
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        self.send_error(404)


def main():
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("127.0.0.1", port), DailyProofHandler)
    print(f"Daily Proof (Rosé Pine + GitHub Bank + Manim TTS) running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")


if __name__ == "__main__":
    main()
