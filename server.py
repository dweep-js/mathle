"""
Mathle — Wordle-style daily visual math server.
No accounts, no login, no likes: streaks & heatmap live on the user's device
(just like Wordle), reports open GitHub Issues directly for @dweep-js, and
questions are saved in the GitHub Question Bank with Manim + Neural TTS videos.
"""
import asyncio
import datetime
import hashlib
import hmac
import json
import mimetypes
import os
import re
import threading
import traceback
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import db
import github_bank
import github_reports
import question_gen

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CACHE_VIDEOS = BASE_DIR / "cache" / "videos"

RENDER_LOCK = threading.Lock()
_TTS_CACHE = OrderedDict()
_TTS_LOCK = threading.Lock()
_TTS_MAX_ITEMS = 64

ALLOWED_TTS_VOICES = {
    "en-US-AriaNeural",
    "en-US-GuyNeural",
    "en-US-JennyNeural",
    "en-GB-RyanNeural",
    "en-GB-SoniaNeural",
    "en-IN-PrabhatNeural",
    "en-IN-NeerjaNeural",
}


def _rate_to_edge_str(raw_rate):
    try:
        r = float(raw_rate)
    except Exception:
        r = 1.0
    r = max(0.7, min(1.5, r))
    pct = round((r - 1.0) * 100)
    return f"{pct:+d}%"


async def _edge_synth_bytes(text, voice, rate_str):
    import edge_tts
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate_str)
    buf = bytearray()
    async for chunk in comm.stream():
        if chunk.get("type") == "audio":
            buf.extend(chunk["data"])
    return bytes(buf)


def _synth_tts_mp3(text, voice, raw_rate):
    clean_text = re.sub(r"\s+", " ", (text or "").strip())[:500]
    if not clean_text:
        return b""
    v = voice if voice in ALLOWED_TTS_VOICES else "en-US-AriaNeural"
    rate_str = _rate_to_edge_str(raw_rate)
    key = hashlib.sha1(f"{v}|{rate_str}|{clean_text}".encode("utf-8")).hexdigest()
    with _TTS_LOCK:
        hit = _TTS_CACHE.get(key)
        if hit:
            _TTS_CACHE.move_to_end(key)
            return hit

    candidates = [v] + [fb for fb in ("en-US-AriaNeural", "en-GB-RyanNeural", "en-IN-PrabhatNeural") if fb != v]
    audio = b""
    last_err = None
    for cand in candidates:
        try:
            audio = asyncio.run(_edge_synth_bytes(clean_text, cand, rate_str))
            if audio:
                break
        except Exception as e:
            last_err = e
    if not audio:
        raise last_err or RuntimeError("TTS returned empty audio")

    with _TTS_LOCK:
        _TTS_CACHE[key] = audio
        while len(_TTS_CACHE) > _TTS_MAX_ITEMS:
            _TTS_CACHE.popitem(last=False)
    return audio


def _public_question(q, include_answer=False):
    out = {
        "id": q["id"],
        "date": q.get("date") or q.get("created_date") or datetime.date.today().isoformat(),
        "created_date": q.get("created_date") or q.get("date") or datetime.date.today().isoformat(),
        "topic_key": q.get("topic_key", ""),
        "topics": q.get("topics") or [q.get("chapter", "Class 11 ISC")],
        "chapter": q.get("chapter", "Class 11 ISC"),
        "difficulty": q.get("difficulty", "Core"),
        "source": q.get("source", "Free Verified API"),
        "title": q.get("title", "Mathle"),
        "question": q["question"],
        "visual": q.get("visual", {}),
        "verified": bool(q.get("verified", True)),
        "steps": q.get("steps", []),
    }
    if include_answer:
        out["answer_display"] = q["answer_display"]
    return out


class MathleHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[HTTP] {self.address_string()} - {fmt % args}")

    def _send_json(self, payload, status=200, cache_control="no-store"):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(body)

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
                end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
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

    def _resolve_path_and_qs(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        if "__route" in qs and qs["__route"]:
            path = "/api/" + qs["__route"][0].lstrip("/")
            qs.pop("__route", None)
        elif path in ("/api/index", "/api/index.py"):
            orig = self.headers.get("x-vercel-original-url") or self.headers.get("x-forwarded-uri") or ""
            if orig:
                op = urlparse(orig)
                path = op.path
                qs = parse_qs(op.query)
        return path, qs

    def do_GET(self):
        path, qs = self._resolve_path_and_qs()

        if path == "/api/daily":
            try:
                q = question_gen.get_daily_question()
                self._send_json(
                    {"question": _public_question(q, include_answer=False), "today": datetime.date.today().isoformat()},
                    cache_control="public, s-maxage=300, stale-while-revalidate=600",
                )
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/feed":
            try:
                question_gen.seed_from_bank()
                today_q = question_gen.get_daily_question()
                raw = db.get_feed(limit=30)
                if not raw and today_q:
                    raw = [{"question": today_q}]
                items = [{"question": _public_question(it["question"], include_answer=False)} for it in raw]
                self._send_json(
                    {"items": items, "today": datetime.date.today().isoformat()},
                    cache_control="public, s-maxage=300, stale-while-revalidate=600",
                )
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/random-unsolved":
            try:
                question_gen.seed_from_bank()
                exclude_id = (qs.get("exclude") or [""])[0]
                skip = {s for s in (qs.get("skip") or [""])[0].split(",") if s}
                if exclude_id:
                    skip.add(exclude_id)
                raw = db.get_feed(limit=60)
                candidates = [it["question"] for it in raw if it["question"]["id"] not in skip]
                if candidates:
                    import random
                    q = random.choice(candidates)
                else:
                    q = question_gen.get_new_question()
                self._send_json({"question": _public_question(q, include_answer=False)})
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/tts":
            try:
                text = (qs.get("text") or [""])[0]
                voice = (qs.get("voice") or ["en-US-AriaNeural"])[0]
                rate = (qs.get("rate") or ["1.0"])[0]
                if not text.strip():
                    self._send_json({"error": "Missing text"}, 400)
                    return
                mp3 = _synth_tts_mp3(text, voice, rate)
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Content-Length", str(len(mp3)))
                self.send_header("Cache-Control", "public, max-age=86400, s-maxage=604800")
                self.end_headers()
                self.wfile.write(mp3)
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 502)
            return

        if path == "/api/config":
            cfg = question_gen.load_config()
            self._send_json({
                "provider": cfg["provider"],
                "has_gemini": bool(cfg.get("gemini_api_key")),
                "has_groq": bool(cfg.get("groq_api_key")),
                "has_github_bank": github_bank.is_enabled(),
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

        if path in ("", "/", "/index.html"):
            self._serve_file(STATIC_DIR / "index.html")
            return

        rel = path.lstrip("/")
        target = (STATIC_DIR / rel).resolve()
        if str(target).startswith(str(STATIC_DIR.resolve())) and target.is_file():
            self._serve_file(target)
            return

        if path.startswith("/api/"):
            self._send_json({"error": "Not found", "path": path}, 404)
            return

        self.send_error(404)

    def do_POST(self):
        path, _ = self._resolve_path_and_qs()

        if path == "/api/generate":
            try:
                q = question_gen.get_new_question()
                self._send_json({"question": _public_question(q, include_answer=False)})
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/check":
            body = self._read_json()
            qid = body.get("question_id", "")
            user_ans = body.get("answer", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            res = question_gen.check_answer(q, user_ans)
            self._send_json(res)
            return

        if path == "/api/reveal":
            body = self._read_json()
            qid = body.get("question_id", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            self._send_json({"answer_display": q["answer_display"], "locked": True})
            return

        if path == "/api/solve":
            body = self._read_json()
            expected = os.environ.get("SOLVE_SECRET", "").strip()
            provided = (self.headers.get("X-Solve-Key") or body.get("passkey") or "").strip()
            if not expected:
                self._send_json({"error": "Study Solver is owner-only. Set SOLVE_SECRET in server Environment Variables to enable."}, 403)
                return
            if not provided or not hmac.compare_digest(provided, expected):
                self._send_json({"error": "Invalid owner passkey."}, 403)
                return
            problem = body.get("question", "")
            try:
                solved = question_gen.solve_custom_question(problem)
                self._send_json({"ok": True, "lesson": solved})
            except ValueError as e:
                self._send_json({"error": str(e)}, 400)
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 502)
            return

        if path == "/api/report":
            body = self._read_json()
            qid = body.get("question_id", "")
            reason = body.get("reason", "Wrong answer")
            note = body.get("note", "")
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()
            try:
                if github_reports.is_enabled():
                    rep = github_reports.create_report_issue(q, "player", reason, note)
                    self._send_json({"ok": True, "url": rep.get("url", ""), "backend": "github"})
                else:
                    db.create_report(q["id"], "player", reason, note)
                    self._send_json({"ok": True, "backend": "local"})
            except Exception as e:
                self._send_json({"error": str(e)}, 500)
            return

        if path == "/api/config":
            body = self._read_json()
            allowed = {k: body[k] for k in ("provider", "gemini_api_key", "groq_api_key", "tts_voice", "quality") if k in body}
            cfg = question_gen.save_config(allowed)
            self._send_json({
                "ok": True,
                "provider": cfg["provider"],
                "has_gemini": bool(cfg.get("gemini_api_key")),
                "has_groq": bool(cfg.get("groq_api_key")),
                "has_github_bank": github_bank.is_enabled(),
                "tts_voice": cfg["tts_voice"],
                "quality": cfg["quality"],
            })
            return

        if path == "/api/video":
            body = self._read_json()
            qid = body.get("question_id", "")
            force = bool(body.get("force", False))
            check_only = bool(body.get("check_only", False))
            q = question_gen.find_question_by_id(qid) or question_gen.get_daily_question()

            video_base = os.environ.get("VIDEO_BASE_URL", "").rstrip("/")
            if video_base:
                url = f"{video_base}/{q['id']}.mp4"
                import urllib.request
                exists = False
                try:
                    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Mathle/1.0"})
                    with urllib.request.urlopen(req, timeout=4) as r:
                        exists = (200 <= r.status < 300)
                except Exception:
                    exists = False
                if exists:
                    self._send_json({"video_url": url, "cached": True, "remote": True})
                    return
                if check_only:
                    self._send_json({
                        "status": "rendering",
                        "triggered": False,
                        "steps": q.get("steps", []),
                        "answer_display": q.get("answer_display", ""),
                        "message": "Video isn't uploaded yet — check again in a minute.",
                    })
                    return
                triggered = False
                gh_tok = os.environ.get("GITHUB_TOKEN", "")
                gh_repo = os.environ.get("GITHUB_REPO", "")
                if gh_tok and gh_repo:
                    gh_headers = {
                        "Authorization": f"Bearer {gh_tok}",
                        "Accept": "application/vnd.github+json",
                        "X-GitHub-Api-Version": "2022-11-28",
                        "User-Agent": "Mathle/1.0",
                        "Content-Type": "application/json",
                    }
                    try:
                        # Guard: never stack duplicate workflow runs across any active state
                        chk_req = urllib.request.Request(
                            f"https://api.github.com/repos/{gh_repo}/actions/workflows/daily-render.yml/runs?per_page=10",
                            headers=gh_headers,
                        )
                        with urllib.request.urlopen(chk_req, timeout=5) as cr:
                            cdata = json.loads(cr.read().decode("utf-8"))
                            busy = any(r.get("status") != "completed" for r in cdata.get("workflow_runs", []))
                        if busy:
                            triggered = True
                        else:
                            dreq = urllib.request.Request(
                                f"https://api.github.com/repos/{gh_repo}/actions/workflows/daily-render.yml/dispatches",
                                data=json.dumps({"ref": "main", "inputs": {"question_id": q["id"]}}).encode("utf-8"),
                                method="POST",
                                headers=gh_headers,
                            )
                            urllib.request.urlopen(dreq, timeout=6).read()
                            triggered = True
                    except Exception:
                        pass
                self._send_json({
                    "status": "rendering",
                    "triggered": triggered,
                    "steps": q.get("steps", []),
                    "answer_display": q.get("answer_display", ""),
                    "message": "Video is rendering on GitHub Actions (~1–2 min) — here is the step-by-step solution meanwhile." if triggered else "Video has not been rendered yet — here is the step-by-step solution.",
                })
                return

            if os.environ.get("VERCEL"):
                self._send_json({"error": "Set VIDEO_BASE_URL in Vercel Environment Variables to stream daily Manim + Neural TTS MP4s."}, 501)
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
                self._send_json({"video_url": f"/cache/videos/{out_mp4.name}", "cached": cached, "voice": cfg.get("tts_voice")})
            except Exception as e:
                traceback.print_exc()
                self._send_json({"error": str(e)}, 500)
            return

        self.send_error(404)


# Backwards-compatible alias for api/index.py
DailyProofHandler = MathleHandler


def main():
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("127.0.0.1", port), MathleHandler)
    print(f"Mathle (Wordle-style · Rosé Pine · Manim TTS) running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")


if __name__ == "__main__":
    main()
