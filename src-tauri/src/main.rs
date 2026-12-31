#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod algo;
mod db;
mod math_gen;

use chrono::Local;
use db::AppDb;
use serde_json::{json, Value};
use std::path::PathBuf;
use std::process::Command;
use tauri::State;

fn project_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf()
}

fn progress_json(db: &AppDb) -> Value {
    let today = Local::now().date_naive();
    json!({
        "heatmap": db.get_heatmap(112),
        "library": db.get_library_stats(),
        "chapters": db.get_chapter_mastery(),
        "popularity": db.compute_scores(today, false),
    })
}

#[tauri::command]
fn get_feed(db: State<'_, AppDb>) -> Result<Value, String> {
    let items = db.get_feed().map_err(|e| e.to_string())?;
    let mut out = progress_json(&db);
    out["items"] = serde_json::to_value(items).map_err(|e| e.to_string())?;
    out["today"] = json!(Local::now().format("%Y-%m-%d").to_string());
    Ok(out)
}

#[tauri::command]
fn get_random_unsolved(db: State<'_, AppDb>, exclude: Option<String>) -> Result<Value, String> {
    let item = db.get_random_unsolved(exclude.as_deref()).map_err(|e| e.to_string())?;
    let mut out = progress_json(&db);
    out["question"] = serde_json::to_value(&item.question).map_err(|e| e.to_string())?;
    out["activity"] = serde_json::to_value(&item.activity).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn generate_question(db: State<'_, AppDb>) -> Result<Value, String> {
    let mut q = db.generate_new().map_err(|e| e.to_string())?;
    let act = db.get_activity(&q.created_date, &q.id);
    q.answer_display.clear();
    let mut out = progress_json(&db);
    out["question"] = serde_json::to_value(&q).map_err(|e| e.to_string())?;
    out["activity"] = serde_json::to_value(&act).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn check_answer(db: State<'_, AppDb>, question_id: String, answer: String) -> Result<Value, String> {
    let q = db.get_question_by_id(&question_id).map_err(|e| e.to_string())?
        .ok_or_else(|| "Question not found".to_string())?;
    let d = q.date.clone().unwrap_or_else(|| q.created_date.clone());
    let mut act = db.get_activity(&d, &q.id);
    if act.revealed && !act.solved {
        let mut out = progress_json(&db);
        out["locked"] = json!(true);
        out["correct"] = json!(false);
        out["expected"] = json!(q.answer_display);
        out["activity"] = serde_json::to_value(&act).map_err(|e| e.to_string())?;
        return Ok(out);
    }
    let ok = math_gen::check_answer(&q, &answer);
    act.attempted = true;
    act.typed_answer = answer;
    if ok { act.solved = true; }
    let updated = db.update_activity(&act).map_err(|e| e.to_string())?;
    let mut out = progress_json(&db);
    out["correct"] = json!(ok);
    out["expected"] = json!(q.answer_display);
    out["activity"] = serde_json::to_value(&updated).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn reveal_answer(db: State<'_, AppDb>, question_id: String) -> Result<Value, String> {
    let q = db.get_question_by_id(&question_id).map_err(|e| e.to_string())?
        .ok_or_else(|| "Question not found".to_string())?;
    let d = q.date.clone().unwrap_or_else(|| q.created_date.clone());
    let mut act = db.get_activity(&d, &q.id);
    act.revealed = true;
    let updated = db.update_activity(&act).map_err(|e| e.to_string())?;
    let mut out = progress_json(&db);
    out["answer_display"] = json!(q.answer_display);
    out["locked"] = json!(true);
    out["activity"] = serde_json::to_value(&updated).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn toggle_like(db: State<'_, AppDb>, question_id: String) -> Result<Value, String> {
    let q = db.get_question_by_id(&question_id).map_err(|e| e.to_string())?
        .ok_or_else(|| "Question not found".to_string())?;
    let d = q.date.clone().unwrap_or_else(|| q.created_date.clone());
    let (liked, likes, act) = db.toggle_like(&q, &d).map_err(|e| e.to_string())?;
    let mut out = progress_json(&db);
    out["liked"] = json!(liked);
    out["likes"] = json!(likes);
    out["activity"] = serde_json::to_value(&act).map_err(|e| e.to_string())?;
    Ok(out)
}

#[tauri::command]
fn submit_report(db: State<'_, AppDb>, question_id: String, reason: String, note: String) -> Result<Value, String> {
    db.create_report(&question_id, "desktop-user", &reason, &note).map_err(|e| e.to_string())?;
    Ok(json!({"ok": true}))
}

#[tauri::command]
fn render_video(db: State<'_, AppDb>, question_id: String) -> Result<Value, String> {
    let q = db.get_question_by_id(&question_id).map_err(|e| e.to_string())?
        .ok_or_else(|| "Question not found".to_string())?;
    let root = project_root();
    let py = root.join(".venv/bin/python");
    let q_json = serde_json::to_string(&q).map_err(|e| e.to_string())?;
    let script = r#"
import json, sys
sys.path.insert(0, sys.argv[1])
import video_gen
q = json.loads(sys.argv[2])
mp4, cached = video_gen.render_question_video(q)
print(json.dumps({"path": str(mp4), "cached": cached}))
"#;
    let output = Command::new(py)
        .args(["-c", script, root.to_str().unwrap(), &q_json])
        .output()
        .map_err(|e| format!("Failed to invoke Manim renderer: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let last_line = stdout.lines().last().unwrap_or("{}");
    serde_json::from_str(last_line).map_err(|e| format!("Invalid renderer JSON: {e} ({stdout})"))
}

fn main() {
    let db_path = project_root().join("cache/daily_proof_tauri.db");
    let app_db = AppDb::open(db_path).expect("Failed to initialize SQLite database");
    tauri::Builder::default()
        .manage(app_db)
        .invoke_handler(tauri::generate_handler![
            get_feed,
            get_random_unsolved,
            generate_question,
            check_answer,
            reveal_answer,
            toggle_like,
            submit_report,
            render_video
        ])
        .run(tauri::generate_context!())
        .expect("error while running Daily Proof Tauri app");
}
