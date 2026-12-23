use app_core::PluginDownloadEvent;
use serde::Deserialize;
use serde_json::{Value, json};

use super::{CmdResult, CommandError, EventEmitter, blocking_task_err, deserialize, serde_err};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginIdArgs {
    plugin_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddPluginArgs {
    path: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetPluginConfigArgs {
    plugin_id: String,
    config: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginSearchArgs {
    plugin_id: String,
    query: String,
    #[serde(default)]
    limit: Option<usize>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginRefArgs {
    plugin_id: String,
    ref_id: String,
}

pub(super) async fn list_plugins_cmd() -> CmdResult {
    let plugins = tokio::task::spawn_blocking(app_core::list_plugins)
        .await
        .map_err(blocking_task_err)?;
    serde_json::to_value(plugins).map_err(serde_err)
}

pub(super) async fn add_plugin_cmd(events: EventEmitter, payload: Value) -> CmdResult {
    let AddPluginArgs { path } = deserialize(payload)?;
    let descriptor = tokio::task::spawn_blocking(move || app_core::add_plugin(&path))
        .await
        .map_err(blocking_task_err)?
        .map_err(|error| CommandError::bad_request(error.to_string()))?;
    events.emit_value("plugins-changed", Value::Null);
    serde_json::to_value(descriptor).map_err(serde_err)
}

pub(super) async fn remove_plugin_cmd(events: EventEmitter, payload: Value) -> CmdResult {
    let PluginIdArgs { plugin_id } = deserialize(payload)?;
    tokio::task::spawn_blocking(move || app_core::remove_plugin(&plugin_id))
        .await
        .map_err(blocking_task_err)?
        .map_err(|error| CommandError::bad_request(error.to_string()))?;
    events.emit_value("plugins-changed", Value::Null);
    Ok(Value::Null)
}

pub(super) async fn get_plugin_config_cmd(payload: Value) -> CmdResult {
    let PluginIdArgs { plugin_id } = deserialize(payload)?;
    let config = tokio::task::spawn_blocking(move || app_core::get_plugin_config(&plugin_id))
        .await
        .map_err(blocking_task_err)?
        .map_err(|error| CommandError::bad_request(error.to_string()))?;
    Ok(json!({ "config": config }))
}

pub(super) async fn set_plugin_config_cmd(payload: Value) -> CmdResult {
    let SetPluginConfigArgs { plugin_id, config } = deserialize(payload)?;
    let config =
        tokio::task::spawn_blocking(move || app_core::set_plugin_config(&plugin_id, config))
            .await
            .map_err(blocking_task_err)?
            .map_err(|error| CommandError::bad_request(error.to_string()))?;
    Ok(json!({ "config": config }))
}

pub(super) async fn plugin_search_cmd(payload: Value) -> CmdResult {
    let PluginSearchArgs {
        plugin_id,
        query,
        limit,
    } = deserialize(payload)?;
    let results = tokio::task::spawn_blocking(move || {
        app_core::plugin_search(&plugin_id, &query, limit.unwrap_or(25))
    })
    .await
    .map_err(blocking_task_err)?
    .map_err(|error| CommandError::bad_request(error.to_string()))?;
    Ok(json!({ "results": results }))
}

pub(super) async fn plugin_song_cmd(payload: Value) -> CmdResult {
    let PluginRefArgs { plugin_id, ref_id } = deserialize(payload)?;
    let song = tokio::task::spawn_blocking(move || app_core::get_plugin_song(&plugin_id, &ref_id))
        .await
        .map_err(blocking_task_err)?
        .map_err(|error| CommandError::bad_request(error.to_string()))?;
    serde_json::to_value(song).map_err(serde_err)
}

pub(super) async fn plugin_resolve_cmd(payload: Value) -> CmdResult {
    let PluginRefArgs { plugin_id, ref_id } = deserialize(payload)?;
    let song = tokio::task::spawn_blocking(move || app_core::plugin_resolve(&plugin_id, &ref_id))
        .await
        .map_err(blocking_task_err)?
        .map_err(|error| CommandError::bad_request(error.to_string()))?;
    serde_json::to_value(song).map_err(serde_err)
}

pub(super) async fn plugin_download_cmd(events: EventEmitter, payload: Value) -> CmdResult {
    let PluginRefArgs { plugin_id, ref_id } = deserialize(payload)?;
    let events_for_download = events.clone();
    let callback = move |event: PluginDownloadEvent| match event {
        PluginDownloadEvent::Progress(progress) => {
            events_for_download.emit("plugin-download-progress", &progress);
        }
        PluginDownloadEvent::Done(finished) => {
            events_for_download.emit("plugin-download-done", &finished);
        }
        PluginDownloadEvent::Failed(finished) => {
            events_for_download.emit("plugin-download-failed", &finished);
        }
    };
    let song = tokio::task::spawn_blocking(move || {
        app_core::materialize_plugin_song(&plugin_id, &ref_id, callback)
    })
    .await
    .map_err(blocking_task_err)?
    .map_err(|error| CommandError::bad_request(error.to_string()))?;
    Ok(json!({ "file_hash": song.file_hash }))
}
