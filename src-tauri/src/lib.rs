use rusqlite::{params, Connection};
use serde_json::Value;
use std::sync::Mutex;
use tauri::State;

struct Database(Mutex<Connection>);

fn valid_roll(roll: &Value) -> Result<String, String> {
    let id = roll.get("id").and_then(Value::as_str).ok_or("档案缺少 id")?;
    if id.len() != 9 || !id.starts_with("roll_") || !id[5..].chars().all(|c| c.is_ascii_digit()) {
        return Err("胶卷编号必须符合 roll_0001 格式".into());
    }
    for field in ["film", "format", "camera", "date", "development", "note", "updated"] {
        if roll.get(field).is_none() {
            return Err(format!("档案缺少必要字段: {field}"));
        }
    }
    Ok(id.to_string())
}

#[tauri::command]
fn list_rolls(db: State<'_, Database>) -> Result<Vec<Value>, String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    let mut statement = connection.prepare("SELECT body FROM rolls ORDER BY id DESC").map_err(|e| e.to_string())?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0)).map_err(|e| e.to_string())?;
    rows.map(|row| {
        let body = row.map_err(|e| e.to_string())?;
        serde_json::from_str(&body).map_err(|e| e.to_string())
    }).collect()
}

#[tauri::command]
fn save_roll(db: State<'_, Database>, roll: Value) -> Result<(), String> {
    let id = valid_roll(&roll)?;
    let body = serde_json::to_string(&roll).map_err(|e| e.to_string())?;
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    connection.execute("INSERT INTO rolls (id, body) VALUES (?1, ?2) ON CONFLICT(id) DO UPDATE SET body=excluded.body", params![id, body]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn delete_roll(db: State<'_, Database>, id: String) -> Result<(), String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    connection.execute("DELETE FROM rolls WHERE id = ?1", [id]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_cameras(db: State<'_, Database>) -> Result<Value, String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    let body: String = connection.query_row("SELECT body FROM app_data WHERE key='cameras'", [], |row| row.get(0)).unwrap_or_else(|_| "[]".into());
    serde_json::from_str(&body).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_cameras(db: State<'_, Database>, cameras: Value) -> Result<(), String> {
    if !cameras.is_array() { return Err("相机数据必须是 JSON 数组".into()); }
    let body = serde_json::to_string(&cameras).map_err(|e| e.to_string())?;
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    connection.execute("INSERT INTO app_data (key, body) VALUES ('cameras', ?1) ON CONFLICT(key) DO UPDATE SET body=excluded.body", [body]).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn export_json(db: State<'_, Database>) -> Result<Value, String> {
    let connection = db.0.lock().map_err(|e| e.to_string())?;
    let mut statement = connection.prepare("SELECT body FROM rolls ORDER BY id DESC").map_err(|e| e.to_string())?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0)).map_err(|e| e.to_string())?;
    let rolls: Result<Vec<Value>, String> = rows.map(|row| {
        let body = row.map_err(|e| e.to_string())?;
        serde_json::from_str(&body).map_err(|e| e.to_string())
    }).collect();
    let cameras_body: String = connection.query_row("SELECT body FROM app_data WHERE key='cameras'", [], |row| row.get(0)).unwrap_or_else(|_| "[]".into());
    let cameras: Value = serde_json::from_str(&cameras_body).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({"format":"analog-dashboard-backup","version":1,"rolls":rolls?,"cameras":cameras}))
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let connection = Connection::open(dir.join("analog-dashboard.sqlite3"))?;
            connection.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS rolls (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS app_data (key TEXT PRIMARY KEY, body TEXT NOT NULL);")?;
            app.manage(Database(Mutex::new(connection)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_rolls, save_roll, delete_roll, get_cameras, save_cameras, export_json])
        .run(tauri::generate_context!())
        .expect("failed to run analog dashboard");
}
