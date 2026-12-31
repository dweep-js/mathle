use crate::algo::{self, TopicScore, TopicStat};
use crate::math_gen::{self, Question};
use chrono::{Duration, Local, NaiveDate};
use rand::seq::SliceRandom;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Activity {
    pub date: String,
    pub question_id: String,
    pub liked: bool,
    pub revealed: bool,
    pub attempted: bool,
    pub solved: bool,
    pub typed_answer: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeatmapCell {
    pub date: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Heatmap {
    pub cells: Vec<HeatmapCell>,
    pub streak: i64,
    pub solved_total: i64,
    pub interacted_total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryStats {
    pub total: i64,
    pub solved: i64,
    pub locked: i64,
    pub unsolved: i64,
    pub likes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterStat {
    pub chapter: String,
    pub total: i64,
    pub solved: i64,
    pub locked: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FeedItem {
    pub question: Question,
    pub activity: Activity,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportRow {
    pub id: i64,
    pub question_id: String,
    pub reporter: String,
    pub reason: String,
    pub note: String,
    pub status: String,
    pub created_at: String,
    pub title: Option<String>,
    pub question: Option<String>,
    pub answer_display: Option<String>,
}

pub struct AppDb {
    conn: Mutex<Connection>,
}

impl AppDb {
    pub fn open(path: PathBuf) -> rusqlite::Result<Self> {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let conn = Connection::open(path)?;
        let db = Self { conn: Mutex::new(conn) };
        db.init()?;
        Ok(db)
    }

    fn init(&self) -> rusqlite::Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS questions (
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
                revealed INTEGER DEFAULT 0,
                attempted INTEGER DEFAULT 0,
                solved INTEGER DEFAULT 0,
                typed_answer TEXT,
                status TEXT DEFAULT 'none',
                updated_at TEXT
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
                created_at TEXT
            );",
        )?;
        Ok(())
    }

    fn row_to_q(row: &rusqlite::Row<'_>) -> rusqlite::Result<Question> {
        let topics_json: Option<String> = row.get(3)?;
        let chapter: String = row.get(4)?;
        let accepted_json: String = row.get(10)?;
        let complex_json: Option<String> = row.get(13)?;
        let steps_json: String = row.get(14)?;
        let visual_json: String = row.get(15)?;
        Ok(Question {
            id: row.get(0)?,
            date: row.get(1)?,
            topic_key: row.get(2)?,
            topics: topics_json
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_else(|| vec![chapter.clone()]),
            chapter,
            difficulty: row.get(5)?,
            source: row.get(6)?,
            title: row.get(7)?,
            question: row.get(8)?,
            answer_display: row.get(9)?,
            accepted: serde_json::from_str(&accepted_json).unwrap_or_default(),
            answer_type: row.get(11)?,
            answer_numeric: row.get(12)?,
            answer_complex: complex_json.and_then(|s| serde_json::from_str(&s).ok()),
            steps: serde_json::from_str(&steps_json).unwrap_or_default(),
            visual: serde_json::from_str(&visual_json).unwrap_or(Value::Null),
            verified: row.get::<_, i64>(16)? != 0,
            likes: row.get(17)?,
            created_date: row.get(18)?,
            created_at: row.get(19)?,
        })
    }

    pub fn save_question(&self, q: &Question, assign_date: Option<&str>) -> rusqlite::Result<()> {
        let conn = self.conn.lock().unwrap();
        let now = Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        conn.execute(
            "INSERT INTO questions (
                id, date, topic_key, topics_json, chapter, difficulty, source, title, question,
                answer_display, accepted_json, answer_type, answer_numeric, answer_complex_json,
                steps_json, visual_json, verified, likes, created_date, created_at
            ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,0,?18,?19)
            ON CONFLICT(id) DO UPDATE SET date=excluded.date",
            params![
                q.id, assign_date, q.topic_key,
                serde_json::to_string(&q.topics).unwrap_or_default(),
                q.chapter, q.difficulty, q.source, q.title, q.question,
                q.answer_display,
                serde_json::to_string(&q.accepted).unwrap_or_default(),
                q.answer_type, q.answer_numeric,
                q.answer_complex.map(|c| serde_json::to_string(&c).unwrap_or_default()),
                serde_json::to_string(&q.steps).unwrap_or_default(),
                serde_json::to_string(&q.visual).unwrap_or_default(),
                if q.verified { 1 } else { 0 },
                q.created_date, now
            ],
        )?;
        conn.execute(
            "INSERT INTO topic_popularity (topic_key, likes, shown) VALUES (?1, 0, 1)
             ON CONFLICT(topic_key) DO UPDATE SET shown = shown + 1",
            params![q.topic_key],
        )?;
        Ok(())
    }

    pub fn ensure_daily(&self) -> rusqlite::Result<Question> {
        let today = Local::now().date_naive();
        let today_s = today.format("%Y-%m-%d").to_string();
        {
            let conn = self.conn.lock().unwrap();
            let existing: Option<Question> = conn
                .query_row(
                    "SELECT id,date,topic_key,topics_json,chapter,difficulty,source,title,question,
                            answer_display,accepted_json,answer_type,answer_numeric,answer_complex_json,
                            steps_json,visual_json,verified,likes,created_date,created_at
                     FROM questions WHERE date=?1 LIMIT 1",
                    params![today_s],
                    Self::row_to_q,
                )
                .optional()?;
            if let Some(q) = existing {
                return Ok(q);
            }
        }
        let scores = self.compute_scores(today, true);
        let top_topic = scores.first().map(|s| s.topic_key.as_str()).unwrap_or("limit_sinc");
        let mut rng = rand::thread_rng();
        let mut q = math_gen::generate_for_topic(top_topic, &mut rng, &today_s);
        q.date = Some(today_s.clone());
        self.save_question(&q, Some(&today_s))?;
        Ok(q)
    }

    pub fn generate_new(&self) -> rusqlite::Result<Question> {
        let today = Local::now().date_naive();
        let today_s = today.format("%Y-%m-%d").to_string();
        let scores = self.compute_scores(today, true);
        let top_topic = scores.first().map(|s| s.topic_key.as_str()).unwrap_or("limit_sinc");
        let mut rng = rand::thread_rng();
        let q = math_gen::generate_for_topic(top_topic, &mut rng, &today_s);
        self.save_question(&q, None)?;
        Ok(q)
    }

    pub fn get_question_by_id(&self, qid: &str) -> rusqlite::Result<Option<Question>> {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT id,date,topic_key,topics_json,chapter,difficulty,source,title,question,
                    answer_display,accepted_json,answer_type,answer_numeric,answer_complex_json,
                    steps_json,visual_json,verified,likes,created_date,created_at
             FROM questions WHERE id=?1 LIMIT 1",
            params![qid],
            Self::row_to_q,
        )
        .optional()
    }

    pub fn get_activity(&self, date: &str, qid: &str) -> Activity {
        let conn = self.conn.lock().unwrap();
        conn.query_row(
            "SELECT date,question_id,liked,revealed,attempted,solved,typed_answer,status FROM activity WHERE date=?1",
            params![date],
            |r| {
                Ok(Activity {
                    date: r.get(0)?,
                    question_id: r.get(1)?,
                    liked: r.get::<_, i64>(2)? != 0,
                    revealed: r.get::<_, i64>(3)? != 0,
                    attempted: r.get::<_, i64>(4)? != 0,
                    solved: r.get::<_, i64>(5)? != 0,
                    typed_answer: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
                    status: r.get(7)?,
                })
            },
        )
        .unwrap_or(Activity {
            date: date.to_string(),
            question_id: qid.to_string(),
            liked: false,
            revealed: false,
            attempted: false,
            solved: false,
            typed_answer: String::new(),
            status: "none".to_string(),
        })
    }

    pub fn update_activity(&self, act: &Activity) -> rusqlite::Result<Activity> {
        let status = if act.solved {
            "solved"
        } else if act.liked || act.revealed || act.attempted {
            "interacted"
        } else {
            "none"
        };
        let mut out = act.clone();
        out.status = status.to_string();
        let now = Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO activity (date,question_id,liked,revealed,attempted,solved,typed_answer,status,updated_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)
             ON CONFLICT(date) DO UPDATE SET
               question_id=excluded.question_id, liked=excluded.liked, revealed=excluded.revealed,
               attempted=excluded.attempted, solved=excluded.solved, typed_answer=excluded.typed_answer,
               status=excluded.status, updated_at=excluded.updated_at",
            params![
                out.date, out.question_id,
                out.liked as i64, out.revealed as i64, out.attempted as i64, out.solved as i64,
                out.typed_answer, out.status, now
            ],
        )?;
        Ok(out)
    }

    pub fn toggle_like(&self, q: &Question, date: &str) -> rusqlite::Result<(bool, i64, Activity)> {
        let mut act = self.get_activity(date, &q.id);
        act.liked = !act.liked;
        let delta: i64 = if act.liked { 1 } else { -1 };
        let new_likes = (q.likes + delta).max(0);
        {
            let conn = self.conn.lock().unwrap();
            conn.execute("UPDATE questions SET likes = MAX(0, likes + ?1) WHERE id = ?2", params![delta, q.id])?;
            let mut targets: HashSet<String> = HashSet::new();
            targets.insert(q.topic_key.clone());
            for tp in &q.topics {
                targets.insert(tp.to_lowercase().replace(' ', "_"));
            }
            for tk in targets {
                conn.execute(
                    "INSERT INTO topic_popularity (topic_key, likes, shown) VALUES (?1, ?2, 0)
                     ON CONFLICT(topic_key) DO UPDATE SET likes = MAX(0, likes + ?3)",
                    params![tk, delta.max(0), delta],
                )?;
            }
        }
        let updated = self.update_activity(&act)?;
        Ok((updated.liked, new_likes, updated))
    }

    pub fn get_feed(&self) -> rusqlite::Result<Vec<FeedItem>> {
        let _ = self.ensure_daily()?;
        let qs: Vec<Question> = {
            let conn = self.conn.lock().unwrap();
            let mut stmt = conn.prepare(
                "SELECT id,date,topic_key,topics_json,chapter,difficulty,source,title,question,
                        answer_display,accepted_json,answer_type,answer_numeric,answer_complex_json,
                        steps_json,visual_json,verified,likes,created_date,created_at
                 FROM questions WHERE date IS NOT NULL ORDER BY date DESC LIMIT 30",
            )?;
            let out = stmt.query_map([], Self::row_to_q)?.filter_map(|r| r.ok()).collect(); out
        };
        let mut items = Vec::new();
        for mut q in qs {
            let d = q.date.clone().unwrap_or_else(|| q.created_date.clone());
            let act = self.get_activity(&d, &q.id);
            if !(act.solved || act.revealed) {
                q.answer_display = String::new();
            }
            items.push(FeedItem { question: q, activity: act });
        }
        Ok(items)
    }

    pub fn get_random_unsolved(&self, exclude: Option<&str>) -> rusqlite::Result<FeedItem> {
        let qs: Vec<Question> = {
            let conn = self.conn.lock().unwrap();
            let mut stmt = conn.prepare(
                "SELECT q.id,q.date,q.topic_key,q.topics_json,q.chapter,q.difficulty,q.source,q.title,q.question,
                        q.answer_display,q.accepted_json,q.answer_type,q.answer_numeric,q.answer_complex_json,
                        q.steps_json,q.visual_json,q.verified,q.likes,q.created_date,q.created_at
                 FROM questions q
                 LEFT JOIN activity a ON a.question_id = q.id
                 WHERE COALESCE(a.solved,0)=0 AND COALESCE(a.revealed,0)=0",
            )?;
            let out = stmt.query_map([], Self::row_to_q)?.filter_map(|r| r.ok()).collect(); out
        };
        let mut filtered: Vec<Question> = qs
            .into_iter()
            .filter(|q| exclude.map(|e| q.id != e).unwrap_or(true))
            .collect();
        let mut q = if filtered.is_empty() {
            self.generate_new()?
        } else {
            let mut rng = rand::thread_rng();
            filtered.shuffle(&mut rng);
            filtered.remove(0)
        };
        let d = q.date.clone().unwrap_or_else(|| q.created_date.clone());
        let act = self.get_activity(&d, &q.id);
        if !(act.solved || act.revealed) {
            q.answer_display = String::new();
        }
        Ok(FeedItem { question: q, activity: act })
    }

    pub fn get_heatmap(&self, days: i64) -> Heatmap {
        let today = Local::now().date_naive();
        let by_date: HashMap<String, String> = {
            let conn = self.conn.lock().unwrap();
            let mut map = HashMap::new();
            if let Ok(mut stmt) = conn.prepare("SELECT date, status FROM activity") {
                if let Ok(rows) = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                    for row in rows.flatten() {
                        map.insert(row.0, row.1);
                    }
                }
            }
            map
        };
        let mut cells = Vec::new();
        let mut solved_total = 0;
        let mut interacted_total = 0;
        for i in (0..days).rev() {
            let d = today - Duration::days(i);
            let ds = d.format("%Y-%m-%d").to_string();
            let st = by_date.get(&ds).cloned().unwrap_or_else(|| "none".into());
            if st == "solved" { solved_total += 1; }
            else if st == "interacted" { interacted_total += 1; }
            cells.push(HeatmapCell { date: ds, status: st });
        }
        let mut streak = 0;
        let mut d = today;
        if by_date.get(&d.format("%Y-%m-%d").to_string()).map(|s| s.as_str()) != Some("solved") {
            d -= Duration::days(1);
        }
        while by_date.get(&d.format("%Y-%m-%d").to_string()).map(|s| s.as_str()) == Some("solved") {
            streak += 1;
            d -= Duration::days(1);
        }
        Heatmap { cells, streak, solved_total, interacted_total }
    }

    pub fn get_library_stats(&self) -> LibraryStats {
        let conn = self.conn.lock().unwrap();
        let total: i64 = conn.query_row("SELECT COUNT(*) FROM questions", [], |r| r.get(0)).unwrap_or(0);
        let solved: i64 = conn.query_row("SELECT COUNT(DISTINCT q.id) FROM questions q JOIN activity a ON a.question_id=q.id WHERE a.solved=1", [], |r| r.get(0)).unwrap_or(0);
        let locked: i64 = conn.query_row("SELECT COUNT(DISTINCT q.id) FROM questions q JOIN activity a ON a.question_id=q.id WHERE a.revealed=1 AND a.solved=0", [], |r| r.get(0)).unwrap_or(0);
        let likes: i64 = conn.query_row("SELECT COALESCE(SUM(likes),0) FROM questions", [], |r| r.get(0)).unwrap_or(0);
        LibraryStats { total, solved, locked, unsolved: (total - solved - locked).max(0), likes }
    }

    pub fn get_chapter_mastery(&self) -> Vec<ChapterStat> {
        let conn = self.conn.lock().unwrap();
        let mut out = Vec::new();
        if let Ok(mut stmt) = conn.prepare(
            "SELECT q.chapter, COUNT(DISTINCT q.id),
                    COUNT(DISTINCT CASE WHEN COALESCE(a.solved,0)=1 THEN q.id END),
                    COUNT(DISTINCT CASE WHEN COALESCE(a.revealed,0)=1 AND COALESCE(a.solved,0)=0 THEN q.id END)
             FROM questions q LEFT JOIN activity a ON a.question_id=q.id
             GROUP BY q.chapter ORDER BY 3 DESC, 2 DESC, 1 ASC",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok(ChapterStat { chapter: r.get(0)?, total: r.get(1)?, solved: r.get(2)?, locked: r.get(3)? })
            }) {
                for r in rows.flatten() { out.push(r); }
            }
        }
        out
    }

    pub fn compute_scores(&self, today: NaiveDate, sample: bool) -> Vec<TopicScore> {
        let (stats, last_seen, gaps) = {
            let conn = self.conn.lock().unwrap();
            let mut stats: HashMap<String, TopicStat> = HashMap::new();
            let mut last_seen: HashMap<String, String> = HashMap::new();
            let mut gaps: HashMap<String, i64> = HashMap::new();
            if let Ok(mut s) = conn.prepare("SELECT topic_key, likes, shown FROM topic_popularity") {
                if let Ok(rows) = s.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?))) {
                    for (k, l, sh) in rows.flatten() {
                        stats.insert(k, TopicStat { likes: l, shown: sh, solved: 0 });
                    }
                }
            }
            if let Ok(mut s) = conn.prepare(
                "SELECT q.topic_key, MAX(COALESCE(q.created_date, q.date)),
                        COUNT(DISTINCT CASE WHEN COALESCE(a.solved,0)=1 THEN q.id END),
                        COUNT(DISTINCT CASE WHEN COALESCE(a.revealed,0)=1 AND COALESCE(a.solved,0)=0 THEN q.id END)
                 FROM questions q LEFT JOIN activity a ON a.question_id=q.id GROUP BY q.topic_key",
            ) {
                if let Ok(rows) = s.query_map([], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?, r.get::<_, i64>(2)?, r.get::<_, i64>(3)?))
                }) {
                    for (k, ls, sol, g) in rows.flatten() {
                        if let Some(d) = ls { last_seen.insert(k.clone(), d); }
                        gaps.insert(k.clone(), g);
                        stats.entry(k).or_default().solved = sol;
                    }
                }
            }
            (stats, last_seen, gaps)
        };
        if sample {
            let mut rng = rand::thread_rng();
            algo::score_topics(&stats, &last_seen, &gaps, today, Some(&mut rng))
        } else {
            algo::score_topics::<rand::rngs::ThreadRng>(&stats, &last_seen, &gaps, today, None)
        }
    }

    pub fn create_report(&self, qid: &str, reporter: &str, reason: &str, note: &str) -> rusqlite::Result<()> {
        let now = Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO reports (question_id, reporter, reason, note, status, created_at) VALUES (?1,?2,?3,?4,'open',?5)",
            params![qid, reporter, reason, note, now],
        )?;
        Ok(())
    }

    pub fn list_reports(&self) -> Vec<ReportRow> {
        let conn = self.conn.lock().unwrap();
        let mut out = Vec::new();
        if let Ok(mut s) = conn.prepare(
            "SELECT r.id,r.question_id,r.reporter,r.reason,r.note,r.status,r.created_at,q.title,q.question,q.answer_display
             FROM reports r LEFT JOIN questions q ON q.id=r.question_id ORDER BY CASE WHEN r.status='open' THEN 0 ELSE 1 END, r.id DESC",
        ) {
            if let Ok(rows) = s.query_map([], |r| {
                Ok(ReportRow {
                    id: r.get(0)?, question_id: r.get(1)?, reporter: r.get(2)?,
                    reason: r.get(3)?, note: r.get(4)?, status: r.get(5)?, created_at: r.get(6)?,
                    title: r.get(7)?, question: r.get(8)?, answer_display: r.get(9)?,
                })
            }) {
                for r in rows.flatten() { out.push(r); }
            }
        }
        out
    }
}
