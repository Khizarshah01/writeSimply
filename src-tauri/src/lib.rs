mod audio;
mod storage;

use audio::Player;
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, MutexGuard};
use storage::{now_ms, Entry, Saved, SearchHit, Store, Trashed, Version, WritingFile};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, RunEvent, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// One lock for all storage, so a save and a rename can never interleave.
type Notes<'a> = State<'a, Mutex<Store>>;

fn lock<'a>(notes: &'a Notes) -> Result<MutexGuard<'a, Store>, String> {
    notes.lock().map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn list_notes(notes: Notes) -> Result<Vec<Entry>, String> {
    lock(&notes)?.list()
}

#[tauri::command(async)]
fn load_note(notes: Notes, name: String) -> Result<WritingFile, String> {
    lock(&notes)?.load(&name)
}

#[tauri::command(async)]
fn save_note(
    notes: Notes,
    file: WritingFile,
    checkpoint: bool,
    overwrite: bool,
) -> Result<Saved, String> {
    lock(&notes)?.save(file, checkpoint, overwrite, now_ms())
}

#[tauri::command(async)]
fn create_folder(notes: Notes, name: String) -> Result<(), String> {
    lock(&notes)?.create_folder(&name)
}

#[tauri::command(async)]
fn rename_item(notes: Notes, from: String, to: String, is_folder: bool) -> Result<(), String> {
    lock(&notes)?.rename(&from, &to, is_folder)
}

#[tauri::command(async)]
fn delete_item(notes: Notes, name: String, is_folder: bool) -> Result<Trashed, String> {
    lock(&notes)?.delete(&name, is_folder, now_ms())
}

#[tauri::command(async)]
fn list_trash(notes: Notes) -> Result<Vec<Trashed>, String> {
    lock(&notes)?.list_trash()
}

#[tauri::command(async)]
fn restore_item(notes: Notes, id: String) -> Result<Trashed, String> {
    lock(&notes)?.restore(&id)
}

#[tauri::command(async)]
fn list_versions(notes: Notes, name: String) -> Result<Vec<Version>, String> {
    lock(&notes)?.list_versions(&name)
}

#[tauri::command(async)]
fn load_version(notes: Notes, name: String, id: String) -> Result<WritingFile, String> {
    lock(&notes)?.load_version(&name, &id)
}

#[tauri::command(async)]
fn search_notes(notes: Notes, query: String) -> Result<Vec<SearchHit>, String> {
    lock(&notes)?.search(&query)
}

#[tauri::command(async)]
fn append_replay(notes: Notes, name: String, lines: String) -> Result<(), String> {
    lock(&notes)?.append_replay(&name, &lines)
}

#[tauri::command(async)]
fn load_replay(notes: Notes, name: String) -> Result<Option<String>, String> {
    lock(&notes)?.load_replay(&name)
}

#[tauri::command(async)]
fn forget_replay(notes: Notes, name: String) -> Result<(), String> {
    lock(&notes)?.forget_replay(&name)
}

#[tauri::command(async)]
fn load_stats(notes: Notes) -> Result<Option<String>, String> {
    lock(&notes)?.load_stats()
}

#[tauri::command(async)]
fn save_stats(notes: Notes, json: String) -> Result<(), String> {
    lock(&notes)?.save_stats(&json)
}

#[tauri::command(async)]
fn load_draft(notes: Notes) -> Result<Option<String>, String> {
    lock(&notes)?.load_draft()
}

#[tauri::command(async)]
fn save_draft(notes: Notes, json: Option<String>) -> Result<(), String> {
    lock(&notes)?.save_draft(json.as_deref())
}

#[tauri::command(async)]
fn reveal_notes(app: AppHandle, notes: Notes) -> Result<(), String> {
    let folder = lock(&notes)?.notes();
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct Imported {
    name: String,
    contents: String,
}

#[derive(Deserialize)]
struct Export {
    name: String,
    extension: String,
}

/// The file dialogs run here rather than in the window, so the page can only
/// ever read or write a file the user has just picked. The body is the contents
/// as they are; what to call it comes in a header.
#[tauri::command]
async fn export_file(app: AppHandle, request: Request<'_>) -> Result<Option<String>, String> {
    let file = request.headers().get("file").ok_or("The file has no name")?;
    let Export { name, extension } =
        serde_json::from_slice(file.as_bytes()).map_err(|e| e.to_string())?;
    let contents = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        // Where the webview can't send bytes, they arrive as a list of numbers.
        InvokeBody::Json(list) => {
            serde_json::from_value(list.clone()).map_err(|e| e.to_string())?
        }
    };
    let picked = app
        .dialog()
        .file()
        .set_file_name(format!("{name}.{extension}"))
        .add_filter(extension.to_uppercase(), &[&extension])
        .blocking_save_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
async fn import_file(app: AppHandle) -> Result<Option<Imported>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Text and Markdown", &["md", "markdown", "txt"])
        .blocking_pick_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let contents = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Some(Imported { name, contents }))
}

/// The standard menu, except that Quit closes the window. The built-in item ends
/// the app at once, without giving the window a chance to save.
#[cfg(target_os = "macos")]
fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.first() {
        app_menu.remove_at(app_menu.items()?.len() - 1)?;
        app_menu.append(&MenuItem::with_id(app, "quit", "Quit writeSimply", true, Some("Cmd+Q"))?)?;
    }
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu).on_menu_event(|app, event| {
        if event.id() == "quit" {
            for window in app.webview_windows().values() {
                let _ = window.close();
            }
        }
    });
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Player::default())
        .setup(|app| {
            let store = Store::open(app.path().app_data_dir()?)?;
            if let Err(error) = store.purge_trash(now_ms()) {
                eprintln!("Couldn't empty old trash: {error}");
            }
            app.manage(Mutex::new(store));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_notes,
            load_note,
            save_note,
            create_folder,
            rename_item,
            delete_item,
            list_trash,
            restore_item,
            list_versions,
            load_version,
            search_notes,
            append_replay,
            load_replay,
            forget_replay,
            load_stats,
            save_stats,
            load_draft,
            save_draft,
            reveal_notes,
            export_file,
            import_file,
            audio::list_songs,
            audio::play_audio,
            audio::is_audio_playing,
            audio::stop_audio
        ])
        .build(tauri::generate_context!())
        .expect("error while building writeSimply")
        .run(|app, event| {
            // The player is a separate process and would outlive the window.
            if let RunEvent::Exit = event {
                app.state::<Player>().stop();
            }
        });
}
