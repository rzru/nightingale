//! Pluggable library backends ("media sources").
//!
//! Each source knows how to enumerate songs for the library and how to make a
//! local file appear on disk when the analyzer/player needs to read bytes.
//! The folder source is the original "Select folder" behavior; the Jellyfin
//! and Jellyfin, Navidrome (Subsonic), and Plex sources talk to remote servers over HTTP. The
//! trait stays small so additional servers (Plex, generic Subsonic forks)
//! can drop in without touching downstream code.

use std::io::Read;
use std::path::PathBuf;

use crate::cache::{CacheDir, is_plain_name};
use crate::config::{AppConfig, LibrarySource, LibrarySourceEntry};
use crate::error::NightingaleError;
use crate::library_db;
use crate::song::{Song, SongOrigin};

pub(crate) mod folder;
pub(crate) mod jellyfin;
pub(crate) mod navidrome;
pub(crate) mod plex;
pub(crate) mod plugin;

pub(crate) use folder::FolderSource;
pub use jellyfin::{JellyfinAuth, JellyfinSource};
pub use navidrome::{NavidromeAuth, NavidromeSource};
pub use plex::{PlexAuth, PlexSource};
pub(crate) use plugin::PluginSource;

/// How many songs we buffer in memory before flushing them to the library DB
/// during a scan. Small enough to keep memory bounded, large enough to avoid
/// the per-transaction overhead of writing rows one-by-one.
pub(crate) const SCAN_BATCH_SIZE: usize = 25;

/// Coarse-grained discriminator surfaced to the UI / commands layer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceKind {
    Folder,
    Jellyfin,
    Navidrome,
    Plex,
    Plugin,
}

/// Context passed to a source while it is running a scan. Implementations
/// should poll `library_db::scan_generation_is_current` periodically and stop
/// emitting writes once it turns false — the user has triggered a new scan or
/// switched sources.
pub struct ScanContext<'a> {
    pub generation: u64,
    pub cache: &'a CacheDir,
}

/// Source-agnostic streaming response, returned by `MediaSource::open_remote_stream`
/// and proxied verbatim by `media_server`. Lives here (not in any single
/// source impl) so Navidrome / Subsonic / etc. can build one without
/// depending on the Jellyfin module.
pub struct StreamResponse {
    pub status: u16,
    pub content_type: Option<String>,
    pub content_range: Option<String>,
    pub accept_ranges: Option<String>,
    pub content_length: Option<u64>,
    pub body: Box<dyn Read + Send + 'static>,
}

pub trait MediaSource: Send + Sync {
    /// Stable identity of the configured entry, not the provider instance.
    fn id(&self) -> &str;

    fn kind(&self) -> SourceKind;

    /// Human-readable label that ends up in `library_meta.folder` and the UI.
    fn label(&self) -> String;

    /// Run a full library scan. Implementations are responsible for:
    /// - flushing songs to `library_db` in batches
    /// - removing entries that no longer exist upstream
    /// - updating `library_meta` with the active label + total count
    /// - bailing out when the scan generation has been bumped
    fn scan(&self, ctx: &ScanContext<'_>) -> Result<(), NightingaleError>;

    /// Refresh source-owned metadata without touching analysis state or identity.
    fn refresh_metadata(&self, song: &mut Song, cache: &CacheDir) -> Result<(), NightingaleError>;

    /// Make sure the song's source file is present on disk and return a path
    /// the analyzer (ffmpeg + Python) or the player can read. For `LocalFile`
    /// origins this just hands `song.path` back; remote sources download to
    /// cache. Audio and video go through the same code path — Jellyfin
    /// doesn't distinguish them, so neither do we.
    fn ensure_local_media(
        &self,
        song: &Song,
        cache: &CacheDir,
    ) -> Result<PathBuf, NightingaleError>;

    /// Open an authenticated, range-aware HTTP stream to this song's bytes
    /// on the upstream server. Used by the local media server to proxy
    /// remote video without the renderer ever seeing the upstream URL or
    /// the auth token.
    ///
    /// Returning `Ok(None)` means "this source has no remote stream"
    /// (folder, or a remote source where streaming isn't applicable for
    /// this song type). The default impl returns `Ok(None)` so adding a new
    /// source that doesn't need streaming requires zero ceremony.
    fn open_remote_stream(
        &self,
        _song: &Song,
        _range: Option<&str>,
    ) -> Result<Option<StreamResponse>, NightingaleError> {
        Ok(None)
    }
}

pub(crate) fn apply_refreshed_metadata(song: &mut Song, refreshed: Song) {
    song.title = refreshed.title;
    song.artist = refreshed.artist;
    song.album = refreshed.album;
    song.genre = refreshed.genre;
    song.duration_secs = refreshed.duration_secs;
    song.album_art_path = refreshed.album_art_path;
    song.is_video = refreshed.is_video;
    song.source_id = refreshed.source_id;
    song.origin = refreshed.origin;
}

pub(crate) fn retained_cover(song: &Song, tag_unchanged: bool) -> Option<PathBuf> {
    tag_unchanged
        .then(|| {
            song.album_art_path
                .as_ref()
                .filter(|path| path.is_file())
                .cloned()
        })
        .flatten()
}

/// Shared by every scan implementation: drain `batch` into the DB if it's
/// non-empty (and the scan generation is still current).
pub(crate) fn flush_batch(batch: &mut Vec<Song>, generation: u64) {
    if batch.is_empty() {
        return;
    }
    let _ = library_db::append_songs_for_scan(batch, generation);
    batch.clear();
}

/// Resolve the first configured library source. Kept for operations that run
/// before a song is known (bootstrap, health checks). Song-scoped work uses
/// [`source_for_song`].
pub fn active_source() -> Result<Option<Box<dyn MediaSource>>, NightingaleError> {
    active_source_from_config(&AppConfig::load())
}

pub(crate) fn active_source_from_config(
    config: &AppConfig,
) -> Result<Option<Box<dyn MediaSource>>, NightingaleError> {
    config
        .library_sources
        .first()
        .map(source_from_entry)
        .transpose()
}

pub(crate) fn source_from_entry(
    entry: &LibrarySourceEntry,
) -> Result<Box<dyn MediaSource>, NightingaleError> {
    let source = &entry.source;
    match source {
        LibrarySource::Folder { path } => {
            Ok(Box::new(FolderSource::new(entry.id.clone(), path.clone())))
        }
        LibrarySource::Jellyfin { .. } => {
            let auth = JellyfinAuth::from_source(source)
                .ok_or_else(|| NightingaleError::Other("invalid jellyfin source".into()))?;
            Ok(Box::new(JellyfinSource::new(entry.id.clone(), auth)))
        }
        LibrarySource::Navidrome { .. } => {
            let auth = NavidromeAuth::from_source(source)
                .ok_or_else(|| NightingaleError::Other("invalid navidrome source".into()))?;
            Ok(Box::new(NavidromeSource::new(entry.id.clone(), auth)))
        }
        LibrarySource::Plex { .. } => {
            let auth = PlexAuth::from_source(source)
                .ok_or_else(|| NightingaleError::Other("invalid plex source".into()))?;
            Ok(Box::new(PlexSource::new(entry.id.clone(), auth)))
        }
        LibrarySource::Plugin { plugin_id, .. } => {
            let (manifest, dir) = crate::plugin::load_manifest(plugin_id)?;
            Ok(Box::new(PluginSource::new(entry.id.clone(), manifest, dir)))
        }
    }
}

pub(crate) fn source_for_song_from_config(
    song: &Song,
    config: &AppConfig,
) -> Result<Box<dyn MediaSource>, NightingaleError> {
    if let Some(source_id) = song.source_id.as_deref()
        && let Some(entry) = config.source_by_id(source_id)
    {
        return source_from_entry(entry);
    }

    if let [entry] = config.library_sources.as_slice() {
        return source_from_entry(entry);
    }

    if let SongOrigin::Plugin { plugin_id, .. } = &song.origin
        && let Some(entry) = config.library_sources.iter().find(|entry| {
            matches!(
                &entry.source,
                LibrarySource::Plugin { plugin_id: id, .. } if id == plugin_id
            )
        })
    {
        return source_from_entry(entry);
    }

    let origin_kind = match song.origin {
        SongOrigin::LocalFile => "folder",
        SongOrigin::Jellyfin { .. } => "jellyfin",
        SongOrigin::Navidrome { .. } => "navidrome",
        SongOrigin::Plex { .. } => "plex",
        SongOrigin::Plugin { .. } => "plugin",
    };
    let mut matching = config
        .library_sources
        .iter()
        .filter(|entry| entry.source.kind() == origin_kind);
    if let Some(entry) = matching.next()
        && matching.next().is_none()
    {
        return source_from_entry(entry);
    }

    if matches!(song.origin, SongOrigin::LocalFile)
        && let Some(entry) = config.library_sources.iter().find(|entry| {
            matches!(
                &entry.source,
                LibrarySource::Folder { path } if song.path.starts_with(path)
            )
        })
    {
        return source_from_entry(entry);
    }

    Err(NightingaleError::Other(format!(
        "no configured source owns song {}",
        song.path.display()
    )))
}

pub(crate) fn source_for_song(song: &Song) -> Result<Box<dyn MediaSource>, NightingaleError> {
    source_for_song_from_config(song, &AppConfig::load())
}

/// Remote originals live under a per-source directory so the same audio in two
/// libraries remains two rows with distinct `path` values even after the
/// analyzer rekeys both rows to the same content hash.
pub(crate) fn remote_media_path(
    cache: &CacheDir,
    source_id: &str,
    file_hash: &str,
    container: Option<&str>,
) -> PathBuf {
    let extension = container
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.chars().all(|ch| ch.is_ascii_alphanumeric()))
        .unwrap_or("bin");
    let source_id = if is_plain_name(source_id) {
        source_id
    } else {
        "invalid"
    };
    let directory = cache.path.join("sources").join(source_id);
    let _ = std::fs::create_dir_all(&directory);
    directory.join(format!("{file_hash}.{extension}"))
}

/// Pre-multisource cache location, kept readable so upgrades don't redownload
/// every remote song.
pub(crate) fn legacy_remote_media_path(
    cache: &CacheDir,
    file_hash: &str,
    container: Option<&str>,
) -> PathBuf {
    let extension = container
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.chars().all(|ch| ch.is_ascii_alphanumeric()))
        .unwrap_or("bin");
    cache
        .path
        .join("sources")
        .join(format!("{file_hash}.{extension}"))
}

pub(crate) fn existing_remote_media_path(
    cache: &CacheDir,
    source_id: &str,
    file_hash: &str,
    container: Option<&str>,
) -> Option<PathBuf> {
    let path = remote_media_path(cache, source_id, file_hash, container);
    if path.is_file() {
        return Some(path);
    }
    let legacy = legacy_remote_media_path(cache, file_hash, container);
    legacy.is_file().then_some(legacy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_source_id_cannot_leave_the_sources_folder() {
        let root = std::env::temp_dir().join(format!("nightingale-ids-{}", std::process::id()));
        let cache = CacheDir {
            path: root.join("cache"),
        };
        let outside = root.join("outside");
        let _ = std::fs::remove_dir_all(&root);

        for id in [outside.to_string_lossy().as_ref(), "..", "...", "a/b", ""] {
            assert_eq!(
                remote_media_path(&cache, id, "hash", Some("mp3")),
                cache.path.join("sources").join("invalid").join("hash.mp3"),
                "{id}"
            );
        }
        assert!(!outside.exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
