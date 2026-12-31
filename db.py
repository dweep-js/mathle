"""
Hybrid persistence layer for Daily Proof:
- Uses PostgreSQL (e.g. Neon Serverless Postgres) when DATABASE_URL is set
  for fast, atomic likes, streaks, Show Answer locks, popularity, and questions.
- Falls back cleanly to SQLite locally (or /tmp on Vercel without DATABASE_URL).
(Comments live in GitHub Issues via github_comments.py when GITHUB_TOKEN/GITHUB_REPO
are configured, with DB fallback.)
"""
import datetime
import json
import os
import random
import sqlite3
import threading
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path("/tmp/daily_proof.db") if os.environ.get("VERCEL") else (BASE_DIR / "cache" / "daily_proof.db")
_LOCK = threading.Lock()


def _db_url():
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith("postgres://") or url.startswith("postgresql://"):
        return url
    return ""


def is_postgres():
    return bool(_db_url())


def _ph():
    return "%s" if is_postgres() else "?"


def _connect():
    url = _db_url()
    if url:
        import psycopg
        from psycopg.rows import dict_row
        return psycopg.connect(url, row_factory=dict_row)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _q(sql):
    """Translates '?' placeholders to '%s' when running on PostgreSQL."""
    return sql.replace("?", "%s") if is_postgres() else sql


def _dict(row):
    return dict(row) if row is not None else None


def init_db():
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            if is_postgres():
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS questions (
                        id TEXT PRIMARY KEY,
                        date TEXT,
                        topic_key TEXT,
                        topics_json TEXT,
                        chapter TEXT,
                        difficulty TEXT,
                        source TEXT,
                        title TEXT,
                        question TEXT,
                        answer_display TEXT,
                        accepted_json TEXT,
                        answer_type TEXT,
                        answer_numeric DOUBLE PRECISION,
                        answer_complex_json TEXT,
                        steps_json TEXT,
                        visual_json TEXT,
                        verified INTEGER DEFAULT 1,
                        likes INTEGER DEFAULT 0,
                        created_date TEXT,
                        created_at TEXT
                    )
                """)
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS activity (
                        date TEXT PRIMARY KEY,
                        question_id TEXT,
                        liked INTEGER DEFAULT 0,
                        commented INTEGER DEFAULT 0,
                        revealed INTEGER DEFAULT 0,
                        attempted INTEGER DEFAULT 0,
                        solved INTEGER DEFAULT 0,
                        typed_answer TEXT,
                        status TEXT DEFAULT 'none',
                        updated_at TEXT
                    )
                """)
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS comments (
                        id SERIAL PRIMARY KEY,
                        question_id TEXT,
                        author TEXT,
                        body TEXT,
                        votes INTEGER DEFAULT 0,
                        created_at TEXT
                    )
                """)
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS topic_popularity (
                        topic_key TEXT PRIMARY KEY,
                        likes INTEGER DEFAULT 0,
                        shown INTEGER DEFAULT 0
                    )
                """)
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS reports (
                        id SERIAL PRIMARY KEY,
                        question_id TEXT,
                        reporter TEXT,
                        reason TEXT,
                        note TEXT,
                        status TEXT DEFAULT 'open',
                        fix_summary TEXT,
                        created_at TEXT,
                        resolved_at TEXT
                    )
                """)
            else:
                conn.executescript("""
                    CREATE TABLE IF NOT EXISTS questions (
                        id TEXT PRIMARY KEY,
                        date TEXT,
                        topic_key TEXT,
                        topics_json TEXT,
                        chapter TEXT,
                        difficulty TEXT,
                        source TEXT,
                        title TEXT,
                        question TEXT,
                        answer_display TEXT,
                        accepted_json TEXT,
                        answer_type TEXT,
                        answer_numeric REAL,
                        answer_complex_json TEXT,
                        steps_json TEXT,
                        visual_json TEXT,
                        verified INTEGER DEFAULT 1,
                        likes INTEGER DEFAULT 0,
                        created_date TEXT,
                        created_at TEXT
                    );
                    CREATE TABLE IF NOT EXISTS activity (
                        date TEXT PRIMARY KEY,
                        question_id TEXT,
                        liked INTEGER DEFAULT 0,
                        commented INTEGER DEFAULT 0,
                        revealed INTEGER DEFAULT 0,
                        attempted INTEGER DEFAULT 0,
                        solved INTEGER DEFAULT 0,
                        typed_answer TEXT,
                        status TEXT DEFAULT 'none',
                        updated_at TEXT
                    );
                    CREATE TABLE IF NOT EXISTS comments (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        question_id TEXT,
                        author TEXT,
                        body TEXT,
                        votes INTEGER DEFAULT 0,
                        created_at TEXT
                    );
                    CREATE TABLE IF NOT EXISTS topic_popularity (
                        topic_key TEXT PRIMARY KEY,
                        likes INTEGER DEFAULT 0,
                        shown INTEGER DEFAULT 0
                    );
                    CREATE TABLE IF NOT EXISTS reports (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        question_id TEXT,
                        reporter TEXT,
                        reason TEXT,
                        note TEXT,
                        status TEXT DEFAULT 'open',
                        fix_summary TEXT,
                        created_at TEXT,
                        resolved_at TEXT
                    );
                """)
                cols = [r["name"] for r in conn.execute("PRAGMA table_info(questions)").fetchall()]
                if "created_date" not in cols:
                    conn.execute("ALTER TABLE questions ADD COLUMN created_date TEXT")
                    conn.execute("UPDATE questions SET created_date = COALESCE(date, substr(created_at, 1, 10)) WHERE created_date IS NULL")
                if "topics_json" not in cols:
                    conn.execute("ALTER TABLE questions ADD COLUMN topics_json TEXT")
                    conn.execute("UPDATE questions SET topics_json = json_array(chapter) WHERE topics_json IS NULL")
            conn.commit()
        finally:
            conn.close()


def _row_to_question(row):
    r = _dict(row)
    if not r:
        return None
    return {
        "id": r["id"],
        "date": r["date"],
        "topic_key": r["topic_key"],
        "topics": json.loads(r["topics_json"]) if r.get("topics_json") else [r["chapter"]],
        "chapter": r["chapter"],
        "difficulty": r["difficulty"],
        "source": r["source"],
        "title": r["title"],
        "question": r["question"],
        "answer_display": r["answer_display"],
        "accepted": json.loads(r["accepted_json"] or "[]"),
        "answer_type": r["answer_type"],
        "answer_numeric": r["answer_numeric"],
        "answer_complex": json.loads(r["answer_complex_json"]) if r["answer_complex_json"] else None,
        "steps": json.loads(r["steps_json"] or "[]"),
        "visual": json.loads(r["visual_json"] or "{}"),
        "verified": bool(r["verified"]),
        "likes": int(r["likes"] or 0),
        "created_date": r["created_date"] or r["date"] or ((r["created_at"] or "")[:10]),
        "created_at": r["created_at"],
    }


def _compute_status(solved, liked, commented, revealed, attempted):
    if solved:
        return "solved"
    if liked or commented or revealed or attempted:
        return "interacted"
    return "none"


def save_question(q, assign_date=None):
    now = datetime.datetime.now().isoformat(timespec="seconds")
    today_iso = datetime.date.today().isoformat()
    date_val = assign_date if assign_date is not None else q.get("date")
    created_date = q.get("created_date") or date_val or today_iso
    tkey = q.get("topic_key", q.get("visual", {}).get("type", "general"))
    topics_list = q.get("topics") or [q.get("chapter", "Class 11 ISC")]
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("""
                INSERT INTO questions (
                    id, date, topic_key, topics_json, chapter, difficulty, source, title, question,
                    answer_display, accepted_json, answer_type, answer_numeric, answer_complex_json,
                    steps_json, visual_json, verified, likes, created_date, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    date = EXCLUDED.date,
                    topic_key = EXCLUDED.topic_key,
                    topics_json = EXCLUDED.topics_json,
                    chapter = EXCLUDED.chapter,
                    difficulty = EXCLUDED.difficulty,
                    source = EXCLUDED.source,
                    title = EXCLUDED.title,
                    question = EXCLUDED.question,
                    answer_display = EXCLUDED.answer_display,
                    accepted_json = EXCLUDED.accepted_json,
                    answer_type = EXCLUDED.answer_type,
                    answer_numeric = EXCLUDED.answer_numeric,
                    answer_complex_json = EXCLUDED.answer_complex_json,
                    steps_json = EXCLUDED.steps_json,
                    visual_json = EXCLUDED.visual_json,
                    verified = EXCLUDED.verified
            """), (
                q["id"], date_val, tkey,
                json.dumps(topics_list, ensure_ascii=False),
                q.get("chapter", "Class 11 ISC"),
                q.get("difficulty", "Core"),
                q.get("source", "Free Verified API"),
                q.get("title", "Daily Proof"),
                q["question"], q["answer_display"],
                json.dumps(q.get("accepted", []), ensure_ascii=False),
                q.get("answer_type", "real"),
                q.get("answer_numeric"),
                json.dumps(q["answer_complex"]) if q.get("answer_complex") is not None else None,
                json.dumps(q.get("steps", []), ensure_ascii=False),
                json.dumps(q.get("visual", {}), ensure_ascii=False),
                1 if q.get("verified", True) else 0,
                created_date, now,
            ))
            cur.execute(_q("""
                INSERT INTO topic_popularity (topic_key, likes, shown) VALUES (?, 0, 1)
                ON CONFLICT(topic_key) DO UPDATE SET shown = topic_popularity.shown + 1
            """), (tkey,))
            conn.commit()
        finally:
            conn.close()
    return q


def get_question_by_date(date_str):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM questions WHERE date = ? LIMIT 1"), (date_str,))
            return _row_to_question(cur.fetchone())
        finally:
            conn.close()


def get_question_by_id(qid):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM questions WHERE id = ? LIMIT 1"), (qid,))
            return _row_to_question(cur.fetchone())
        finally:
            conn.close()


def get_topic_weights():
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("SELECT topic_key, likes, shown FROM topic_popularity")
            return {r["topic_key"]: {"likes": int(r["likes"] or 0), "shown": int(r["shown"] or 0)} for r in cur.fetchall()}
        finally:
            conn.close()


def get_activity(date_str):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM activity WHERE date = ?"), (date_str,))
            row = _dict(cur.fetchone())
            if not row:
                return {
                    "date": date_str, "liked": False, "commented": False,
                    "revealed": False, "attempted": False, "solved": False,
                    "typed_answer": "", "status": "none",
                }
            return {
                "date": row["date"], "question_id": row["question_id"],
                "liked": bool(row["liked"]), "commented": bool(row["commented"]),
                "revealed": bool(row["revealed"]), "attempted": bool(row["attempted"]),
                "solved": bool(row["solved"]), "typed_answer": row["typed_answer"] or "",
                "status": row["status"] or "none",
            }
        finally:
            conn.close()


def get_activity_by_question(qid, fallback_date=None):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM activity WHERE question_id = ? LIMIT 1"), (qid,))
            row = _dict(cur.fetchone())
            if not row and fallback_date:
                cur.execute(_q("SELECT * FROM activity WHERE date = ? LIMIT 1"), (fallback_date,))
                row = _dict(cur.fetchone())
            if not row:
                return {
                    "date": fallback_date or "", "question_id": qid,
                    "liked": False, "commented": False, "revealed": False,
                    "attempted": False, "solved": False, "typed_answer": "", "status": "none",
                }
            return {
                "date": row["date"], "question_id": row["question_id"],
                "liked": bool(row["liked"]), "commented": bool(row["commented"]),
                "revealed": bool(row["revealed"]), "attempted": bool(row["attempted"]),
                "solved": bool(row["solved"]), "typed_answer": row["typed_answer"] or "",
                "status": row["status"] or "none",
            }
        finally:
            conn.close()


def update_activity(date_str, question_id, **flags):
    now = datetime.datetime.now().isoformat(timespec="seconds")
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM activity WHERE date = ?"), (date_str,))
            row = _dict(cur.fetchone())
            state = {
                "liked": int(row["liked"]) if row else 0,
                "commented": int(row["commented"]) if row else 0,
                "revealed": int(row["revealed"]) if row else 0,
                "attempted": int(row["attempted"]) if row else 0,
                "solved": int(row["solved"]) if row else 0,
                "typed_answer": (row["typed_answer"] or "") if row else "",
            }
            for k in ("liked", "commented", "revealed", "attempted", "solved"):
                if k in flags:
                    state[k] = 1 if flags[k] else 0
            if "typed_answer" in flags:
                state["typed_answer"] = str(flags["typed_answer"])
            status = _compute_status(state["solved"], state["liked"], state["commented"], state["revealed"], state["attempted"])
            cur.execute(_q("""
                INSERT INTO activity (
                    date, question_id, liked, commented, revealed, attempted, solved, typed_answer, status, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(date) DO UPDATE SET
                    question_id = EXCLUDED.question_id,
                    liked = EXCLUDED.liked,
                    commented = EXCLUDED.commented,
                    revealed = EXCLUDED.revealed,
                    attempted = EXCLUDED.attempted,
                    solved = EXCLUDED.solved,
                    typed_answer = EXCLUDED.typed_answer,
                    status = EXCLUDED.status,
                    updated_at = EXCLUDED.updated_at
            """), (
                date_str, question_id,
                state["liked"], state["commented"], state["revealed"], state["attempted"], state["solved"],
                state["typed_answer"], status, now,
            ))
            conn.commit()
            state["status"] = status
            state["date"] = date_str
            return state
        finally:
            conn.close()


def toggle_like(qid, date_str):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT topic_key, topics_json, chapter, likes FROM questions WHERE id = ?"), (qid,))
            qrow = _dict(cur.fetchone())
            if not qrow:
                return None
            cur.execute(_q("SELECT * FROM activity WHERE date = ?"), (date_str,))
            arow = _dict(cur.fetchone())
            was_liked = int(arow["liked"]) if arow else 0
            now_liked = 0 if was_liked else 1
            delta = 1 if now_liked else -1
            new_likes = max(0, int(qrow["likes"] or 0) + delta)
            cur.execute(_q("UPDATE questions SET likes = ? WHERE id = ?"), (new_likes, qid))
            # Credit primary topic_key AND every shared topic tag so cross-topic likes feed the algorithm!
            shared = json.loads(qrow["topics_json"]) if qrow.get("topics_json") else []
            targets = {qrow["topic_key"]} | {t.lower().replace(" ", "_") for t in shared if t}
            sql_pop = _q("""
                INSERT INTO topic_popularity (topic_key, likes, shown) VALUES (?, ?, 0)
                ON CONFLICT(topic_key) DO UPDATE SET likes = GREATEST(0, topic_popularity.likes + ?)
            """ if is_postgres() else """
                INSERT INTO topic_popularity (topic_key, likes, shown) VALUES (?, ?, 0)
                ON CONFLICT(topic_key) DO UPDATE SET likes = MAX(0, likes + ?)
            """)
            for tk in targets:
                cur.execute(sql_pop, (tk, max(0, delta), delta))
            conn.commit()
        finally:
            conn.close()

    act = update_activity(date_str, qid, liked=bool(now_liked))
    return {"liked": bool(now_liked), "likes": new_likes, "activity": act}


def list_comments(qid):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(
                _q("SELECT id, author, body, votes, created_at FROM comments WHERE question_id = ? ORDER BY votes DESC, id DESC"),
                (qid,),
            )
            return [_dict(r) for r in cur.fetchall()]
        finally:
            conn.close()


def add_comment(qid, date_str, author, body):
    clean_author = (str(author or "You").strip() or "You")[:32]
    clean_body = str(body or "").strip()[:500]
    if not clean_body:
        return None
    now = datetime.datetime.now().isoformat(timespec="seconds")
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            if is_postgres():
                cur.execute(
                    "INSERT INTO comments (question_id, author, body, votes, created_at) VALUES (%s, %s, %s, 0, %s) RETURNING id",
                    (qid, clean_author, clean_body, now),
                )
                cid = cur.fetchone()["id"]
            else:
                cur.execute(
                    "INSERT INTO comments (question_id, author, body, votes, created_at) VALUES (?, ?, ?, 0, ?)",
                    (qid, clean_author, clean_body, now),
                )
                cid = cur.lastrowid
            conn.commit()
        finally:
            conn.close()
    act = update_activity(date_str, qid, commented=True)
    return {
        "comment": {"id": cid, "author": clean_author, "body": clean_body, "votes": 0, "created_at": now},
        "activity": act,
    }


def upvote_comment(comment_id):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("UPDATE comments SET votes = votes + 1 WHERE id = ?"), (int(comment_id),))
            cur.execute(_q("SELECT votes FROM comments WHERE id = ?"), (int(comment_id),))
            row = _dict(cur.fetchone())
            conn.commit()
            return int(row["votes"]) if row else 0
        finally:
            conn.close()


def get_feed(limit=30):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute(_q("SELECT * FROM questions WHERE date IS NOT NULL ORDER BY date DESC LIMIT ?"), (limit,))
            rows = cur.fetchall()
            items = []
            for r in rows:
                q = _row_to_question(r)
                cur.execute(_q("SELECT * FROM activity WHERE date = ?"), (q["date"],))
                act = _dict(cur.fetchone())
                cur.execute(_q("SELECT COUNT(*) AS cnt FROM comments WHERE question_id = ?"), (q["id"],))
                c_row = _dict(cur.fetchone())
                items.append({
                    "question": q,
                    "activity": {
                        "liked": bool(act["liked"]) if act else False,
                        "commented": bool(act["commented"]) if act else False,
                        "revealed": bool(act["revealed"]) if act else False,
                        "attempted": bool(act["attempted"]) if act else False,
                        "solved": bool(act["solved"]) if act else False,
                        "status": act["status"] if act else "none",
                        "typed_answer": (act["typed_answer"] or "") if act else "",
                    },
                    "comment_count": int(c_row["cnt"] if c_row else 0),
                })
            return items
        finally:
            conn.close()


def get_heatmap(days=112):
    today = datetime.date.today()
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("SELECT date, status FROM activity")
            by_date = {r["date"]: r["status"] for r in cur.fetchall()}
        finally:
            conn.close()

    cells = []
    solved_total = 0
    interacted_total = 0
    for i in range(days - 1, -1, -1):
        d = today - datetime.timedelta(days=i)
        ds = d.isoformat()
        st = by_date.get(ds, "none")
        if st == "solved":
            solved_total += 1
        elif st == "interacted":
            interacted_total += 1
        cells.append({"date": ds, "status": st, "weekday": d.weekday()})

    streak = 0
    d = today
    if by_date.get(d.isoformat()) != "solved":
        d = today - datetime.timedelta(days=1)
    while by_date.get(d.isoformat()) == "solved":
        streak += 1
        d -= datetime.timedelta(days=1)

    return {
        "cells": cells,
        "streak": streak,
        "solved_total": solved_total,
        "interacted_total": interacted_total,
    }


def _collect_algo_inputs():
    """Gathers per-topic stats, last-seen date, mastery gaps, and global solve rate."""
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("SELECT topic_key, likes, shown FROM topic_popularity")
            topic_stats = {
                r["topic_key"]: {"likes": int(r["likes"] or 0), "shown": int(r["shown"] or 0), "solved": 0}
                for r in cur.fetchall()
            }
            cur.execute("""
                SELECT q.topic_key,
                       MAX(COALESCE(q.created_date, q.date)) AS last_seen,
                       COUNT(DISTINCT CASE WHEN COALESCE(a.solved, 0) = 1 THEN q.id END) AS solved_cnt,
                       COUNT(DISTINCT CASE WHEN COALESCE(a.revealed, 0) = 1 AND COALESCE(a.solved, 0) = 0 THEN q.id END) AS gap_cnt
                FROM questions q
                LEFT JOIN activity a ON a.question_id = q.id
                GROUP BY q.topic_key
            """)
            last_seen = {}
            gaps = {}
            for r in cur.fetchall():
                tk = r["topic_key"] or "general"
                last_seen[tk] = r["last_seen"]
                gaps[tk] = int(r["gap_cnt"] or 0)
                if tk not in topic_stats:
                    topic_stats[tk] = {"likes": 0, "shown": 0, "solved": 0}
                topic_stats[tk]["solved"] = int(r["solved_cnt"] or 0)

            cur.execute("""
                SELECT
                    SUM(CASE WHEN solved = 1 THEN 1 ELSE 0 END) AS s_cnt,
                    SUM(CASE WHEN attempted = 1 OR revealed = 1 THEN 1 ELSE 0 END) AS a_cnt
                FROM activity
            """)
            row = _dict(cur.fetchone()) or {}
            return topic_stats, last_seen, gaps, int(row.get("s_cnt") or 0), int(row.get("a_cnt") or 0)
        finally:
            conn.close()


def compute_topic_scores(sample=False, seed=None):
    import algo
    topic_stats, last_seen, gaps, _, _ = _collect_algo_inputs()
    return algo.score_topics(topic_stats, last_seen, gaps, seed=seed, sample=sample)


def recommend_next_topic(seed=None):
    import algo
    topic_stats, last_seen, gaps, s_cnt, a_cnt = _collect_algo_inputs()
    pick = algo.pick_topic(topic_stats, last_seen, gaps, seed=seed)
    target_diff, acc = algo.compute_target_difficulty(s_cnt, a_cnt)
    return pick, target_diff, acc


def get_popularity_stats():
    return compute_topic_scores(sample=False)


def create_report(qid, reporter, reason, note=""):
    now = datetime.datetime.now().isoformat(timespec="seconds")
    clean_reporter = (str(reporter or "anonymous").strip() or "anonymous")[:40]
    clean_reason = (str(reason or "Wrong answer").strip() or "Wrong answer")[:80]
    clean_note = str(note or "").strip()[:500]
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            if is_postgres():
                cur.execute(
                    "INSERT INTO reports (question_id, reporter, reason, note, status, created_at) VALUES (%s, %s, %s, %s, 'open', %s) RETURNING id",
                    (qid, clean_reporter, clean_reason, clean_note, now),
                )
                rid = cur.fetchone()["id"]
            else:
                cur.execute(
                    "INSERT INTO reports (question_id, reporter, reason, note, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)",
                    (qid, clean_reporter, clean_reason, clean_note, now),
                )
                rid = cur.lastrowid
            conn.commit()
            return {"id": rid, "question_id": qid, "reporter": clean_reporter, "reason": clean_reason, "note": clean_note, "status": "open", "created_at": now}
        finally:
            conn.close()


def list_reports():
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("""
                SELECT r.id, r.question_id, r.reporter, r.reason, r.note, r.status,
                       r.fix_summary, r.created_at, r.resolved_at,
                       q.title, q.question, q.answer_display, q.chapter
                FROM reports r
                LEFT JOIN questions q ON q.id = r.question_id
                ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.id DESC
            """)
            return [_dict(r) for r in cur.fetchall()]
        finally:
            conn.close()


def count_open_reports():
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) AS cnt FROM reports WHERE status = 'open'")
            return int(_dict(cur.fetchone())["cnt"])
        finally:
            conn.close()


def fix_question_and_resolve_report(report_id, qid, new_question=None, new_answer=None, fix_summary="Fixed by dweep-js"):
    now = datetime.datetime.now().isoformat(timespec="seconds")
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            if new_question and str(new_question).strip():
                cur.execute(_q("UPDATE questions SET question = ? WHERE id = ?"), (str(new_question).strip(), qid))
            if new_answer is not None and str(new_answer).strip():
                ans = str(new_answer).strip()
                cur.execute(_q("UPDATE questions SET answer_display = ?, accepted_json = ? WHERE id = ?"), (ans, json.dumps([ans]), qid))
            cur.execute(
                _q("UPDATE reports SET status = 'resolved', fix_summary = ?, resolved_at = ? WHERE id = ?"),
                (str(fix_summary or "Resolved")[:200], now, int(report_id)),
            )
            conn.commit()
        finally:
            conn.close()
    return get_question_by_id(qid)


def get_random_unsolved_question(exclude_id=None):
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("""
                SELECT q.*
                FROM questions q
                LEFT JOIN activity a ON a.question_id = q.id
                WHERE COALESCE(a.solved, 0) = 0
                  AND COALESCE(a.revealed, 0) = 0
                ORDER BY q.created_at DESC
            """)
            rows = cur.fetchall()
            cur.execute("SELECT topic_key, likes FROM topic_popularity")
            weights_map = {r["topic_key"]: int(r["likes"] or 0) for r in cur.fetchall()}
        finally:
            conn.close()

    candidates = [_row_to_question(r) for r in rows]
    if exclude_id and len(candidates) > 1:
        candidates = [c for c in candidates if c["id"] != exclude_id]
    if not candidates:
        return None
    w = [1.0 + weights_map.get(c["topic_key"], 0) * 0.75 for c in candidates]
    return random.choices(candidates, weights=w, k=1)[0]


def get_library_stats():
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("SELECT COUNT(*) AS cnt FROM questions")
            total = _dict(cur.fetchone())["cnt"]
            cur.execute("""
                SELECT COUNT(DISTINCT q.id) AS cnt FROM questions q
                JOIN activity a ON a.question_id = q.id WHERE a.solved = 1
            """)
            solved = _dict(cur.fetchone())["cnt"]
            cur.execute("""
                SELECT COUNT(DISTINCT q.id) AS cnt FROM questions q
                JOIN activity a ON a.question_id = q.id WHERE a.revealed = 1 AND a.solved = 0
            """)
            locked = _dict(cur.fetchone())["cnt"]
            cur.execute("SELECT COALESCE(SUM(likes), 0) AS cnt FROM questions")
            total_likes = _dict(cur.fetchone())["cnt"]
            return {
                "total": int(total),
                "solved": int(solved),
                "locked": int(locked),
                "unsolved": max(0, int(total) - int(solved) - int(locked)),
                "likes": int(total_likes or 0),
            }
        finally:
            conn.close()


def get_chapter_mastery():
    """Returns per-chapter solved/seen counts for the Progress Rings & Mastery UI."""
    with _LOCK:
        conn = _connect()
        try:
            cur = conn.cursor()
            cur.execute("""
                SELECT q.chapter,
                       COUNT(DISTINCT q.id) AS total,
                       COUNT(DISTINCT CASE WHEN COALESCE(a.solved, 0) = 1 THEN q.id END) AS solved,
                       COUNT(DISTINCT CASE WHEN COALESCE(a.revealed, 0) = 1 AND COALESCE(a.solved, 0) = 0 THEN q.id END) AS locked
                FROM questions q
                LEFT JOIN activity a ON a.question_id = q.id
                GROUP BY q.chapter
                ORDER BY solved DESC, total DESC, q.chapter ASC
            """)
            return [
                {
                    "chapter": r["chapter"] or "Class 11 ISC",
                    "total": int(r["total"]),
                    "solved": int(r["solved"]),
                    "locked": int(r["locked"]),
                }
                for r in cur.fetchall()
            ]
        finally:
            conn.close()


init_db()
