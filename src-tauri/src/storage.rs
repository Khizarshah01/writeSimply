//! Everything writeSimply keeps on disk.
//!
//! ```text
//! <app data>/user_data/   notes, one JSON file each; folders are real folders
//! <app data>/versions/    earlier versions, in a `<note>.history` folder per note,
//!                         and next to them how the note was written, if asked for
//! <app data>/trash/       deleted notes, one folder per deletion
//! <app data>/draft.json   unsaved writing, there only while there is some
//! <app data>/stats.json   words written per day
//! ```
//!
//! Two rules hold throughout: a name coming from the window can never reach a
//! path outside these folders, and a write either fully happens or leaves the
//! old file untouched.

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MINUTE: u64 = 60 * 1000;
const DAY: u64 = 24 * 60 * MINUTE;

/// While a note is being written, keep a version at most this often.
const VERSION_INTERVAL: u64 = 10 * MINUTE;
const MAX_VERSIONS: usize = 100;
const TRASH_LIFETIME: u64 = 30 * DAY;
const MAX_SEARCH_RESULTS: usize = 50;
/// Lives among the versions of a note, and so goes wherever they go.
const REPLAY: &str = "replay.jsonl";
/// Months of writing. Beyond this nothing more is added.
const MAX_REPLAY: u64 = 12 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WritingFile {
    pub name: String,
    /// Plain text. Always present, so notes stay readable without the editor.
    pub text: String,
    /// Formatted document (Lexical editor state). Missing in notes saved by 0.1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    pub font: String,
    pub font_size: u32,
    pub theme: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub saved_at: Option<u64>,
}

impl WritingFile {
    fn same_writing(&self, other: &WritingFile) -> bool {
        self.text == other.text && self.content == other.content
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Saved {
    pub saved_at: u64,
    /// Something else had changed the note. What it wrote is kept as a version.
    pub conflict: bool,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Entry {
    pub path: String,
    pub is_folder: bool,
    pub modified: u64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Version {
    pub id: String,
    pub saved_at: u64,
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Trashed {
    pub id: String,
    pub name: String,
    pub is_folder: bool,
    pub deleted_at: u64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct SearchHit {
    pub name: String,
    pub count: usize,
    pub before: String,
    pub hit: String,
    pub after: String,
}

pub struct Store {
    root: PathBuf,
}

type Result<T> = std::result::Result<T, String>;

fn text_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn modified_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Turns a note or folder name into a relative path, refusing anything that
/// could point outside the folder it will be joined to.
fn relative(name: &str) -> Result<PathBuf> {
    let invalid = || format!("\"{name}\" can't be used as a name");
    if name.trim().is_empty() || name.chars().any(char::is_control) {
        return Err(invalid());
    }
    if cfg!(windows) && name.contains(['<', '>', ':', '"', '|', '?', '*', '\\']) {
        return Err(invalid());
    }
    let path = PathBuf::from(name);
    if path.components().all(|c| matches!(c, Component::Normal(_))) {
        Ok(path)
    } else {
        Err(invalid())
    }
}

/// Appends to the last path component. `Path::with_extension` would eat the
/// end of a title such as "Chapter 1.5".
fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn slashed(path: &Path) -> String {
    path.components()
        .map(|c| c.as_os_str().to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

/// Writes next to the target and renames over it, so a crash or a full disk
/// part-way through can't leave a half-written note.
fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temporary = with_suffix(path, ".tmp");
    let written = File::create(&temporary)
        .and_then(|mut file| file.write_all(bytes).and_then(|_| file.sync_all()))
        .and_then(|_| fs::rename(&temporary, path));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written
}

fn move_path(from: &Path, to: &Path) -> io::Result<()> {
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(from, to)
}

/// True when both paths are the same item, as with a change of letter case on
/// a case-insensitive disk.
fn is_same_item(a: &Path, b: &Path) -> bool {
    matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// A save that removes a large part of a note is worth a version of its own,
/// however recent the last one is.
fn is_big_cut(before: &str, after: &str) -> bool {
    before.len() > after.len() + 200 && after.len() * 10 < before.len() * 7
}

impl Store {
    pub fn open(root: PathBuf) -> Result<Self> {
        let store = Store { root };
        fs::create_dir_all(store.notes()).map_err(text_error)?;
        Ok(store)
    }

    pub fn notes(&self) -> PathBuf {
        self.root.join("user_data")
    }

    fn versions(&self) -> PathBuf {
        self.root.join("versions")
    }

    fn trash(&self) -> PathBuf {
        self.root.join("trash")
    }

    fn note_path(&self, name: &str) -> Result<PathBuf> {
        Ok(self.notes().join(with_suffix(&relative(name)?, ".json")))
    }

    fn history_path(&self, name: &str) -> Result<PathBuf> {
        Ok(self.versions().join(with_suffix(&relative(name)?, ".history")))
    }

    // ---- notes -----------------------------------------------------------

    pub fn list(&self) -> Result<Vec<Entry>> {
        fn walk(dir: &Path, base: &Path, entries: &mut Vec<Entry>) -> io::Result<()> {
            for item in fs::read_dir(dir)? {
                let path = item?.path();
                let Ok(inside) = path.strip_prefix(base) else { continue };
                if path.is_dir() {
                    entries.push(Entry {
                        path: slashed(inside),
                        is_folder: true,
                        modified: modified_ms(&path),
                    });
                    // One folder that can't be read shouldn't hide all the others.
                    let _ = walk(&path, base, entries);
                } else if let Some(name) = slashed(inside).strip_suffix(".json") {
                    entries.push(Entry {
                        path: name.to_string(),
                        is_folder: false,
                        modified: modified_ms(&path),
                    });
                }
            }
            Ok(())
        }
        let base = self.notes();
        let mut entries = Vec::new();
        walk(&base, &base, &mut entries).map_err(text_error)?;
        Ok(entries)
    }

    pub fn load(&self, name: &str) -> Result<WritingFile> {
        let path = self.note_path(name)?;
        if !path.exists() {
            return Err(format!("\"{name}\" was not found"));
        }
        let mut file = read_json::<WritingFile>(&path)?;
        file.name = name.to_string();
        file.saved_at.get_or_insert_with(|| modified_ms(&path));
        Ok(file)
    }

    /// Saves a note. `checkpoint` asks for a version to be kept (an explicit
    /// save). Without `overwrite`, an existing note of that name is left alone.
    /// `file.saved_at` says which save it builds on: if the note on disk is a
    /// different one, another window or computer wrote it, and it is kept.
    pub fn save(
        &self,
        mut file: WritingFile,
        checkpoint: bool,
        overwrite: bool,
        now: u64,
    ) -> Result<Saved> {
        let path = self.note_path(&file.name)?;
        let mut conflict = false;
        if path.exists() {
            if !overwrite {
                return Err(format!("A note called \"{}\" already exists", file.name));
            }
            if let Ok(previous) = self.load(&file.name) {
                let due = match self.version_stamps(&file.name)?.last() {
                    Some(newest) => now.saturating_sub(newest.taken_at) >= VERSION_INTERVAL,
                    None => true,
                };
                if !previous.same_writing(&file) {
                    conflict = file.saved_at.is_some() && file.saved_at != previous.saved_at;
                    if conflict || checkpoint || due || is_big_cut(&previous.text, &file.text) {
                        self.keep_version(&previous, now)?;
                    }
                }
            }
        }
        file.saved_at = Some(now);
        let json = serde_json::to_vec(&file).map_err(text_error)?;
        write_atomic(&path, &json).map_err(text_error)?;
        if checkpoint {
            self.keep_version(&file, now)?;
        }
        Ok(Saved { saved_at: now, conflict })
    }

    pub fn create_folder(&self, name: &str) -> Result<()> {
        let path = self.notes().join(relative(name)?);
        if path.exists() {
            return Err(format!("A folder called \"{name}\" already exists"));
        }
        fs::create_dir_all(path).map_err(text_error)
    }

    /// Renames or moves a note or folder, taking its versions along.
    pub fn rename(&self, from: &str, to: &str, is_folder: bool) -> Result<()> {
        let (source, target, old_history, new_history) = if is_folder {
            (
                self.notes().join(relative(from)?),
                self.notes().join(relative(to)?),
                self.versions().join(relative(from)?),
                self.versions().join(relative(to)?),
            )
        } else {
            (
                self.note_path(from)?,
                self.note_path(to)?,
                self.history_path(from)?,
                self.history_path(to)?,
            )
        };
        if !source.exists() {
            return Err(format!("\"{from}\" was not found"));
        }
        if target.exists() && !is_same_item(&source, &target) {
            return Err(format!("\"{to}\" already exists"));
        }
        move_path(&source, &target).map_err(text_error)?;
        if old_history.exists() {
            // Versions left by an earlier note of this name would otherwise be
            // in the way. The note itself has moved, so this must not fail.
            if new_history.exists() && !is_same_item(&old_history, &new_history) {
                let aside = with_suffix(&new_history, &format!(".{}", now_ms()));
                let _ = move_path(&new_history, &aside);
            }
            let _ = move_path(&old_history, &new_history);
        }
        Ok(())
    }

    // ---- trash -----------------------------------------------------------

    /// Moves a note or folder to the trash and returns what is needed to undo it.
    pub fn delete(&self, name: &str, is_folder: bool, now: u64) -> Result<Trashed> {
        let inside = relative(name)?;
        let (source, history, kept_note, kept_history) = if is_folder {
            (self.notes().join(&inside), self.versions().join(&inside), inside.clone(), inside)
        } else {
            (
                self.note_path(name)?,
                self.history_path(name)?,
                with_suffix(&inside, ".json"),
                with_suffix(&inside, ".history"),
            )
        };
        if !source.exists() {
            return Err(format!("\"{name}\" was not found"));
        }
        let mut stamp = now;
        while self.trash().join(stamp.to_string()).exists() {
            stamp += 1;
        }
        let bin = self.trash().join(stamp.to_string());
        let trashed = Trashed {
            id: stamp.to_string(),
            name: name.to_string(),
            is_folder,
            deleted_at: now,
        };
        let record = serde_json::to_vec(&trashed).map_err(text_error)?;
        write_atomic(&bin.join("item.json"), &record).map_err(text_error)?;
        if let Err(error) = move_path(&source, &bin.join("notes").join(kept_note)) {
            let _ = fs::remove_dir_all(&bin);
            return Err(error.to_string());
        }
        if history.exists() {
            let _ = move_path(&history, &bin.join("versions").join(kept_history));
        }
        Ok(trashed)
    }

    pub fn list_trash(&self) -> Result<Vec<Trashed>> {
        let Ok(bins) = fs::read_dir(self.trash()) else {
            return Ok(Vec::new());
        };
        let mut items: Vec<Trashed> = bins
            .flatten()
            .filter_map(|bin| read_json(&bin.path().join("item.json")).ok())
            .collect();
        items.sort_by_key(|item| std::cmp::Reverse(item.deleted_at));
        Ok(items)
    }

    pub fn restore(&self, id: &str) -> Result<Trashed> {
        let bin = self.trash_bin(id)?;
        let item: Trashed = read_json(&bin.join("item.json"))?;
        let inside = relative(&item.name)?;
        let (note, history) = if item.is_folder {
            (inside.clone(), inside)
        } else {
            (with_suffix(&inside, ".json"), with_suffix(&inside, ".history"))
        };
        let target = self.notes().join(&note);
        if target.exists() {
            return Err(format!("\"{}\" already exists. Rename it first.", item.name));
        }
        move_path(&bin.join("notes").join(&note), &target).map_err(text_error)?;
        let kept = bin.join("versions").join(&history);
        let home = self.versions().join(&history);
        if kept.exists() && !home.exists() {
            let _ = move_path(&kept, &home);
        }
        let _ = fs::remove_dir_all(bin);
        Ok(item)
    }

    /// Empties whatever has been in the trash for longer than 30 days.
    pub fn purge_trash(&self, now: u64) -> Result<()> {
        for item in self.list_trash()? {
            if now.saturating_sub(item.deleted_at) > TRASH_LIFETIME {
                fs::remove_dir_all(self.trash_bin(&item.id)?).map_err(text_error)?;
            }
        }
        Ok(())
    }

    fn trash_bin(&self, id: &str) -> Result<PathBuf> {
        if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
            return Err("Unknown item".into());
        }
        Ok(self.trash().join(id))
    }

    // ---- versions --------------------------------------------------------

    fn version_stamps(&self, name: &str) -> Result<Vec<Stamp>> {
        let Ok(files) = fs::read_dir(self.history_path(name)?) else {
            return Ok(Vec::new());
        };
        let mut stamps: Vec<Stamp> = files
            .flatten()
            .filter_map(|file| Stamp::parse(file.file_name().to_str()?.strip_suffix(".json")?))
            .collect();
        stamps.sort();
        Ok(stamps)
    }

    fn keep_version(&self, file: &WritingFile, now: u64) -> Result<()> {
        let folder = self.history_path(&file.name)?;
        let stamps = self.version_stamps(&file.name)?;
        if let Some(newest) = stamps.last() {
            let kept = read_json::<WritingFile>(&folder.join(newest.file_name()));
            if kept.is_ok_and(|kept| kept.same_writing(file)) {
                return Ok(());
            }
        }
        let stamp = Stamp { saved_at: file.saved_at.unwrap_or(now), taken_at: now };
        let json = serde_json::to_vec(file).map_err(text_error)?;
        write_atomic(&folder.join(stamp.file_name()), &json).map_err(text_error)?;
        for old in stamps.iter().rev().skip(MAX_VERSIONS - 1) {
            let _ = fs::remove_file(folder.join(old.file_name()));
        }
        Ok(())
    }

    /// Newest first.
    pub fn list_versions(&self, name: &str) -> Result<Vec<Version>> {
        let stamps = self.version_stamps(name)?;
        Ok(stamps
            .iter()
            .rev()
            .map(|s| Version { id: s.id(), saved_at: s.saved_at })
            .collect())
    }

    pub fn load_version(&self, name: &str, id: &str) -> Result<WritingFile> {
        let stamp = Stamp::parse(id).ok_or("Unknown version")?;
        read_json(&self.history_path(name)?.join(stamp.file_name()))
    }

    // ---- how a note was written ------------------------------------------

    /// Adds lines to the end. They are only for show, so they aren't forced to
    /// the disk; whoever reads them passes over a line that is cut off.
    pub fn append_replay(&self, name: &str, lines: &str) -> Result<()> {
        if !self.note_path(name)?.exists() {
            return Err(format!("\"{name}\" was not found"));
        }
        let folder = self.history_path(name)?;
        fs::create_dir_all(&folder).map_err(text_error)?;
        let path = folder.join(REPLAY);
        let mut file = File::options().create(true).read(true).append(true).open(path).map_err(text_error)?;
        let length = file.metadata().map_err(text_error)?.len();
        if length + lines.len() as u64 > MAX_REPLAY {
            return Err("The recording of this note is full".into());
        }
        let mut last = [b'\n'];
        if length > 0 {
            file.seek(SeekFrom::End(-1)).and_then(|_| file.read_exact(&mut last)).map_err(text_error)?;
        }
        let gap = if last == [b'\n'] { "" } else { "\n" };
        file.write_all(format!("{gap}{lines}").as_bytes()).map_err(text_error)
    }

    pub fn load_replay(&self, name: &str) -> Result<Option<String>> {
        match fs::read(self.history_path(name)?.join(REPLAY)) {
            Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    pub fn forget_replay(&self, name: &str) -> Result<()> {
        match fs::remove_file(self.history_path(name)?.join(REPLAY)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.to_string()),
            _ => Ok(()),
        }
    }

    // ---- search and statistics -------------------------------------------

    /// Case-insensitive search through titles and text, best matches first.
    pub fn search(&self, query: &str) -> Result<Vec<SearchHit>> {
        let needle = fold(query.trim());
        if needle.is_empty() {
            return Ok(Vec::new());
        }
        let mut hits = Vec::new();
        for entry in self.list()?.into_iter().filter(|e| !e.is_folder) {
            let Ok(file) = self.load(&entry.path) else { continue };
            let in_title = !find_all(&fold(&entry.path), &needle).is_empty();
            let found = find_all(&fold(&file.text), &needle);
            if !in_title && found.is_empty() {
                continue;
            }
            let (before, hit, after) = excerpt(&file.text, found.first().copied(), needle.len());
            let hit = SearchHit { name: entry.path, count: found.len(), before, hit, after };
            hits.push((in_title, entry.modified, hit));
        }
        hits.sort_by(|a, b| (b.0, b.2.count, b.1).cmp(&(a.0, a.2.count, a.1)));
        Ok(hits.into_iter().take(MAX_SEARCH_RESULTS).map(|(_, _, hit)| hit).collect())
    }

    pub fn load_stats(&self) -> Result<Option<String>> {
        self.load_json("stats.json")
    }

    pub fn save_stats(&self, json: &str) -> Result<()> {
        self.save_json("stats.json", json)
    }

    pub fn load_draft(&self) -> Result<Option<String>> {
        self.load_json("draft.json")
    }

    /// `None` means everything is saved and the draft can go.
    pub fn save_draft(&self, json: Option<&str>) -> Result<()> {
        let Some(json) = json else {
            return match fs::remove_file(self.root.join("draft.json")) {
                Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error.to_string()),
                _ => Ok(()),
            };
        };
        self.save_json("draft.json", json)
    }

    fn load_json(&self, file: &str) -> Result<Option<String>> {
        match fs::read_to_string(self.root.join(file)) {
            Ok(json) => Ok(Some(json)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }

    fn save_json(&self, file: &str, json: &str) -> Result<()> {
        serde_json::from_str::<serde_json::Value>(json).map_err(text_error)?;
        write_atomic(&self.root.join(file), json.as_bytes()).map_err(text_error)
    }
}

/// Names a version: when the text was saved, and when the version was taken.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
struct Stamp {
    taken_at: u64,
    saved_at: u64,
}

impl Stamp {
    fn parse(id: &str) -> Option<Stamp> {
        let (saved_at, taken_at) = id.split_once('-')?;
        Some(Stamp { saved_at: saved_at.parse().ok()?, taken_at: taken_at.parse().ok()? })
    }

    fn id(&self) -> String {
        format!("{}-{}", self.saved_at, self.taken_at)
    }

    fn file_name(&self) -> String {
        format!("{}.json", self.id())
    }
}

fn read_json<T: for<'a> Deserialize<'a>>(path: &Path) -> Result<T> {
    let json = fs::read_to_string(path).map_err(text_error)?;
    serde_json::from_str(&json).map_err(|e| format!("This file is damaged ({e})"))
}

/// Lowercases one char to one char, so positions still match the original.
fn fold(text: &str) -> Vec<char> {
    text.chars().map(|c| c.to_lowercase().next().unwrap_or(c)).collect()
}

fn find_all(haystack: &[char], needle: &[char]) -> Vec<usize> {
    let mut found = Vec::new();
    let mut at = 0;
    while at + needle.len() <= haystack.len() {
        if haystack[at..at + needle.len()] == *needle {
            found.push(at);
            at += needle.len();
        } else {
            at += 1;
        }
    }
    found
}

fn excerpt(text: &str, at: Option<usize>, length: usize) -> (String, String, String) {
    let one_line = |part: String| part.split_whitespace().collect::<Vec<_>>().join(" ");
    let take = |from: usize, count: usize| text.chars().skip(from).take(count).collect::<String>();
    let Some(at) = at else {
        return (one_line(take(0, 90)), String::new(), String::new());
    };
    let start = at.saturating_sub(32);
    let mut before = one_line(take(start, at - start));
    if text.chars().nth(at.wrapping_sub(1)).is_some_and(char::is_whitespace) {
        before.push(' ');
    }
    if start > 0 {
        before.insert(0, '…');
    }
    let rest = take(at + length, 70);
    let mut after = one_line(rest.clone());
    if rest.starts_with(char::is_whitespace) {
        after.insert(0, ' ');
    }
    (before, take(at, length), after)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    /// A store in its own temporary folder, removed when the test ends.
    struct Scratch(Store);

    impl Scratch {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            let n = NEXT.fetch_add(1, Ordering::Relaxed);
            let root = std::env::temp_dir()
                .join(format!("writesimply-test-{}-{}-{n}", std::process::id(), now_ms()));
            Scratch(Store::open(root).unwrap())
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0.root);
        }
    }

    impl std::ops::Deref for Scratch {
        type Target = Store;
        fn deref(&self) -> &Store {
            &self.0
        }
    }

    fn note(name: &str, text: &str) -> WritingFile {
        WritingFile {
            name: name.into(),
            text: text.into(),
            content: Some(format!("{{\"formatted\":\"{text}\"}}")),
            font: "serif".into(),
            font_size: 20,
            theme: "light".into(),
            saved_at: None,
        }
    }

    fn texts(store: &Store, name: &str) -> Vec<String> {
        let versions = store.list_versions(name).unwrap();
        versions.iter().map(|v| store.load_version(name, &v.id).unwrap().text).collect()
    }

    #[test]
    fn a_recording_goes_where_its_note_goes() {
        let store = Scratch::new();
        store.save(note("a", "one"), true, false, 1000).unwrap();
        assert_eq!(store.load_replay("a").unwrap(), None);
        store.append_replay("a", "1\n").unwrap();
        // A line that was cut off doesn't spoil the next one.
        store.append_replay("a", "2").unwrap();
        store.append_replay("a", "3\n").unwrap();
        store.rename("a", "folder/b", false).unwrap();
        assert_eq!(store.load_replay("folder/b").unwrap().as_deref(), Some("1\n2\n3\n"));
        assert_eq!(texts(&store, "folder/b"), ["one"]);

        let trashed = store.delete("folder/b", false, 2000).unwrap();
        assert_eq!(store.load_replay("folder/b").unwrap(), None);
        store.restore(&trashed.id).unwrap();
        assert_eq!(store.load_replay("folder/b").unwrap().as_deref(), Some("1\n2\n3\n"));

        store.forget_replay("folder/b").unwrap();
        store.forget_replay("folder/b").unwrap();
        assert_eq!(store.load_replay("folder/b").unwrap(), None);
        assert_eq!(texts(&store, "folder/b"), ["one"]);
    }

    #[test]
    fn records_only_notes_that_exist() {
        let store = Scratch::new();
        assert!(store.append_replay("nowhere", "1\n").is_err());
        assert!(store.append_replay("../outside", "1\n").is_err());
        store.save(note("a", "one"), false, false, 1000).unwrap();
        assert!(store.append_replay("a", &"x".repeat(MAX_REPLAY as usize + 1)).is_err());
        assert_eq!(store.load_replay("a").unwrap().as_deref(), Some(""));
    }

    #[test]
    fn keeps_text_and_formatting() {
        let store = Scratch::new();
        store.save(note("ideas/Chapter 1.5", "héllo"), false, false, 1000).unwrap();
        let loaded = store.load("ideas/Chapter 1.5").unwrap();
        assert_eq!(loaded, WritingFile { saved_at: Some(1000), ..note("ideas/Chapter 1.5", "héllo") });
        let mut paths: Vec<_> = store.list().unwrap().into_iter().map(|e| (e.path, e.is_folder)).collect();
        paths.sort();
        assert_eq!(paths, [("ideas".into(), true), ("ideas/Chapter 1.5".into(), false)]);
    }

    #[test]
    fn keeps_what_someone_else_wrote() {
        let store = Scratch::new();
        let first = store.save(note("a", "one"), true, true, 1000).unwrap();
        let theirs = store.save(note("a", "theirs"), false, true, 2000).unwrap();
        assert!(!theirs.conflict);

        let mine = WritingFile { saved_at: Some(first.saved_at), ..note("a", "mine") };
        let saved = store.save(mine, false, true, 3000).unwrap();
        assert!(saved.conflict);
        assert!(texts(&store, "a").contains(&"theirs".to_string()));

        let next = WritingFile { saved_at: Some(saved.saved_at), ..note("a", "mine, too") };
        assert!(!store.save(next, false, true, 4000).unwrap().conflict);
    }

    #[test]
    fn opens_notes_from_the_first_release() {
        let store = Scratch::new();
        let old = r#"{"name":"old","text":"plain","font":"serif","font_size":20,"theme":"light"}"#;
        fs::write(store.notes().join("old.json"), old).unwrap();
        let loaded = store.load("old").unwrap();
        assert_eq!((loaded.text.as_str(), loaded.content), ("plain", None));
    }

    #[test]
    fn refuses_names_that_leave_the_folder() {
        let store = Scratch::new();
        for name in ["../escape", "/etc/passwd", "a/../../b", "..", ".", "", "  ", "a\0b", "a\nb"] {
            assert!(store.save(note(name, "x"), false, true, 1).is_err(), "saved {name:?}");
            assert!(store.load(name).is_err(), "loaded {name:?}");
            assert!(store.delete(name, true, 1).is_err(), "deleted {name:?}");
            assert!(store.create_folder(name).is_err(), "created {name:?}");
            assert!(store.list_versions(name).is_err(), "listed {name:?}");
        }
        store.save(note("safe", "x"), false, false, 1).unwrap();
        assert!(store.rename("safe", "../escape", false).is_err());
        assert!(store.load_version("safe", "../../safe").is_err());
        assert!(store.restore("../user_data").is_err());
        assert!(store.load("safe").is_ok());
    }

    #[test]
    fn never_replaces_another_note_by_accident() {
        let store = Scratch::new();
        store.save(note("a", "first"), false, false, 1).unwrap();
        store.save(note("b", "second"), false, false, 1).unwrap();
        assert!(store.save(note("a", "third"), false, false, 2).is_err());
        assert!(store.rename("b", "a", false).is_err());
        assert_eq!(store.load("a").unwrap().text, "first");
        assert_eq!(store.load("b").unwrap().text, "second");
    }

    #[test]
    fn leaves_no_temporary_files_behind() {
        let store = Scratch::new();
        store.save(note("a", "one"), true, true, 1).unwrap();
        store.save(note("a", "two"), true, true, 2).unwrap();
        let names: Vec<_> = fs::read_dir(store.notes()).unwrap().flatten().map(|f| f.file_name()).collect();
        assert_eq!(names, ["a.json"]);
    }

    #[test]
    fn autosaves_keep_a_version_every_ten_minutes() {
        let store = Scratch::new();
        store.save(note("n", "monday"), false, false, 1000).unwrap();
        let later = 5 * DAY;
        for second in 0..120 {
            let text = format!("monday, then {second}");
            store.save(note("n", &text), false, true, later + second * 1000).unwrap();
        }
        assert_eq!(texts(&store, "n"), ["monday"]);
        store.save(note("n", "end"), false, true, later + VERSION_INTERVAL).unwrap();
        assert_eq!(texts(&store, "n"), ["monday, then 119", "monday"]);
    }

    #[test]
    fn explicit_saves_are_versions_and_repeats_are_not() {
        let store = Scratch::new();
        store.save(note("n", "one"), true, false, 1).unwrap();
        store.save(note("n", "one"), true, true, 2).unwrap();
        store.save(note("n", "two"), true, true, 3).unwrap();
        assert_eq!(texts(&store, "n"), ["two", "one"]);
    }

    #[test]
    fn a_big_deletion_keeps_what_was_deleted() {
        let store = Scratch::new();
        let chapter = "A long chapter. ".repeat(40);
        store.save(note("n", "start"), false, false, 1000).unwrap();
        store.save(note("n", "start again"), false, true, 2000).unwrap();
        store.save(note("n", &chapter), false, true, 3000).unwrap();
        store.save(note("n", ""), false, true, 4000).unwrap();
        assert_eq!(texts(&store, "n")[0], chapter);
    }

    #[test]
    fn caps_the_number_of_versions() {
        let store = Scratch::new();
        for i in 0..(MAX_VERSIONS as u64 + 20) {
            store.save(note("n", &format!("v{i}")), true, true, 1000 + i).unwrap();
        }
        let kept = texts(&store, "n");
        assert_eq!(kept.len(), MAX_VERSIONS);
        assert_eq!(kept[0], format!("v{}", MAX_VERSIONS + 19));
    }

    #[test]
    fn renaming_brings_versions_along() {
        let store = Scratch::new();
        store.save(note("draft", "one"), true, false, 1).unwrap();
        store.rename("draft", "book/final", false).unwrap();
        assert!(store.load("draft").is_err());
        assert_eq!(texts(&store, "book/final"), ["one"]);
        store.rename("book", "novel", true).unwrap();
        assert_eq!(texts(&store, "novel/final"), ["one"]);
        store.rename("novel/final", "novel/Final", false).unwrap();
        assert_eq!(store.load("novel/Final").unwrap().text, "one");
        assert_eq!(texts(&store, "novel/Final"), ["one"]);
    }

    #[test]
    fn deleting_can_be_undone() {
        let store = Scratch::new();
        store.save(note("book/one", "1"), true, false, 1).unwrap();
        store.save(note("book/two", "2"), true, false, 1).unwrap();
        let first = store.delete("book/one", false, 50).unwrap();
        let folder = store.delete("book", true, 50).unwrap();
        assert!(store.list().unwrap().is_empty());
        assert_eq!(store.list_trash().unwrap().len(), 2);
        store.restore(&folder.id).unwrap();
        store.restore(&first.id).unwrap();
        assert_eq!(texts(&store, "book/one"), ["1"]);
        assert_eq!(texts(&store, "book/two"), ["2"]);
        assert!(store.list_trash().unwrap().is_empty());
    }

    #[test]
    fn undoing_a_delete_never_replaces_a_newer_note() {
        let store = Scratch::new();
        store.save(note("n", "old"), false, false, 1).unwrap();
        let trashed = store.delete("n", false, 2).unwrap();
        store.save(note("n", "new"), false, false, 3).unwrap();
        assert!(store.restore(&trashed.id).is_err());
        assert_eq!(store.load("n").unwrap().text, "new");
        assert_eq!(store.list_trash().unwrap().len(), 1);
    }

    #[test]
    fn trash_is_emptied_after_thirty_days() {
        let store = Scratch::new();
        store.save(note("old", "x"), false, false, 1).unwrap();
        store.save(note("recent", "x"), false, false, 1).unwrap();
        store.delete("old", false, DAY).unwrap();
        store.delete("recent", false, 20 * DAY).unwrap();
        store.purge_trash(32 * DAY).unwrap();
        let left: Vec<_> = store.list_trash().unwrap().into_iter().map(|t| t.name).collect();
        assert_eq!(left, ["recent"]);
    }

    #[test]
    fn finds_text_in_any_case_and_alphabet() {
        let store = Scratch::new();
        store.save(note("a", "The İstanbul ferry left. A FERRY returned."), false, false, 1).unwrap();
        store.save(note("Ferry times", "nothing here"), false, false, 1).unwrap();
        store.save(note("c", "日本語のテキスト"), false, false, 1).unwrap();
        let hits = store.search(" ferry ").unwrap();
        assert_eq!(hits.iter().map(|h| h.name.as_str()).collect::<Vec<_>>(), ["Ferry times", "a"]);
        assert_eq!((hits[1].count, hits[1].hit.as_str()), (2, "ferry"));
        assert_eq!(hits[1].before, "The İstanbul ");
        assert_eq!(hits[1].after, " left. A FERRY returned.");
        assert_eq!(store.search("テキ").unwrap()[0].name, "c");
        assert!(store.search("   ").unwrap().is_empty());
    }

    #[test]
    fn a_damaged_note_does_not_break_the_others() {
        let store = Scratch::new();
        store.save(note("good", "words"), false, false, 1).unwrap();
        fs::write(store.notes().join("bad.json"), "{ not json").unwrap();
        assert!(store.load("bad").unwrap_err().contains("damaged"));
        assert_eq!(store.search("words").unwrap().len(), 1);
        assert_eq!(store.list().unwrap().len(), 2);
    }

    #[test]
    fn a_draft_lasts_until_it_is_cleared() {
        let store = Scratch::new();
        assert_eq!(store.load_draft().unwrap(), None);
        store.save_draft(None).unwrap();
        store.save_draft(Some(r#"{"text":"one"}"#)).unwrap();
        store.save_draft(Some(r#"{"text":"two"}"#)).unwrap();
        assert!(store.save_draft(Some("cut off {")).is_err());
        assert_eq!(store.load_draft().unwrap().unwrap(), r#"{"text":"two"}"#);
        assert!(store.list().unwrap().is_empty(), "a draft is not a note");
        store.save_draft(None).unwrap();
        assert_eq!(store.load_draft().unwrap(), None);
    }

    #[test]
    fn stats_must_be_json() {
        let store = Scratch::new();
        assert_eq!(store.load_stats().unwrap(), None);
        store.save_stats(r#"{"days":{}}"#).unwrap();
        assert!(store.save_stats("oops").is_err());
        assert_eq!(store.load_stats().unwrap().unwrap(), r#"{"days":{}}"#);
    }
}
