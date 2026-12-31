"""
GitHub Issues backend for "Report Wrong Question" reports.
Activated automatically when GITHUB_TOKEN and GITHUB_REPO ("owner/repo") are set.
Only @dweep-js (ADMIN_GITHUB_USER) can list and resolve these via our API.
"""
import json
import os
import re
import urllib.request

API = "https://api.github.com"
LABEL = "question-report"


def is_enabled():
    return bool(os.environ.get("GITHUB_TOKEN") and os.environ.get("GITHUB_REPO"))


def _req(method, path, payload=None):
    token = os.environ["GITHUB_TOKEN"]
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        API + path,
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


def create_report_issue(question, reporter, reason, note=""):
    repo = os.environ["GITHUB_REPO"]
    qid = question["id"]
    body = (
        f"<!-- dp-qid:{qid} -->\n"
        f"**Question ID:** `{qid}`\n"
        f"**Title:** {question.get('title', '')}\n"
        f"**Reported by:** @{reporter}\n"
        f"**Reason:** {reason}\n"
        f"**Note:** {note or '_None_'}\n\n"
        f"**Current Question:**\n> {question.get('question', '')}\n\n"
        f"**Current Answer:** `{question.get('answer_display', '')}`\n"
    )
    iss = _req("POST", f"/repos/{repo}/issues", {
        "title": f"[Report] {qid} — {reason}",
        "body": body,
        "labels": [LABEL],
    })
    return {
        "id": iss["number"],
        "question_id": qid,
        "reporter": reporter,
        "reason": reason,
        "note": note,
        "status": "open",
        "url": iss.get("html_url", ""),
        "created_at": (iss.get("created_at") or "").replace("Z", ""),
    }


def list_report_issues():
    repo = os.environ["GITHUB_REPO"]
    issues = _req("GET", f"/repos/{repo}/issues?state=all&labels={LABEL}&per_page=100") or []
    out = []
    for iss in issues:
        body = iss.get("body") or ""
        m_q = re.search(r"dp-qid:([a-zA-Z0-9_-]+)", body)
        m_r = re.search(r"\*\*Reason:\*\*\s*(.+)", body)
        m_rep = re.search(r"\*\*Reported by:\*\*\s*@?(\S+)", body)
        m_note = re.search(r"\*\*Note:\*\*\s*(.+)", body)
        m_cur = re.search(r"\*\*Current Question:\*\*\n>\s*(.+)", body)
        m_ans = re.search(r"\*\*Current Answer:\*\*\s*`([^`]*)`", body)
        out.append({
            "id": iss["number"],
            "question_id": m_q.group(1) if m_q else "",
            "reporter": m_rep.group(1) if m_rep else "anonymous",
            "reason": m_r.group(1).strip() if m_r else "Reported",
            "note": "" if not m_note or m_note.group(1).strip() == "_None_" else m_note.group(1).strip(),
            "status": "resolved" if iss.get("state") == "closed" else "open",
            "title": iss.get("title", ""),
            "question": m_cur.group(1).strip() if m_cur else "",
            "answer_display": m_ans.group(1).strip() if m_ans else "",
            "url": iss.get("html_url", ""),
            "created_at": (iss.get("created_at") or "").replace("Z", ""),
        })
    return out


def close_report_issue(issue_number, summary="Fixed by @dweep-js"):
    repo = os.environ["GITHUB_REPO"]
    _req("POST", f"/repos/{repo}/issues/{int(issue_number)}/comments", {"body": f"✅ **Resolved:** {summary}"})
    _req("PATCH", f"/repos/{repo}/issues/{int(issue_number)}", {"state": "closed"})
    return True
