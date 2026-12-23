use std::path::PathBuf;

use crate::cache::CacheDir;
use crate::error::NightingaleError;
use crate::plugin::{
    self, DEFAULT_TIMEOUT, DOWNLOAD_TIMEOUT, PluginClient, PluginEventSink, PluginManifest,
    RemoteSearchResult,
};
use crate::song::{Song, SongOrigin};
use crate::source::{
    MediaSource, ScanContext, SourceKind, apply_refreshed_metadata, existing_remote_media_path,
    remote_media_path, retained_cover,
};

pub(crate) struct PluginSource {
    id: String,
    manifest: PluginManifest,
    dir: PathBuf,
}

impl PluginSource {
    pub(crate) fn new(id: String, manifest: PluginManifest, dir: PathBuf) -> Self {
        Self { id, manifest, dir }
    }

    fn plugin_id(&self) -> &str {
        &self.manifest.id
    }

    fn client(
        &self,
        config: &serde_json::Value,
        sink: PluginEventSink,
    ) -> Result<PluginClient, NightingaleError> {
        let client = PluginClient::spawn(&self.manifest, &self.dir, sink)?;
        let has_config = config.as_object().is_some_and(|values| !values.is_empty());
        if !self.manifest.settings.is_empty() || has_config {
            client.request_with_timeout(
                "set_config",
                serde_json::json!({ "config": config }),
                DEFAULT_TIMEOUT,
            )?;
        }
        Ok(client)
    }
}

impl MediaSource for PluginSource {
    fn id(&self) -> &str {
        &self.id
    }

    fn kind(&self) -> SourceKind {
        SourceKind::Plugin
    }

    fn label(&self) -> String {
        self.manifest.name.clone()
    }

    fn scan(&self, _ctx: &ScanContext<'_>) -> Result<(), NightingaleError> {
        Ok(())
    }

    fn refresh_metadata(&self, song: &mut Song, cache: &CacheDir) -> Result<(), NightingaleError> {
        let (plugin_id, ref_id, current_tag) = match &song.origin {
            SongOrigin::Plugin {
                plugin_id,
                ref_id,
                cover_tag,
                ..
            } => (plugin_id.clone(), ref_id.clone(), cover_tag.clone()),
            _ => {
                return Err(NightingaleError::Other(
                    "plugin source asked to refresh a non-plugin song".into(),
                ));
            }
        };
        if plugin_id != self.plugin_id() {
            return Err(NightingaleError::Other(
                "plugin source does not own this song".into(),
            ));
        }
        let refreshed_result = plugin::resolve_ref_result(self.plugin_id(), &ref_id)?;
        let next_tag = refreshed_result.cover_url.clone();
        let retained = retained_cover(song, next_tag == current_tag)
            .or_else(|| plugin::fetch_cover(next_tag.as_deref(), cache));
        let mut refreshed = build_refreshed_song(&refreshed_result, &plugin_id, &self.id, song);
        refreshed.album_art_path = retained;
        apply_refreshed_metadata(song, refreshed);
        Ok(())
    }

    fn ensure_local_media(
        &self,
        song: &Song,
        cache: &CacheDir,
    ) -> Result<PathBuf, NightingaleError> {
        if song.path.is_file() {
            return Ok(song.path.clone());
        }
        let SongOrigin::Plugin {
            plugin_id,
            ref_id,
            container,
            ..
        } = &song.origin
        else {
            return Err(NightingaleError::Other(
                "plugin source asked to download a non-plugin song".into(),
            ));
        };
        if plugin_id != self.plugin_id() {
            return Err(NightingaleError::Other(
                "plugin source does not own this song".into(),
            ));
        }
        if let Some(existing) =
            existing_remote_media_path(cache, &self.id, &song.file_hash, container.as_deref())
        {
            return Ok(existing);
        }
        let destination = remote_media_path(cache, &self.id, &song.file_hash, container.as_deref());
        plugin::ensure_download_destination(cache, &self.id, &destination)?;
        let config = plugin::config_for_plugin(self.plugin_id())?;
        let client = self.client(&config, std::sync::Arc::new(|_| {}))?;
        let dest_text = destination.to_string_lossy().into_owned();
        client.request_with_timeout(
            "download",
            serde_json::json!({ "ref_id": ref_id, "dest": dest_text }),
            DOWNLOAD_TIMEOUT,
        )?;
        if !destination.is_file() {
            return Err(NightingaleError::Other(
                "plugin download did not create the destination file".into(),
            ));
        }
        Ok(destination)
    }
}

fn build_refreshed_song(
    result: &RemoteSearchResult,
    plugin_id: &str,
    source_id: &str,
    current: &Song,
) -> Song {
    let album = result
        .album
        .clone()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "Unknown Album".to_string());
    Song {
        path: current.path.clone(),
        file_hash: current.file_hash.clone(),
        source_id: Some(source_id.to_string()),
        title: result.title.clone(),
        artist: result.artist.clone(),
        album,
        genre: result.genre.clone(),
        duration_secs: result.duration_secs,
        album_art_path: None,
        is_analyzed: current.is_analyzed,
        language: current.language.clone(),
        transcript_source: current.transcript_source,
        key: current.key.clone(),
        override_key: current.override_key.clone(),
        tempo: current.tempo,
        key_offset: current.key_offset,
        is_video: result.is_video,
        usdx: current.usdx.clone(),
        origin: SongOrigin::Plugin {
            plugin_id: plugin_id.to_string(),
            ref_id: result.ref_id.clone(),
            container: result.container.clone(),
            cover_tag: result.cover_url.clone(),
        },
        no_stems: current.no_stems,
    }
}
