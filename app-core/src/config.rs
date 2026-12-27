use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

use serde::{Deserialize, Deserializer, Serialize};
use ts_rs::TS;

use crate::secret;
use crate::{
    backgrounds::{BackgroundSelection, CustomBackground},
    cache::{CachePaths, config_path},
    library_model::SongSort,
    playback_session::PlaybackPlayer,
};

/// Where the user wants Nightingale to source songs from. Persisted in
/// `config.json` and consumed by both the scanner and the analyzer.
#[derive(Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export)]
pub enum LibrarySource {
    Folder {
        path: PathBuf,
    },
    Jellyfin {
        base_url: String,
        user_id: String,
        username: String,
        /// Access token returned by `/Users/AuthenticateByName`. At rest in
        /// `config.json` this value is an encrypted envelope; in-memory and
        /// over IPC it's the plaintext token. See `secret.rs` for the on-disk
        /// format + migration semantics.
        access_token: String,
        /// Stable per-install identifier we hand to Jellyfin in the
        /// `Authorization` header. Generated once at connect time.
        device_id: String,
        /// Ids of the Jellyfin libraries (user views) the scan is restricted
        /// to. Empty means "every library" — preserves the pre-selection
        /// behaviour for configs written before this field existed.
        #[serde(default)]
        library_ids: Vec<String>,
    },
    Navidrome {
        base_url: String,
        username: String,
        /// Subsonic user password. Same secret-at-rest envelope as the
        /// Jellyfin `access_token` (encrypted in `config.json`, plaintext
        /// in-memory). Required at request time because the Subsonic auth
        /// token is `MD5(password + salt)` with a fresh salt per call.
        password: String,
    },
    Plex {
        base_url: String,
        server_name: String,
        machine_id: String,
        username: String,
        /// PMS access token obtained through hosted PIN linking or entered in
        /// the advanced manual flow. It is encrypted in `config.json` and is
        /// never placed in provider/media URLs.
        access_token: String,
        /// Stable install identity sent in Plex request headers.
        client_id: String,
        /// One or more explicitly selected Plex music section keys.
        section_ids: Vec<String>,
    },
    Plugin {
        plugin_id: String,
        #[serde(default = "default_plugin_config")]
        #[ts(type = "Record<string, unknown>")]
        config: serde_json::Value,
    },
}

fn default_plugin_config() -> serde_json::Value {
    serde_json::json!({})
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[ts(export)]
pub struct LibrarySourceEntry {
    pub id: String,
    pub label: String,
    pub source: LibrarySource,
}

impl LibrarySourceEntry {
    pub fn new(source: LibrarySource) -> Self {
        Self {
            id: source.stable_id(),
            label: source.display_label(),
            source,
        }
    }
}

impl std::fmt::Debug for LibrarySource {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Folder { path } => formatter
                .debug_struct("Folder")
                .field("path", path)
                .finish(),
            Self::Jellyfin {
                base_url,
                user_id,
                username,
                device_id,
                library_ids,
                ..
            } => formatter
                .debug_struct("Jellyfin")
                .field("base_url", base_url)
                .field("user_id", user_id)
                .field("username", username)
                .field("access_token", &"[REDACTED]")
                .field("device_id", device_id)
                .field("library_ids", library_ids)
                .finish(),
            Self::Navidrome {
                base_url, username, ..
            } => formatter
                .debug_struct("Navidrome")
                .field("base_url", base_url)
                .field("username", username)
                .field("password", &"[REDACTED]")
                .finish(),
            Self::Plex {
                base_url,
                server_name,
                machine_id,
                username,
                client_id,
                section_ids,
                ..
            } => formatter
                .debug_struct("Plex")
                .field("base_url", base_url)
                .field("server_name", server_name)
                .field("machine_id", machine_id)
                .field("username", username)
                .field("access_token", &"[REDACTED]")
                .field("client_id", client_id)
                .field("section_ids", section_ids)
                .finish(),
            Self::Plugin { plugin_id, .. } => formatter
                .debug_struct("Plugin")
                .field("plugin_id", plugin_id)
                .field("config", &"[REDACTED]")
                .finish(),
        }
    }
}

impl LibrarySource {
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Folder { .. } => "folder",
            Self::Jellyfin { .. } => "jellyfin",
            Self::Navidrome { .. } => "navidrome",
            Self::Plex { .. } => "plex",
            Self::Plugin { .. } => "plugin",
        }
    }

    /// Stable across restarts and config rewrites. A reconnect to the same
    /// server/user/path updates the existing source instead of duplicating it.
    pub fn stable_id(&self) -> String {
        let identity = match self {
            Self::Folder { path } => format!("folder:{}", path.to_string_lossy()),
            Self::Jellyfin {
                base_url, user_id, ..
            } => format!("jellyfin:{base_url}:{user_id}"),
            Self::Navidrome {
                base_url, username, ..
            } => format!("navidrome:{base_url}:{username}"),
            Self::Plex {
                base_url,
                machine_id,
                username,
                ..
            } => format!("plex:{base_url}:{machine_id}:{username}"),
            Self::Plugin { plugin_id, .. } => format!("plugin:{plugin_id}"),
        };
        let digest = blake3::hash(identity.as_bytes()).to_hex()[..12].to_string();
        format!("{}-{digest}", self.kind())
    }

    pub(crate) fn identity_key(&self) -> String {
        match self {
            Self::Plugin { plugin_id, .. } => format!("plugin:{plugin_id}"),
            _ => self.kind().to_string(),
        }
    }

    pub fn display_label(&self) -> String {
        match self {
            Self::Folder { path } => path.to_string_lossy().into_owned(),
            Self::Jellyfin { base_url, .. } => format!("Jellyfin: {base_url}"),
            Self::Navidrome { base_url, .. } => format!("Navidrome: {base_url}"),
            Self::Plex { server_name, .. } => format!("Plex: {server_name}"),
            Self::Plugin { plugin_id, .. } => format!("Plugin: {plugin_id}"),
        }
    }

    /// Apply `transform` to every credential field that lives in the
    /// secret-at-rest envelope (Jellyfin's access token, Navidrome's
    /// password). New remote sources that carry secrets must extend this
    /// match.
    fn map_secret(self, transform: impl FnOnce(&str) -> String) -> Self {
        match self {
            Self::Folder { path } => Self::Folder { path },
            Self::Jellyfin {
                base_url,
                user_id,
                username,
                access_token,
                device_id,
                library_ids,
            } => Self::Jellyfin {
                base_url,
                user_id,
                username,
                access_token: transform(&access_token),
                device_id,
                library_ids,
            },
            Self::Navidrome {
                base_url,
                username,
                password,
            } => Self::Navidrome {
                base_url,
                username,
                password: transform(&password),
            },
            Self::Plex {
                base_url,
                server_name,
                machine_id,
                username,
                access_token,
                client_id,
                section_ids,
            } => Self::Plex {
                base_url,
                server_name,
                machine_id,
                username,
                access_token: transform(&access_token),
                client_id,
                section_ids,
            },
            Self::Plugin { plugin_id, config } => Self::Plugin { plugin_id, config },
        }
    }
}

pub(crate) const ANALYZER_SETUP_REFRESH_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AppConfig {
    #[serde(default = "default_data_path_option")]
    pub data_path: Option<PathBuf>,
    #[serde(default)]
    pub cache_paths: Option<CachePaths>,
    /// Deprecated. Kept for one-shot migration into `library_source`; never
    /// written by code that has been through `with_defaults`.
    pub last_folder: Option<PathBuf>,
    #[serde(default)]
    pub library_source: Option<LibrarySource>,
    #[serde(default)]
    pub library_sources: Vec<LibrarySourceEntry>,
    pub last_theme: Option<usize>,
    #[serde(default)]
    pub custom_backgrounds: Vec<CustomBackground>,
    pub last_background: Option<BackgroundSelection>,
    pub guide_volume: Option<f64>,
    pub master_volume: Option<f64>,
    pub fullscreen: Option<bool>,
    #[serde(default)]
    #[ts(skip)]
    pub desktop_window: WindowState,
    #[serde(default)]
    #[ts(skip)]
    pub playback_window: WindowState,
    pub playback_mode: Option<String>,
    pub dark_mode: Option<bool>,
    pub mic_active: Option<bool>,
    /// `serde(alias = "mic_mirroring")` keeps configs written by builds that
    /// called this feature "mic mirroring" loading without a manual migration;
    /// the next `save` rewrites them under the new name.
    #[serde(alias = "mic_mirroring")]
    pub mic_monitoring: Option<bool>,
    #[serde(alias = "mic_mirror_gain")]
    pub mic_monitor_gain: Option<f64>,
    pub mic_latency_compensation_sec: Option<f64>,
    pub combine_multi_channel: Option<bool>,
    pub multiplayer_combine_multi_channel: Option<bool>,
    pub preferred_mic: Option<String>,
    pub multiplayer_players: Option<Vec<PlaybackPlayer>>,
    pub whisper_model: Option<String>,
    pub beam_size: Option<u32>,
    pub batch_size: Option<u32>,
    pub last_video_flavor: Option<usize>,
    pub lyrics_vertical_position: Option<String>,
    pub lyrics_horizontal_position: Option<String>,
    pub lyrics_scale: Option<f64>,
    pub pitch_graph_scale: Option<f64>,
    pub lyrics_romanization_mode: Option<String>,
    pub lyrics_backdrop_color: Option<String>,
    pub lyrics_unsung_color: Option<String>,
    pub lyrics_sung_color: Option<String>,
    pub separator: Option<String>,
    pub asr_engine: Option<String>,
    pub align_backend: Option<String>,
    pub vocal_detection_threshold_pct: Option<f64>,
    pub auto_analyze: Option<bool>,
    /// When `true`, the results screen starts the next queued song by itself
    /// after a short countdown.
    pub auto_continue_queue: Option<bool>,
    pub song_list_view: Option<String>,
    /// Detail level the playback HUD settings block was left in:
    /// `collapsed`, `expanded`, or `hidden`.
    pub playback_hud_view: Option<String>,
    #[serde(default, deserialize_with = "deserialize_song_list_sort")]
    pub song_list_sort: Option<Vec<SongSort>>,
    /// Interface language preference (`system` or a BCP 47 tag such as
    /// `zh-cn`). `None` follows the system language.
    pub language: Option<String>,
    pub language_overrides: Option<HashMap<String, String>>,
    #[serde(default)]
    pub analyzer_setup_version: Option<u32>,
    #[serde(default)]
    #[ts(type = "Record<string, unknown>")]
    pub plugin_settings: HashMap<String, serde_json::Value>,
}

fn default_data_path_option() -> Option<PathBuf> {
    Some(AppConfig::default_data_path())
}

fn deserialize_song_list_sort<'de, D>(deserializer: D) -> Result<Option<Vec<SongSort>>, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum PersistedSongSort {
        One(SongSort),
        Many(Vec<SongSort>),
    }

    Ok(
        Option::<PersistedSongSort>::deserialize(deserializer)?.map(|sort| match sort {
            PersistedSongSort::One(sort) => vec![sort],
            PersistedSongSort::Many(sorts) => sorts,
        }),
    )
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            data_path: default_data_path_option(),
            cache_paths: None,
            last_folder: None,
            library_source: None,
            library_sources: Vec::new(),
            last_theme: None,
            custom_backgrounds: Vec::new(),
            last_background: None,
            guide_volume: None,
            master_volume: None,
            fullscreen: None,
            desktop_window: WindowState::default(),
            playback_window: WindowState::default(),
            playback_mode: None,
            dark_mode: None,
            mic_active: None,
            mic_monitoring: None,
            mic_monitor_gain: None,
            mic_latency_compensation_sec: None,
            combine_multi_channel: None,
            multiplayer_combine_multi_channel: None,
            preferred_mic: None,
            multiplayer_players: None,
            whisper_model: None,
            beam_size: None,
            batch_size: None,
            last_video_flavor: None,
            lyrics_vertical_position: None,
            lyrics_horizontal_position: None,
            lyrics_scale: None,
            pitch_graph_scale: None,
            lyrics_romanization_mode: None,
            lyrics_backdrop_color: None,
            lyrics_unsung_color: None,
            lyrics_sung_color: None,
            separator: None,
            asr_engine: None,
            align_backend: None,
            vocal_detection_threshold_pct: None,
            auto_analyze: None,
            auto_continue_queue: None,
            song_list_view: None,
            playback_hud_view: None,
            song_list_sort: None,
            language: None,
            language_overrides: None,
            analyzer_setup_version: None,
            plugin_settings: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct WindowState {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub maximized: bool,
}

impl AppConfig {
    pub fn default_data_path() -> PathBuf {
        crate::cache::default_nightingale_dir()
    }

    pub fn effective_data_path(&self) -> PathBuf {
        self.data_path
            .clone()
            .unwrap_or_else(Self::default_data_path)
    }

    pub fn analyzer_setup_refresh_needed(&self) -> bool {
        self.analyzer_setup_version.unwrap_or(0) < ANALYZER_SETUP_REFRESH_VERSION
    }

    fn with_defaults(mut self) -> Self {
        if self.data_path.is_none() {
            self.data_path = Some(Self::default_data_path());
        }
        self.normalize_library_sources();
        self
    }

    fn normalize_library_sources(&mut self) {
        if self.library_sources.is_empty() {
            if let Some(source) = self.library_source.take() {
                self.library_sources.push(LibrarySourceEntry::new(source));
            } else if let Some(path) = self.last_folder.take() {
                self.library_sources
                    .push(LibrarySourceEntry::new(LibrarySource::Folder { path }));
            }
        }

        let mut seen = HashSet::new();
        let mut seen_identities = HashSet::new();
        self.library_sources.retain_mut(|entry| {
            if entry.id.is_empty() {
                entry.id = entry.source.stable_id();
            }
            if entry.label.is_empty() {
                entry.label = entry.source.display_label();
            }
            seen.insert(entry.id.clone()) && seen_identities.insert(entry.source.identity_key())
        });

        self.library_source = self
            .library_sources
            .first()
            .map(|entry| entry.source.clone());
    }

    pub fn source_by_id(&self, id: &str) -> Option<&LibrarySourceEntry> {
        self.library_sources.iter().find(|entry| entry.id == id)
    }

    pub fn upsert_source(&mut self, source: LibrarySource) -> LibrarySourceEntry {
        let entry = LibrarySourceEntry::new(source);
        if let Some(existing) = self
            .library_sources
            .iter_mut()
            .find(|existing| existing.source.identity_key() == entry.source.identity_key())
        {
            *existing = entry.clone();
        } else {
            self.library_sources.push(entry.clone());
        }
        self.library_source = self
            .library_sources
            .first()
            .map(|entry| entry.source.clone());
        entry
    }

    pub fn remove_source(&mut self, id: &str) -> bool {
        let before = self.library_sources.len();
        self.library_sources.retain(|entry| entry.id != id);
        self.library_source = self
            .library_sources
            .first()
            .map(|entry| entry.source.clone());
        self.library_sources.len() != before
    }

    pub fn replace_sources(&mut self, sources: Vec<LibrarySource>) {
        self.library_sources = sources.into_iter().map(LibrarySourceEntry::new).collect();
        self.library_source = self
            .library_sources
            .first()
            .map(|entry| entry.source.clone());
    }

    /// Pre-Jellyfin builds never wrote `last_folder` — the chosen folder lived
    /// only in `library_meta.folder` inside the DB. Recover it here so users
    /// upgrading with a pre-existing library don't lose their source (and the
    /// Rescan button doesn't get stuck disabled).
    fn migrate_from_library_db(&mut self) -> bool {
        if !self.library_sources.is_empty() {
            return false;
        }

        let Ok((folder, count)) = crate::library_db::read_library_meta() else {
            return false;
        };

        if folder.is_empty() {
            return false;
        }

        let path = PathBuf::from(folder);
        if count == 0 || !path.is_dir() {
            return false;
        }

        self.library_sources
            .push(LibrarySourceEntry::new(LibrarySource::Folder { path }));
        self.normalize_library_sources();

        true
    }

    pub fn load() -> Self {
        let path = config_path();

        let loaded = if path.is_file() {
            std::fs::read_to_string(&path).ok().and_then(|s| {
                let has_library_source_key = serde_json::from_str::<serde_json::Value>(&s)
                    .ok()
                    .and_then(|value| {
                        value.as_object().map(|obj| {
                            obj.contains_key("library_source")
                                || obj.contains_key("library_sources")
                        })
                    })
                    .unwrap_or(false);

                serde_json::from_str::<Self>(&s)
                    .ok()
                    .map(|config| (config, has_library_source_key))
            })
        } else {
            None
        };

        let (mut config, mut should_save, allow_db_source_migration) = match loaded {
            Some((mut cfg, has_library_source_key)) => {
                let had_data_path = cfg.data_path.is_some();
                let had_sources = !cfg.library_sources.is_empty();
                let had_library_source = cfg.library_source.is_some() || had_sources;
                let had_legacy_folder = cfg.last_folder.is_some();
                let had_plaintext_secret = cfg
                    .library_source
                    .as_ref()
                    .is_some_and(has_plaintext_secret)
                    || cfg
                        .library_sources
                        .iter()
                        .any(|entry| has_plaintext_secret(&entry.source))
                    || crate::plugin::plugin_settings_need_encryption(
                        &cfg.effective_data_path(),
                        &cfg.plugin_settings,
                    );
                let needs_save = !had_data_path
                    || (!had_library_source && had_legacy_folder)
                    || (!had_sources && cfg.library_source.is_some())
                    || had_plaintext_secret;
                if let Some(src) = cfg.library_source.take() {
                    cfg.library_source = Some(src.map_secret(secret::decrypt_string));
                }
                for entry in &mut cfg.library_sources {
                    let source = std::mem::replace(
                        &mut entry.source,
                        LibrarySource::Folder {
                            path: PathBuf::new(),
                        },
                    );
                    entry.source = source.map_secret(secret::decrypt_string);
                }
                crate::plugin::decrypt_plugin_settings(
                    &cfg.effective_data_path(),
                    &mut cfg.plugin_settings,
                );
                (cfg.with_defaults(), needs_save, !has_library_source_key)
            }
            None => (Self::default().with_defaults(), true, false),
        };

        if allow_db_source_migration && config.migrate_from_library_db() {
            should_save = true;
        }
        config.normalize_library_sources();

        if should_save {
            config.save();
        }

        config
    }

    pub fn save(&self) {
        let path = config_path();
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let mut for_disk = self.clone();
        for_disk.normalize_library_sources();
        for entry in &mut for_disk.library_sources {
            let source = std::mem::replace(
                &mut entry.source,
                LibrarySource::Folder {
                    path: PathBuf::new(),
                },
            );
            entry.source = source.map_secret(secret::encrypt_string);
            entry.label = entry.source.display_label();
        }
        for_disk.library_source = for_disk
            .library_sources
            .first()
            .map(|entry| entry.source.clone());
        crate::plugin::encrypt_plugin_settings(
            &for_disk.effective_data_path(),
            &mut for_disk.plugin_settings,
        );
        if let Ok(json) = serde_json::to_string_pretty(&for_disk) {
            // Swapped in whole: a load during a save must not read half a file and reset it.
            static SAVES: AtomicUsize = AtomicUsize::new(0);
            let part = path.with_extension(format!(
                "{}-{}.part",
                std::process::id(),
                SAVES.fetch_add(1, Ordering::Relaxed)
            ));
            if std::fs::write(&part, json)
                .and_then(|()| std::fs::rename(&part, &path))
                .is_err()
            {
                let _ = std::fs::remove_file(part);
            }
        }
    }

    pub fn whisper_model(&self) -> &str {
        self.whisper_model.as_deref().unwrap_or("large-v3")
    }

    pub fn beam_size(&self) -> u32 {
        self.beam_size.unwrap_or(8)
    }

    pub fn batch_size(&self) -> u32 {
        self.batch_size.unwrap_or(8)
    }

    pub fn separator(&self) -> &str {
        self.separator.as_deref().unwrap_or("karaoke")
    }

    pub fn asr_engine(&self) -> &str {
        self.asr_engine.as_deref().unwrap_or("whisper")
    }

    pub fn align_backend(&self) -> &str {
        self.align_backend.as_deref().unwrap_or("whisperx")
    }

    pub fn vocal_detection_threshold_pct(&self) -> f64 {
        self.vocal_detection_threshold_pct
            .unwrap_or(0.15)
            .clamp(0.0, 1.0)
    }

    pub fn auto_analyze(&self) -> bool {
        self.auto_analyze.unwrap_or(false)
    }

    pub fn mic_monitor_gain(&self) -> f32 {
        self.mic_monitor_gain
            .map(|v| v as f32)
            .unwrap_or(0.65)
            .clamp(0.0, 2.0)
    }

    pub fn mic_latency_compensation_sec(&self) -> f32 {
        self.mic_latency_compensation_sec
            .map(|v| v as f32)
            .unwrap_or(0.08)
            .clamp(0.0, 0.5)
    }

    pub fn language_override(&self, file_hash: &str) -> Option<&str> {
        self.language_overrides
            .as_ref()
            .and_then(|m| m.get(file_hash))
            .map(|s| s.as_str())
    }

    pub fn set_language_override(&mut self, file_hash: String, lang: String) {
        self.language_overrides
            .get_or_insert_with(HashMap::new)
            .insert(file_hash, lang);
    }
}

/// Detects credentials still sitting on disk in plaintext (older builds or a
/// hand-edited `config.json`). `load` uses this to know whether to re-save
/// after decrypting, so the next write re-wraps the secret in the at-rest
/// envelope. Any new remote source that persists a secret must extend this.
fn has_plaintext_secret(src: &LibrarySource) -> bool {
    let secret = match src {
        LibrarySource::Folder { .. } => return false,
        LibrarySource::Jellyfin { access_token, .. } => access_token,
        LibrarySource::Navidrome { password, .. } => password,
        LibrarySource::Plex { access_token, .. } => access_token,
        LibrarySource::Plugin { config, .. } => {
            return config.as_object().is_some_and(|values| {
                values.values().any(|value| {
                    value
                        .as_str()
                        .is_some_and(|text| !text.is_empty() && !secret::is_encrypted(text))
                })
            });
        }
    };
    !secret.is_empty() && !secret::is_encrypted(secret)
}
