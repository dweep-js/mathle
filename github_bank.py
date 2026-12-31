"""
GitHub-backed Question Bank storage using the GitHub Contents API.
Stores all generated questions (with created_date, chapter, diagram, verified answer)
in `data/questions.json` inside GITHUB_REPO when GITHUB_TOKEN & GITHUB_REPO are set.
Free indefinitely, full Git history, zero database storage cost for the bank!
"""
import base64
import json
import os
import urllib.error
import urllib.request

API = "https://api.github.com"
BANK_PATH = "data/questions.json"


def is_enabled():
    return bool(os.environ.get("GITHUB_TOKEN") and os.environ.get("GITHUB_REPO"))


def _req(method, path, payload=None):
    token = os.environ["GITHUB_TOKEN"]
    url = API + path
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "DailyProof/1.0",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else None


def load_bank():
    """Returns (questions_list, sha_or_none)."""
    repo = os.environ["GITHUB_REPO"]
    try:
        res = _req("GET", f"/repos/{repo}/contents/{BANK_PATH}")
        content = base64.b64decode(res["content"]).decode("utf-8")
        return json.loads(content), res["sha"]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return [], None
        raise


def save_question_to_bank(question):
    """Appends or updates a question in data/questions.json on GitHub with SHA retry."""
    if not is_enabled():
        return False
    repo = os.environ["GITHUB_REPO"]
    q_copy = {
        "id": question["id"],
        "date": question.get("date"),
        "created_date": question.get("created_date") or question.get("date"),
        "topic_key": question.get("topic_key"),
        "topics": question.get("topics", [question.get("chapter")]),
        "chapter": question.get("chapter"),
        "difficulty": question.get("difficulty"),
        "source": question.get("source"),
        "title": question.get("title"),
        "question": question["question"],
        "answer_display": question["answer_display"],
        "accepted": question.get("accepted", []),
        "answer_type": question.get("answer_type", "real"),
        "answer_numeric": question.get("answer_numeric"),
        "answer_complex": question.get("answer_complex"),
        "steps": question.get("steps", []),
        "visual": question.get("visual", {}),
        "verified": bool(question.get("verified", True)),
    }

    for _ in range(3):
        bank, sha = load_bank()
        by_id = {item["id"]: item for item in bank}
        by_id[q_copy["id"]] = q_copy
        updated = sorted(by_id.values(), key=lambda x: (x.get("created_date") or "", x["id"]), reverse=True)
        encoded = base64.b64encode(json.dumps(updated, indent=2, ensure_ascii=False).encode("utf-8")).decode("ascii")
        payload = {
            "message": f"chore(bank): save question {q_copy['id']} ({q_copy['created_date']})",
            "content": encoded,
        }
        if sha:
            payload["sha"] = sha
        try:
            _req("PUT", f"/repos/{repo}/contents/{BANK_PATH}", payload)
            return True
        except urllib.error.HTTPError as e:
            if e.code == 409:
                continue  # SHA conflict — reload and retry cleanly
            raise
    return False
