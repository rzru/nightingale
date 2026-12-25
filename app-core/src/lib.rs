mod analyzer;
mod backgrounds;
mod cache;
mod config;
mod error;
mod library_db;
mod library_menu;
mod library_model;
mod lrc;
mod lyrics;
pub mod media_server;
pub mod nge_format;
mod playback;
mod playback_queue;
mod playback_session;
mod plugin;
mod profile;
mod remote_control;
mod scanner;
mod secret;
mod song;
mod song_export;
mod source;
mod usdx;
mod vendor;
mod vendor_scripts;

pub use analyzer::{
    AnalysisQueue, cancel_analysis, delete_cache, enqueue, realign, reanalyze_force_transcribe,
    reanalyze_full, reanalyze_transcript, refresh_metadata, shutdown_server,
};
pub use backgrounds::{
    BackgroundSelection, CustomBackground, CustomBackgroundKind, CustomBackgroundSource,
    MAX_BACKGROUND_UPLOAD_BYTES, add_custom_background_url, custom_background_kind_for_name,
    custom_background_max_bytes, import_custom_background_file, load_custom_background_shader,
    remove_custom_background, resolve_custom_background_path,
};
pub use cache::{
    CacheDir, CachePaths, CacheStats, cache_roots, change_app_data_path, clear_models,
    clear_videos, data_path_pinned, default_nightingale_dir, is_plain_name, nightingale_dir,
    normalized_target_path, same_path, set_default_data_path,
};
pub use config::{AppConfig, LibrarySource, LibrarySourceEntry, WindowState};
pub use library_db::{init_library, library_db_path};
pub use library_menu::{
    LibraryMenuItem, LibraryMenuItems, load_distinct_languages, load_library_menu_items,
};
pub use library_model::{
    LibraryMenuFilters, LoadSongsParams, SongSort, SongSortColumn, SongTarget, SongsMeta,
    SongsStore, SortDirection,
};
pub use lyrics::{
    LineWindow, LrclibCandidate, LyricsFile, SidecarLrc, SidecarLrcKind, align_lrc_lyrics,
    apply_timed_lyrics, load_lyrics_file, load_sidecar_lrc, provide_lrc, save_lyrics_and_realign,
    save_transcript_timing, search_lrclib_for_hash,
};
pub use media_server::{MediaEndpoint, local_media_roots};
pub use playback::{
    AudioPaths, PixabayVideoDownloaded, ShiftDone, ShiftResult, StemsReady,
    download_pixabay_videos, ensure_mp3_stems, ensure_mp3_stems_ready_payload,
    ensure_playable_source_video, get_audio_paths, get_cached_pixabay_videos, load_transcript,
    prefetch_one_per_flavor, shift_key, shift_key_done_payload, shift_tempo,
    shift_tempo_done_payload,
};
pub use playback_queue::{PlaybackQueue, PlaybackQueueEntry};
pub use playback_session::{PlaybackPlayer, PlaybackSession, PlaybackSessionStore};
pub use plugin::{
    PluginDescriptor, PluginDownloadEvent, PluginDownloadFinished, PluginDownloadProgress,
    PluginManifest, PluginSettingSchema, PluginSettingType, RemoteSearchResult, add_plugin,
    add_plugin_by_path, get_plugin_config, get_plugin_song, list_plugins, materialize_plugin_song,
    plugin_resolve, plugin_resolve as resolve_plugin_song, plugin_search, plugins_dir,
    remove_plugin, set_plugin_config,
};
pub use profile::ProfileStore;
pub use remote_control::{REMOTE_PORT, RemoteControl, RemoteInfo, lan_base, lan_ip};
pub use scanner::{CacheReconcileSummary, reconcile_cache, start_scan};
pub use song::{Song, SongOrigin};
pub use song_export::{export_song_nge, exports_dir};
pub use source::{
    JellyfinAuth, JellyfinSource, MediaSource, NavidromeAuth, NavidromeSource, PlexAuth,
    PlexSource, SourceKind, active_source,
    jellyfin::{
        JellyfinHealth, JellyfinLibrary, JellyfinLoginResult, login as jellyfin_login,
        ping as jellyfin_ping, ping_current as jellyfin_ping_current,
    },
    navidrome::{
        NavidromeHealth, NavidromeLoginResult, login as navidrome_login, ping as navidrome_ping,
        ping_current as navidrome_ping_current,
    },
    plex::{
        PlexHealth, PlexPinPollResult, PlexPinStart, PlexSection, PlexServer,
        begin_pin as plex_begin_pin, manual_login as plex_manual_login, ping as plex_ping,
        ping_current as plex_ping_current, poll_pin as plex_poll_pin,
    },
};
pub use vendor::{
    SetupFolders, SetupProgress, SetupStep, clear_vendor_dir, is_ready, mark_ready,
    refresh_analyzer_scripts_if_ready, resolve_data_path_input, run_vendor_setup, step_create_venv,
    step_download_ffmpeg, step_download_uv, step_extract_scripts, step_install_packages,
    step_install_python,
};

pub(crate) fn sync_library_meta(config: &AppConfig) -> Result<(), String> {
    let mut label = config
        .library_sources
        .iter()
        .map(|entry| entry.label.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let count = library_db::count_songs().map_err(|error| error.to_string())?;
    if label.is_empty() && count > 0 {
        label = "Library".to_string();
    }
    library_db::update_library_meta(&label, count).map_err(|error| error.to_string())
}

pub fn replace_library_sources(sources: Vec<LibrarySource>) -> Result<AppConfig, String> {
    library_db::bump_scan_generation();
    let mut config = AppConfig::load();
    let previous: Vec<String> = config
        .library_sources
        .iter()
        .map(|entry| entry.id.clone())
        .collect();
    config.replace_sources(sources);
    config.last_folder = None;
    config.save();

    for id in previous {
        if config.source_by_id(&id).is_none() {
            library_db::delete_songs_for_source(&id).map_err(|error| error.to_string())?;
            library_db::delete_playlists_for_source(&id).map_err(|error| error.to_string())?;
        }
    }
    library_db::analysis_queue_prune_orphans().map_err(|error| error.to_string())?;

    sync_library_meta(&config)?;
    start_scan();
    Ok(config)
}

pub fn set_library_source(source: LibrarySource) -> Result<AppConfig, String> {
    let mut config = AppConfig::load();
    let previous = config
        .library_sources
        .iter()
        .find(|entry| entry.source.identity_key() == source.identity_key())
        .map(|entry| entry.id.clone());
    let entry = config.upsert_source(source);
    config.last_folder = None;
    config.save();

    if let Some(previous) = previous
        && previous != entry.id
    {
        library_db::bump_scan_generation();
        library_db::delete_songs_for_source(&previous).map_err(|error| error.to_string())?;
        library_db::delete_playlists_for_source(&previous).map_err(|error| error.to_string())?;
        library_db::analysis_queue_prune_orphans().map_err(|error| error.to_string())?;
        sync_library_meta(&config)?;
    }

    start_scan();
    Ok(config)
}

pub fn remove_library_source(id: &str) -> Result<AppConfig, String> {
    library_db::bump_scan_generation();
    let mut config = AppConfig::load();
    if !config.remove_source(id) {
        return Err("library source not found".to_string());
    }
    config.save();
    library_db::delete_songs_for_source(id).map_err(|error| error.to_string())?;
    library_db::delete_playlists_for_source(id).map_err(|error| error.to_string())?;
    library_db::analysis_queue_prune_orphans().map_err(|error| error.to_string())?;
    sync_library_meta(&config)?;
    Ok(config)
}

pub fn clear_library_sources() -> Result<AppConfig, String> {
    library_db::bump_scan_generation();
    let mut config = AppConfig::load();
    config.library_sources.clear();
    config.library_source = None;
    config.last_folder = None;
    config.save();
    library_db::replace_all_songs_sorted(&[]).map_err(|error| error.to_string())?;
    library_db::analysis_queue_clear().map_err(|error| error.to_string())?;
    library_db::clear_playlists().map_err(|error| error.to_string())?;
    library_db::update_library_meta("", 0).map_err(|error| error.to_string())?;
    Ok(config)
}

pub fn startup() -> Result<(), String> {
    init_library().map_err(|e| e.to_string())?;

    AnalysisQueue::clear();

    let config = AppConfig::load();
    if let Err(e) = library_db::backfill_source_ids(&config.library_sources) {
        tracing::warn!("Failed to backfill song source ids: {e}");
    }

    let cache = CacheDir::new();

    if let Err(e) = library_db::rewrite_legacy_jellyfin_paths(&cache.path) {
        tracing::warn!("Failed to migrate legacy Jellyfin paths: {e}");
    }

    if let Err(e) = refresh_analyzer_scripts_if_ready() {
        tracing::warn!("Failed to refresh analyzer scripts: {e}");
    }

    if config.auto_analyze() {
        let _ = enqueue(SongTarget::Filter {
            filters: Box::new(LibraryMenuFilters::default()),
        });
    }

    Ok(())
}
