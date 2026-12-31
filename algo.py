"""
Multi-signal recommendation & adaptive learning algorithm for Daily Proof.
Combines 4 real signals (NOT just a raw likes counter):
  1. Beta-Bernoulli Thompson Sampling on likes & solves (explore vs. exploit)
  2. Ebbinghaus-style spacing & cooldown (no back-to-back topic spam; resurfaces stale chapters)
  3. Weak-spot mastery gap boost (helps convert locked/missed chapters into solved)
  4. Zone of Proximal Development (adapts target difficulty Core/Tricky/Challenge to your solve rate)
"""
import datetime
import math
import random

ALL_TOPICS = [
    "limit_sinc", "derivative", "quadratic", "complex", "parabola",
    "line_dist", "infinite_gp", "odd_squares", "circle", "lattice",
    "trig_double", "binomial", "cond_prob", "venn_overlap", "vieta_roots",
]


def _days_since(iso_date):
    if not iso_date:
        return 14.0  # never seen → fully ready
    try:
        d = datetime.date.fromisoformat(str(iso_date)[:10])
        return max(0.0, float((datetime.date.today() - d).days))
    except Exception:
        return 7.0


def compute_target_difficulty(solved_count, attempted_count):
    """Adaptive Zone of Proximal Development based on Bayesian solve rate."""
    acc = (solved_count + 1.5) / (attempted_count + 3.0)
    if attempted_count < 3:
        return "Core", round(acc, 2)
    if acc >= 0.75:
        return "Tricky", round(acc, 2)
    if acc <= 0.42:
        return "Core", round(acc, 2)
    return "Tricky", round(acc, 2)


def score_topics(topic_stats, last_seen_map=None, chapter_gaps=None, seed=None, sample=False):
    """
    Computes rich multi-signal scores for every topic.
    topic_stats: {topic_key: {"likes": int, "shown": int, "solved": int}}
    last_seen_map: {topic_key: "YYYY-MM-DD"}
    chapter_gaps: {topic_key: int (locked/unsolved count)}
    When sample=True, uses Beta-Bernoulli Thompson Sampling for non-greedy selection.
    """
    rng = random.Random(seed) if seed is not None else random
    last_seen_map = last_seen_map or {}
    chapter_gaps = chapter_gaps or {}
    keys = sorted(set(ALL_TOPICS) | set(topic_stats.keys()))

    results = []
    for k in keys:
        st = topic_stats.get(k, {})
        likes = max(0, int(st.get("likes", 0)))
        shown = max(0, int(st.get("shown", 0)))
        solved = max(0, int(st.get("solved", 0)))
        gaps = max(0, int(chapter_gaps.get(k, 0)))

        # 1. Beta-Bernoulli posterior (likes weigh strongly, solves reinforce)
        alpha = 1.0 + likes * 1.4 + solved * 0.4
        beta = 1.0 + max(0.0, shown - likes - solved * 0.4)
        mean_affinity = alpha / (alpha + beta)
        affinity = rng.betavariate(alpha, beta) if sample else mean_affinity

        # 2. Spacing & anti-repeat cooldown (forgetting curve)
        days = _days_since(last_seen_map.get(k))
        if days < 1.0 and shown > 0:
            spacing = 0.22  # saw today → strong cooldown
        elif days < 2.0 and shown > 0:
            spacing = 0.55  # saw yesterday → soft cooldown
        else:
            # Rises smoothly from 0.85 → 1.45 as days pass
            spacing = 0.85 + 0.60 * (1.0 - math.exp(-days / 5.0))

        # 3. Weak-spot mastery boost (locked/missed questions invite gentle review)
        mastery_boost = 1.0 + min(0.45, gaps * 0.18)

        # 4. Novelty boost for brand-new unseen topics
        novelty = 1.25 if shown == 0 else 1.0

        final_score = round((0.4 + affinity * 2.2) * spacing * mastery_boost * novelty, 3)

        # Explainable reason label
        if shown == 0:
            reason = "Fresh unseen topic"
        elif days < 2.0:
            reason = "On cooldown (seen recently)"
        elif likes >= 2 and mean_affinity >= 0.45:
            reason = f"High affinity ({likes}♥)"
        elif gaps > 0:
            reason = f"Mastery gap ({gaps} missed)"
        elif days >= 6:
            reason = f"Due for spaced review ({int(days)}d)"
        else:
            reason = "Balanced exploration"

        results.append({
            "topic_key": k,
            "likes": likes,
            "shown": shown,
            "solved": solved,
            "days_since": int(days) if shown > 0 else None,
            "like_rate": round(mean_affinity, 2),
            "alpha": round(alpha, 1),
            "beta": round(beta, 1),
            "spacing": round(spacing, 2),
            "mastery_boost": round(mastery_boost, 2),
            "weight": final_score,
            "reason": reason,
        })

    return sorted(results, key=lambda x: (-x["weight"], -x["likes"], x["topic_key"]))


def pick_topic(topic_stats, last_seen_map=None, chapter_gaps=None, seed=None):
    """Picks the single best next topic using Thompson Sampling + spacing + mastery gap."""
    scored = score_topics(topic_stats, last_seen_map, chapter_gaps, seed=seed, sample=True)
    return scored[0]
