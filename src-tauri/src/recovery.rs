// SPDX-License-Identifier: MIT OR Apache-2.0
//! Only opaque, app-generated IDs are accepted. A draft can never target a
//! user-supplied PDF, project, or directory. The native project writer already
//! validates resources and uses a same-directory temporary file + atomic persist.
use crate::Backend;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{Manager, State};

fn paths(root: &Path, key: &str) -> Result<[PathBuf; 2], String> {
    if key.len() != 32 || !key.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Invalid draft identifier".into());
    }
    let dir = root.join("recovery-v1");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let canonical = dir.canonicalize().map_err(|e| e.to_string())?;
    if canonical.parent() != Some(root.canonicalize().map_err(|e| e.to_string())?.as_path()) {
        return Err("Unexpected recovery location".into());
    }
    let pair = [
        canonical.join(format!("{key}.jvp")),
        canonical.join(format!("{key}.previous.jvp")),
    ];
    for file in &pair {
        if let Ok(meta) = fs::symlink_metadata(file) {
            if !meta.is_file() || meta.file_type().is_symlink() {
                return Err("Invalid draft file".into());
            }
        }
    }
    Ok(pair)
}

fn remove(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn checkpoint(current: &Path, previous: &Path) -> Result<(), String> {
    if !current.exists() {
        return Ok(());
    }
    // Keep the old project available until after an atomic save. Both links
    // point to the same complete snapshot while the new file is being written.
    remove(previous)?;
    fs::hard_link(current, previous)
        .or_else(|_| fs::copy(current, previous).map(|_| ()))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) async fn recovery_project(
    app: tauri::AppHandle,
    state: State<'_, Backend>,
    action: String,
    key: String,
    pages: Option<Vec<Value>>,
    title: Option<String>,
) -> Result<Value, String> {
    let root = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let client = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut worker = client.lock().map_err(|_| "PDF worker unavailable".to_owned())?;
        let [current, previous] = paths(&root, &key)?;
        match action.as_str() {
            "save" => {
                checkpoint(&current, &previous)?;
                worker.request::<Value>("save_editable_project", json!({
                    "path":current, "pages":pages.ok_or("Missing pages")?, "title":title.ok_or("Missing title")?
                }))?;
                Ok(json!(true))
            }
            "open" => {
                let first: Result<Value, String> = worker.request("load_editable_project", json!({"path":current}));
                match first {
                    Ok(value) => Ok(value),
                    Err(error) if previous.is_file() && !error.contains("SESSION_INVALIDATED:") => {
                        let mut value: Value = worker.request("load_editable_project", json!({"path":previous}))?;
                        value["previousDraft"] = json!(true);
                        Ok(value)
                    }
                    Err(error) => Err(error),
                }
            }
            "forget" => {
                remove(&previous)?;
                remove(&current)?;
                Ok(json!(true))
            }
            _ => Err("Unknown draft action".into()),
        }
    }).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn drafts_are_confined_and_preserve_the_last_complete_project() {
        let root = tempfile::tempdir().unwrap();
        for bad in [
            "..",
            "C:/source.jvp",
            "1234567890123456789012345678901/",
            "",
        ] {
            assert!(paths(root.path(), bad).is_err());
        }
        let [a, b] = paths(root.path(), "abcdef0123456789abcdef0123456789").unwrap();
        fs::write(&a, b"original").unwrap();
        checkpoint(&a, &b).unwrap();
        let pending = tempfile::NamedTempFile::new_in(a.parent().unwrap()).unwrap();
        fs::write(pending.path(), b"replacement").unwrap();
        assert_eq!(fs::read(&a).unwrap(), b"original");
        pending.persist(&a).unwrap();
        assert_eq!(fs::read(&a).unwrap(), b"replacement");
        assert_eq!(fs::read(&b).unwrap(), b"original");
        remove(&a).unwrap();
        remove(&a).unwrap();
        remove(&b).unwrap();
        assert!(!a.exists() && !b.exists());
    }
}
