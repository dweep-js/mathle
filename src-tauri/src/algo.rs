use chrono::NaiveDate;
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

pub const ALL_TOPICS: &[&str] = &[
    "limit_sinc",
    "derivative",
    "quadratic",
    "complex",
    "parabola",
    "line_dist",
    "infinite_gp",
    "odd_squares",
    "circle",
    "lattice",
    "trig_double",
    "binomial",
    "cond_prob",
    "venn_overlap",
    "vieta_roots",
];

#[derive(Debug, Clone, Default)]
pub struct TopicStat {
    pub likes: i64,
    pub shown: i64,
    pub solved: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopicScore {
    pub topic_key: String,
    pub likes: i64,
    pub shown: i64,
    pub solved: i64,
    pub days_since: Option<i64>,
    pub like_rate: f64,
    pub alpha: f64,
    pub beta: f64,
    pub spacing: f64,
    pub mastery_boost: f64,
    pub weight: f64,
    pub reason: String,
}

fn round_dp(v: f64, digits: i32) -> f64 {
    let p = 10f64.powi(digits);
    (v * p).round() / p
}

/// Standard normal sampler via Box-Muller (zero extra crate needed).
fn sample_normal<R: Rng>(rng: &mut R) -> f64 {
    let u1: f64 = rng.gen_range(1e-12..1.0);
    let u2: f64 = rng.gen_range(0.0..1.0);
    (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()
}

/// Marsaglia-Tsang Gamma(shape, 1) sampler for Beta-Bernoulli Thompson Sampling.
fn sample_gamma<R: Rng>(rng: &mut R, shape: f64) -> f64 {
    if shape < 1.0 {
        let u: f64 = rng.gen_range(1e-12..1.0);
        return sample_gamma(rng, shape + 1.0) * u.powf(1.0 / shape);
    }
    let d = shape - 1.0 / 3.0;
    let c = 1.0 / (9.0 * d).sqrt();
    loop {
        let x = sample_normal(rng);
        let mut v = 1.0 + c * x;
        if v <= 0.0 {
            continue;
        }
        v = v * v * v;
        let u: f64 = rng.gen_range(1e-12..1.0);
        if u < 1.0 - 0.0331 * x.powi(4) {
            return d * v;
        }
        if u.ln() < 0.5 * x * x + d * (1.0 - v + v.ln()) {
            return d * v;
        }
    }
}

fn sample_beta<R: Rng>(rng: &mut R, alpha: f64, beta: f64) -> f64 {
    let x = sample_gamma(rng, alpha.max(0.1));
    let y = sample_gamma(rng, beta.max(0.1));
    if x + y <= 0.0 {
        0.5
    } else {
        x / (x + y)
    }
}

fn days_since(iso: Option<&str>, today: NaiveDate) -> f64 {
    let Some(s) = iso else { return 14.0 };
    let slice = s.get(0..10).unwrap_or(s);
    match NaiveDate::parse_from_str(slice, "%Y-%m-%d") {
        Ok(d) => (today - d).num_days().max(0) as f64,
        Err(_) => 7.0,
    }
}

pub fn compute_target_difficulty(solved: i64, attempted: i64) -> (&'static str, f64) {
    let acc = (solved as f64 + 1.5) / (attempted as f64 + 3.0);
    if attempted < 3 {
        ("Core", round_dp(acc, 2))
    } else if acc >= 0.75 {
        ("Tricky", round_dp(acc, 2))
    } else if acc <= 0.42 {
        ("Core", round_dp(acc, 2))
    } else {
        ("Tricky", round_dp(acc, 2))
    }
}

pub fn score_topics<R: Rng>(
    topic_stats: &HashMap<String, TopicStat>,
    last_seen: &HashMap<String, String>,
    chapter_gaps: &HashMap<String, i64>,
    today: NaiveDate,
    rng: Option<&mut R>,
) -> Vec<TopicScore> {
    let mut keys: BTreeSet<String> = ALL_TOPICS.iter().map(|s| s.to_string()).collect();
    for k in topic_stats.keys() {
        keys.insert(k.clone());
    }

    let mut r_opt = rng;
    let mut out = Vec::with_capacity(keys.len());

    for k in keys {
        let st = topic_stats.get(&k).cloned().unwrap_or_default();
        let likes = st.likes.max(0);
        let shown = st.shown.max(0);
        let solved = st.solved.max(0);
        let gaps = chapter_gaps.get(&k).copied().unwrap_or(0).max(0);

        // 1. Beta-Bernoulli posterior (likes weigh strongly, solves reinforce)
        let alpha = 1.0 + likes as f64 * 1.4 + solved as f64 * 0.4;
        let beta = 1.0 + (shown as f64 - likes as f64 - solved as f64 * 0.4).max(0.0);
        let mean_aff = alpha / (alpha + beta);
        let aff = match r_opt.as_mut() {
            Some(r) => sample_beta(*r, alpha, beta),
            None => mean_aff,
        };

        // 2. Spaced repetition & anti-repeat cooldown
        let days = days_since(last_seen.get(&k).map(|s| s.as_str()), today);
        let spacing = if days < 1.0 && shown > 0 {
            0.22
        } else if days < 2.0 && shown > 0 {
            0.55
        } else {
            0.85 + 0.60 * (1.0 - (-days / 5.0).exp())
        };

        // 3. Mastery gap boost
        let mastery_boost = 1.0 + (gaps as f64 * 0.18).min(0.45);

        // 4. Novelty boost for unseen topics
        let novelty = if shown == 0 { 1.25 } else { 1.0 };

        let weight = round_dp((0.4 + aff * 2.2) * spacing * mastery_boost * novelty, 3);
        let reason = if shown == 0 {
            "Fresh unseen topic".to_string()
        } else if days < 2.0 {
            "On cooldown (seen recently)".to_string()
        } else if likes >= 2 && mean_aff >= 0.45 {
            format!("High affinity ({}♥)", likes)
        } else if gaps > 0 {
            format!("Mastery gap ({} missed)", gaps)
        } else if days >= 6.0 {
            format!("Due for spaced review ({}d)", days as i64)
        } else {
            "Balanced exploration".to_string()
        };

        out.push(TopicScore {
            topic_key: k,
            likes,
            shown,
            solved,
            days_since: if shown > 0 { Some(days as i64) } else { None },
            like_rate: round_dp(mean_aff, 2),
            alpha: round_dp(alpha, 1),
            beta: round_dp(beta, 1),
            spacing: round_dp(spacing, 2),
            mastery_boost: round_dp(mastery_boost, 2),
            weight,
            reason,
        });
    }

    out.sort_by(|a, b| {
        b.weight
            .partial_cmp(&a.weight)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.likes.cmp(&a.likes))
            .then_with(|| a.topic_key.cmp(&b.topic_key))
    });
    out
}
