use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tracing::warn;
use ts_rs::TS;

use crate::analyzer;
use crate::cache::CacheDir;
use crate::error::NightingaleError;
use crate::library_db;
use crate::library_model::SongTarget;
use crate::song::{Song, SongOrigin};
use crate::source::remote_media_path;

use super::protocol::RemoteSearchResult;
use super::{
    PluginEvent, PluginEventSink, claim_in_flight, download_ref, ensure_download_destination,
    ensure_plugin_source, invalidate_in_flight, noop_sink, open_plugin_client, plugin_config,
    refresh_library_meta,
};

const MAX_RESULTS: usize = 100;
const MAX_TITLE_CHARS: usize = 512;
const MAX_ARTIST_CHARS: usize = 512;
const MAX_ALBUM_CHARS: usize = 512;
const MAX_GENRE_CHARS: usize = 256;
const MAX_REF_CHARS: usize = 512;
const MAX_COVER_URL_CHARS: usize = 2048;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PluginDownloadProgress {
    pub plugin_id: String,
    pub ref_id: String,
    pub file_hash: String,
    pub pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PluginDownloadFinished {
    pub plugin_id: String,
    pub ref_id: String,
    pub file_hash: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
pub enum PluginDownloadEvent {
    Progress(PluginDownloadProgress),
    Done(PluginDownloadFinished),
    Failed(PluginDownloadFinished),
}

fn clean_optional(value: Option<&str>, max_chars: usize) -> Option<String> {
    let trimmed = value.map(str::trim).filter(|text| !text.is_empty())?;
    (trimmed.chars().count() <= max_chars).then(|| trimmed.to_string())
}

fn valid_ref(ref_id: &str, max_chars: usize) -> bool {
    !ref_id.trim().is_empty()
        && ref_id.chars().count() <= max_chars
        && !ref_id.chars().any(char::is_control)
}

fn valid_container(value: Option<&str>) -> Option<String> {
    let trimmed = value?.trim();
    if trimmed.is_empty()
        || trimmed.len() > 16
        || !trimmed.chars().all(|ch| ch.is_ascii_alphanumeric())
    {
        return None;
    }
    Some(trimmed.to_ascii_lowercase())
}

fn valid_cover_url(value: Option<&str>) -> Option<String> {
    let trimmed = value?.trim();
    if trimmed.is_empty() || trimmed.chars().count() > MAX_COVER_URL_CHARS {
        return None;
    }
    let parsed = url::Url::parse(trimmed).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return None;
    }
    Some(trimmed.to_string())
}

fn validate_result(mut result: RemoteSearchResult) -> Option<RemoteSearchResult> {
    let ref_id = result.ref_id.trim();
    if !valid_ref(ref_id, MAX_REF_CHARS) {
        return None;
    }
    result.ref_id = ref_id.to_string();

    let title = result.title.trim();
    let artist = result.artist.trim();
    if title.is_empty()
        || artist.is_empty()
        || title.chars().count() > MAX_TITLE_CHARS
        || artist.chars().count() > MAX_ARTIST_CHARS
        || !result.duration_secs.is_finite()
        || result.duration_secs <= 0.0
    {
        return None;
    }
    result.title = title.to_string();
    result.artist = artist.to_string();
    result.album = clean_optional(result.album.as_deref(), MAX_ALBUM_CHARS);
    result.genre = clean_optional(result.genre.as_deref(), MAX_GENRE_CHARS);
    result.cover_url = valid_cover_url(result.cover_url.as_deref());
    result.container = valid_container(result.container.as_deref());
    Some(result)
}

fn parse_search_response(response: &Value, limit: usize) -> Vec<RemoteSearchResult> {
    let Some(items) = response.get("results").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut results = Vec::new();
    for item in items {
        let Ok(parsed) = serde_json::from_value::<RemoteSearchResult>(item.clone()) else {
            continue;
        };
        let Some(valid) = validate_result(parsed) else {
            continue;
        };
        if results
            .iter()
            .any(|existing: &RemoteSearchResult| existing.ref_id == valid.ref_id)
        {
            continue;
        }
        results.push(valid);
        if results.len() >= limit {
            break;
        }
    }
    results
}

pub fn plugin_search(
    plugin_id: &str,
    query: &str,
    limit: usize,
) -> Result<Vec<RemoteSearchResult>, NightingaleError> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let (manifest, _) = super::load_manifest(plugin_id)?;
    if !manifest
        .capabilities
        .iter()
        .any(|capability| capability == "search")
    {
        return Err(NightingaleError::Other(
            "plugin does not support search".into(),
        ));
    }
    let limit = limit.clamp(1, MAX_RESULTS);
    let config = plugin_config(plugin_id)?;
    let (_, _, client) = open_plugin_client(plugin_id, &config, noop_sink())?;
    let response = client.request(
        "search",
        serde_json::json!({ "query": query, "limit": limit }),
    )?;
    let mut results = parse_search_response(&response, limit);
    results.retain(|result| {
        match library_db::load_plugin_song(plugin_id, &result.ref_id)
            .ok()
            .flatten()
        {
            Some(song) => !(song.path.is_file() || song.is_analyzed),
            None => true,
        }
    });
    Ok(results)
}

pub(crate) fn resolve_ref_result(
    plugin_id: &str,
    ref_id: &str,
) -> Result<RemoteSearchResult, NightingaleError> {
    if !valid_ref(ref_id, MAX_REF_CHARS) {
        return Err(NightingaleError::Other("invalid plugin ref id".into()));
    }
    let (manifest, _) = super::load_manifest(plugin_id)?;
    if !manifest
        .capabilities
        .iter()
        .any(|capability| capability == "search" || capability == "download")
    {
        return Err(NightingaleError::Other(
            "plugin cannot resolve references".into(),
        ));
    }
    let config = plugin_config(plugin_id)?;
    let (_, _, client) = open_plugin_client(plugin_id, &config, noop_sink())?;
    let response = client.request("resolve", serde_json::json!({ "ref_id": ref_id }))?;
    let payload = response.get("result").cloned().unwrap_or(response);
    let parsed: RemoteSearchResult = serde_json::from_value(payload).map_err(|error| {
        NightingaleError::Other(format!("plugin returned invalid resolve data: {error}"))
    })?;
    let parsed = validate_result(parsed)
        .ok_or_else(|| NightingaleError::Other("plugin returned invalid resolve data".into()))?;
    if parsed.ref_id != ref_id {
        return Err(NightingaleError::Other(
            "plugin resolved a different ref_id".into(),
        ));
    }
    Ok(parsed)
}

fn placeholder_hash(plugin_id: &str, ref_id: &str) -> String {
    let identity = format!("{plugin_id}:{ref_id}");
    blake3::hash(identity.as_bytes()).to_hex()[..32].to_string()
}

fn build_song(
    result: &RemoteSearchResult,
    plugin_id: &str,
    source_id: &str,
    cache: &CacheDir,
) -> Song {
    let file_hash = placeholder_hash(plugin_id, &result.ref_id);
    let album = result
        .album
        .clone()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "Unknown Album".to_string());
    Song {
        path: remote_media_path(cache, source_id, &file_hash, result.container.as_deref()),
        file_hash,
        source_id: Some(source_id.to_string()),
        title: result.title.clone(),
        artist: result.artist.clone(),
        album,
        genre: result.genre.clone(),
        duration_secs: result.duration_secs,
        album_art_path: super::fetch_cover(result.cover_url.as_deref(), cache),
        is_analyzed: false,
        language: None,
        transcript_source: None,
        key: None,
        override_key: None,
        tempo: 1.0,
        key_offset: 0,
        is_video: result.is_video,
        usdx: None,
        origin: SongOrigin::Plugin {
            plugin_id: plugin_id.to_string(),
            ref_id: result.ref_id.clone(),
            container: result.container.clone(),
            cover_tag: result.cover_url.clone(),
        },
        no_stems: false,
    }
}

pub fn plugin_resolve(plugin_id: &str, ref_id: &str) -> Result<Song, NightingaleError> {
    let _ = ensure_plugin_source(plugin_id)?;
    let result = resolve_ref_result(plugin_id, ref_id)?;
    let source_id = super::plugin_source_id(plugin_id);
    let cache = CacheDir::new();
    Ok(build_song(&result, plugin_id, &source_id, &cache))
}

fn spawn_download(
    song: Song,
    plugin_id: String,
    ref_id: String,
    on_event: Arc<dyn Fn(PluginDownloadEvent) + Send + Sync>,
) {
    std::thread::spawn(move || {
        let cache = CacheDir::new();
        let destination = song.path.clone();
        let source_id = song
            .source_id
            .clone()
            .unwrap_or_else(|| super::plugin_source_id(&plugin_id));
        let outcome =
            ensure_download_destination(&cache, &source_id, &destination).and_then(|_| {
                let plugin_id_for_sink = plugin_id.clone();
                let ref_id_for_sink = ref_id.clone();
                let file_hash_for_sink = song.file_hash.clone();
                let sink_event = Arc::clone(&on_event);
                let sink: PluginEventSink = Arc::new(move |event| match event {
                    PluginEvent::DownloadProgress {
                        ref_id: event_ref,
                        pct,
                    } if event_ref == ref_id_for_sink => {
                        sink_event(PluginDownloadEvent::Progress(PluginDownloadProgress {
                            plugin_id: plugin_id_for_sink.clone(),
                            ref_id: ref_id_for_sink.clone(),
                            file_hash: file_hash_for_sink.clone(),
                            pct,
                        }));
                    }
                    _ => {}
                });
                download_ref(&plugin_id, &ref_id, &destination, sink)
            });

        let key = format!("{plugin_id}:{ref_id}");
        match outcome {
            Ok(()) => {
                if let Err(error) = analyzer::enqueue(SongTarget::Hashes {
                    hashes: vec![song.file_hash.clone()],
                }) {
                    warn!("[plugin {plugin_id}] failed to enqueue downloaded song: {error}");
                }
                on_event(PluginDownloadEvent::Done(PluginDownloadFinished {
                    plugin_id: plugin_id.clone(),
                    ref_id: ref_id.clone(),
                    file_hash: song.file_hash,
                    error: None,
                }));
            }
            Err(error) => {
                let message = error.to_string();
                warn!("[plugin {plugin_id}] download failed for {ref_id}: {message}");
                on_event(PluginDownloadEvent::Failed(PluginDownloadFinished {
                    plugin_id,
                    ref_id,
                    file_hash: song.file_hash,
                    error: Some(message),
                }));
            }
        }
        invalidate_in_flight(&key);
    });
}

pub fn materialize_plugin_song<F>(
    plugin_id: &str,
    ref_id: &str,
    on_event: F,
) -> Result<Song, NightingaleError>
where
    F: Fn(PluginDownloadEvent) + Send + Sync + 'static,
{
    if !valid_ref(ref_id, MAX_REF_CHARS) {
        return Err(NightingaleError::Other("invalid plugin ref id".into()));
    }
    let source_entry = ensure_plugin_source(plugin_id)?;
    let cache = CacheDir::new();

    if let Some(existing) = library_db::load_plugin_song(plugin_id, ref_id)
        .map_err(|error| NightingaleError::Other(error.to_string()))?
    {
        if !existing.path.is_file() && !existing.is_analyzed {
            let key = format!("{plugin_id}:{ref_id}");
            if claim_in_flight(&key) {
                let on_event = Arc::new(on_event);
                spawn_download(
                    existing.clone(),
                    plugin_id.to_string(),
                    ref_id.to_string(),
                    on_event,
                );
            }
        }
        return Ok(existing);
    }

    let result = resolve_ref_result(plugin_id, ref_id)?;
    let song = build_song(&result, plugin_id, &source_entry.id, &cache);
    if let Err(error) = library_db::insert_song(&song) {
        if let Some(existing) = library_db::load_plugin_song(plugin_id, ref_id)
            .ok()
            .flatten()
        {
            return Ok(existing);
        }
        return Err(error);
    }
    refresh_library_meta();

    let key = format!("{plugin_id}:{ref_id}");
    if claim_in_flight(&key) {
        let on_event = Arc::new(on_event);
        spawn_download(
            song.clone(),
            plugin_id.to_string(),
            ref_id.to_string(),
            on_event,
        );
    }
    Ok(song)
}
