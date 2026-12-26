//! Plays local music through the audio player each system already has.

use serde::Serialize;
use std::fs;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::State;

const AUDIO_EXTENSIONS: [&str; 6] = ["mp3", "wav", "ogg", "m4a", "flac", "aac"];

#[derive(Default)]
pub struct Player(Mutex<Option<Child>>);

impl Player {
    pub fn stop(&self) {
        if let Some(mut process) = self.0.lock().ok().and_then(|mut current| current.take()) {
            let _ = process.kill();
            let _ = process.wait();
        }
    }
}

#[derive(Serialize)]
pub struct Song {
    name: String,
    path: String,
}

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| AUDIO_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
}

#[tauri::command(async)]
pub fn list_songs(folder: String) -> Result<Vec<Song>, String> {
    let mut songs: Vec<Song> = fs::read_dir(folder)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_audio(path))
        .filter_map(|path| {
            Some(Song {
                name: path.file_stem()?.to_string_lossy().into_owned(),
                path: path.to_str()?.to_owned(),
            })
        })
        .collect();
    songs.sort_by_key(|song| song.name.to_lowercase());
    Ok(songs)
}

#[tauri::command(async)]
pub fn play_audio(path: String, player: State<Player>) -> Result<(), String> {
    let file = Path::new(&path);
    if !(file.is_absolute() && file.is_file() && is_audio(file)) {
        return Err("That is not an audio file".into());
    }
    player.stop();

    #[cfg(target_os = "macos")]
    let mut command = Command::new("afplay");
    #[cfg(target_os = "macos")]
    command.arg(&path);

    #[cfg(target_os = "windows")]
    let mut command = Command::new("powershell");
    // The path goes in as a variable, never as part of the script: a file name
    // containing a quote would otherwise be run as PowerShell.
    #[cfg(target_os = "windows")]
    command
        .args(["-NoProfile", "-Command"])
        .arg("(New-Object Media.SoundPlayer $env:WRITESIMPLY_SONG).PlaySync()")
        .env("WRITESIMPLY_SONG", &path);

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut command = Command::new("ffplay");
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    command.args(["-nodisp", "-autoexit", "-loglevel", "quiet", &path]);

    let process = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Couldn't start the audio player: {e}"))?;
    *player.0.lock().map_err(|e| e.to_string())? = Some(process);
    Ok(())
}

#[tauri::command(async)]
pub fn is_audio_playing(player: State<Player>) -> Result<bool, String> {
    let mut current = player.0.lock().map_err(|e| e.to_string())?;
    let playing = matches!(current.as_mut().map(Child::try_wait), Some(Ok(None)));
    if !playing {
        *current = None;
    }
    Ok(playing)
}

#[tauri::command(async)]
pub fn stop_audio(player: State<Player>) {
    player.stop();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_audio_files() {
        assert!(is_audio(Path::new("/music/Song.MP3")));
        assert!(is_audio(Path::new("/music/it's 'quoted'.flac")));
        assert!(!is_audio(Path::new("/music/cover.jpg")));
        assert!(!is_audio(Path::new("/bin/sh")));
    }
}
