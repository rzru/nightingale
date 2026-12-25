use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tracing::warn;
use ts_rs::TS;

use crate::cache::is_plain_name;
use crate::config::{AppConfig, LibrarySource, LibrarySourceEntry};
use crate::error::NightingaleError;
use crate::library_db;

mod github;
mod process;
mod protocol;
mod search;

pub use protocol::RemoteSearchResult;
pub(crate) use protocol::{
    DEFAULT_TIMEOUT, DOWNLOAD_TIMEOUT, HEALTH_TIMEOUT, PluginClient, PluginEvent, PluginEventSink,
};
pub use search::{
    PluginDownloadEvent, PluginDownloadFinished, PluginDownloadProgress, materialize_plugin_song,
    plugin_resolve, plugin_search,
};

const MAX_ID_CHARS: usize = 64;
const MAX_NAME_CHARS: usize = 120;
const MAX_VERSION_CHARS: usize = 64;
const MAX_PATH_CHARS: usize = 1024;
const MAX_ARGS: usize = 32;
const MAX_ARG_CHARS: usize = 4096;
const MAX_SETTINGS: usize = 64;
const MAX_LABEL_CHARS: usize = 120;
const MAX_OPTION_CHARS: usize = 120;
const MAX_OPTIONS: usize = 64;
const MAX_CONFIG_STRING_CHARS: usize = 8192;
const MAX_COPY_FILES: usize = 2000;
const MAX_COPY_BYTES: u64 = 512 * 1024 * 1024;
const ALLOWED_CAPABILITIES: &[&str] = &["search", "download", "stream"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum PluginSettingType {
    String,
    Secret,
    Number,
    Boolean,
    Select,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PluginSettingSchema {
    pub key: String,
    #[serde(rename = "type")]
    #[ts(rename = "type")]
    pub kind: PluginSettingType,
    pub label: String,
    #[serde(default)]
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    #[ts(type = "unknown")]
    pub default: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub options: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub executable: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub capabilities: Vec<String>,
    #[serde(default)]
    pub settings: Vec<PluginSettingSchema>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PluginDescriptor {
    pub manifest: PluginManifest,
    pub connected: bool,
    pub health: Option<String>,
}

pub(crate) fn plugins_dir_at(data_path: &Path) -> PathBuf {
    data_path.join("plugins")
}

pub fn plugins_dir() -> PathBuf {
    plugins_dir_at(&AppConfig::load().effective_data_path())
}

fn valid_id(id: &str) -> bool {
    is_plain_name(id)
        && id.len() <= MAX_ID_CHARS
        && id.chars().all(|ch| {
            ch.is_ascii_lowercase() || ch.is_ascii_digit() || matches!(ch, '.' | '_' | '-')
        })
}

fn manifest_file_for_dir(dir: &Path) -> PathBuf {
    dir.join("plugin.json")
}

fn resolve_executable(manifest: &PluginManifest, dir: &Path) -> Result<PathBuf, NightingaleError> {
    let raw = Path::new(&manifest.executable);
    if manifest.executable.trim().is_empty() {
        return Err(NightingaleError::Other(
            "plugin executable cannot be empty".into(),
        ));
    }
    if raw.is_absolute() {
        if raw.is_file() {
            return Ok(raw.to_path_buf());
        }
        return Err(NightingaleError::Other(format!(
            "plugin executable does not exist: {}",
            raw.display()
        )));
    }
    if raw.components().any(|component| {
        matches!(
            component,
            Component::ParentDir | Component::RootDir | Component::Prefix(_)
        )
    }) {
        return Err(NightingaleError::Other(
            "plugin executable must stay inside its folder".into(),
        ));
    }
    let joined = dir.join(raw);
    if !joined.is_file() {
        return Err(NightingaleError::Other(format!(
            "plugin executable does not exist: {}",
            joined.display()
        )));
    }
    let canonical_dir = dir
        .canonicalize()
        .map_err(|error| NightingaleError::Other(format!("invalid plugin folder: {error}")))?;
    let canonical_exe = joined
        .canonicalize()
        .map_err(|error| NightingaleError::Other(format!("invalid plugin executable: {error}")))?;
    if !canonical_exe.starts_with(&canonical_dir) {
        return Err(NightingaleError::Other(
            "plugin executable must stay inside its folder".into(),
        ));
    }
    Ok(joined)
}

fn validate_manifest(manifest: &PluginManifest, dir: &Path) -> Result<(), NightingaleError> {
    if !valid_id(&manifest.id) {
        return Err(NightingaleError::Other(
            "plugin id must match [a-z0-9._-]+ and not end with a dot".into(),
        ));
    }
    if manifest.name.trim().is_empty() || manifest.name.chars().count() > MAX_NAME_CHARS {
        return Err(NightingaleError::Other("invalid plugin name".into()));
    }
    if manifest.version.chars().count() > MAX_VERSION_CHARS {
        return Err(NightingaleError::Other("invalid plugin version".into()));
    }
    if manifest.executable.chars().count() > MAX_PATH_CHARS {
        return Err(NightingaleError::Other(
            "plugin executable path is too long".into(),
        ));
    }
    if manifest.args.len() > MAX_ARGS
        || manifest
            .args
            .iter()
            .any(|arg| arg.chars().count() > MAX_ARG_CHARS)
    {
        return Err(NightingaleError::Other("plugin args exceed limits".into()));
    }
    for capability in &manifest.capabilities {
        if !ALLOWED_CAPABILITIES.contains(&capability.as_str()) {
            return Err(NightingaleError::Other(format!(
                "unsupported plugin capability: {capability}"
            )));
        }
    }
    if manifest.settings.len() > MAX_SETTINGS {
        return Err(NightingaleError::Other("too many plugin settings".into()));
    }
    let mut seen_keys = HashSet::new();
    for setting in &manifest.settings {
        if setting.key.trim().is_empty()
            || setting.key.chars().count() > MAX_LABEL_CHARS
            || !setting
                .key
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | '.'))
        {
            return Err(NightingaleError::Other("invalid plugin setting key".into()));
        }
        if !seen_keys.insert(setting.key.clone()) {
            return Err(NightingaleError::Other(
                "duplicate plugin setting key".into(),
            ));
        }
        if setting.label.trim().is_empty() || setting.label.chars().count() > MAX_LABEL_CHARS {
            return Err(NightingaleError::Other(
                "invalid plugin setting label".into(),
            ));
        }
        if let Some(min) = setting.min
            && !min.is_finite()
        {
            return Err(NightingaleError::Other(
                "invalid plugin setting minimum".into(),
            ));
        }
        if let Some(max) = setting.max
            && !max.is_finite()
        {
            return Err(NightingaleError::Other(
                "invalid plugin setting maximum".into(),
            ));
        }
        if let (Some(min), Some(max)) = (setting.min, setting.max)
            && min > max
        {
            return Err(NightingaleError::Other(
                "plugin setting minimum exceeds maximum".into(),
            ));
        }
        if let Some(options) = &setting.options {
            if options.len() > MAX_OPTIONS
                || options
                    .iter()
                    .any(|option| option.chars().count() > MAX_OPTION_CHARS)
            {
                return Err(NightingaleError::Other(
                    "plugin setting options exceed limits".into(),
                ));
            }
            if setting.kind == PluginSettingType::Select && options.is_empty() {
                return Err(NightingaleError::Other(
                    "select setting needs at least one option".into(),
                ));
            }
        } else if setting.kind == PluginSettingType::Select {
            return Err(NightingaleError::Other(
                "select setting needs options".into(),
            ));
        }
    }
    resolve_executable(manifest, dir)?;
    Ok(())
}

fn load_manifest_from_dir(dir: &Path) -> Result<PluginManifest, NightingaleError> {
    let path = manifest_file_for_dir(dir);
    let data = std::fs::read_to_string(&path)
        .map_err(|error| NightingaleError::Other(format!("failed reading plugin.json: {error}")))?;
    let manifest: PluginManifest = serde_json::from_str(&data)
        .map_err(|error| NightingaleError::Other(format!("invalid plugin.json: {error}")))?;
    validate_manifest(&manifest, dir)?;
    Ok(manifest)
}

pub(crate) fn manifest_for_dir(
    data_path: &Path,
    plugin_id: &str,
) -> Option<(PluginManifest, PathBuf)> {
    if !valid_id(plugin_id) {
        return None;
    }
    let dir = plugins_dir_at(data_path).join(plugin_id);
    load_manifest_from_dir(&dir)
        .ok()
        .map(|manifest| (manifest, dir))
}

pub(crate) fn load_manifest(
    plugin_id: &str,
) -> Result<(PluginManifest, PathBuf), NightingaleError> {
    if !valid_id(plugin_id) {
        return Err(NightingaleError::Other("invalid plugin id".into()));
    }
    let data_path = AppConfig::load().effective_data_path();
    let dir = plugins_dir_at(&data_path).join(plugin_id);
    let manifest = load_manifest_from_dir(&dir)?;
    Ok((manifest, dir))
}

fn plugin_config(plugin_id: &str) -> Result<Value, NightingaleError> {
    let config = AppConfig::load();
    Ok(config
        .plugin_settings
        .get(plugin_id)
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new())))
}

fn open_client(
    plugin_id: &str,
    config: &Value,
    sink: PluginEventSink,
) -> Result<(PluginManifest, PathBuf, PluginClient), NightingaleError> {
    let (manifest, dir) = load_manifest(plugin_id)?;
    let client = PluginClient::spawn(&manifest, &dir, sink)?;
    let has_config = config.as_object().is_some_and(|values| !values.is_empty());
    if (!manifest.settings.is_empty() || has_config)
        && let Err(error) = client.request("set_config", serde_json::json!({ "config": config }))
    {
        warn!("[plugin {plugin_id}] set_config failed: {error}");
    }
    Ok((manifest, dir, client))
}

fn noop_sink() -> PluginEventSink {
    Arc::new(|_| {})
}

fn plugin_dir_exists(plugin_id: &str) -> bool {
    valid_id(plugin_id)
        && manifest_for_dir(&AppConfig::load().effective_data_path(), plugin_id).is_some()
}

fn descriptor_for(manifest: PluginManifest, dir: &Path, config: &AppConfig) -> PluginDescriptor {
    let plugin_config = config
        .plugin_settings
        .get(&manifest.id)
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new()));
    let sink = noop_sink();
    let health = match PluginClient::spawn(&manifest, dir, sink) {
        Ok(client) => {
            let has_config = plugin_config
                .as_object()
                .is_some_and(|values| !values.is_empty());
            if !manifest.settings.is_empty() || has_config {
                let _ =
                    client.request("set_config", serde_json::json!({ "config": plugin_config }));
            }
            client
                .request_with_timeout("health", Value::Null, HEALTH_TIMEOUT)
                .err()
                .map(|error| error.to_string())
        }
        Err(error) => Some(error.to_string()),
    };
    PluginDescriptor {
        manifest,
        connected: health.is_none(),
        health,
    }
}

pub fn list_plugins() -> Vec<PluginDescriptor> {
    let config = AppConfig::load();
    let root = plugins_dir_at(&config.effective_data_path());
    let Ok(entries) = std::fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut descriptors = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        match load_manifest_from_dir(&path) {
            Ok(manifest) => descriptors.push(descriptor_for(manifest, &path, &config)),
            Err(error) => warn!("[plugin] skipping {}: {error}", path.display()),
        }
    }
    descriptors.sort_by(|left, right| left.manifest.name.cmp(&right.manifest.name));
    descriptors
}

fn copy_plugin_dir(source: &Path, dest: &Path) -> Result<(), NightingaleError> {
    let mut files = 0usize;
    let mut bytes = 0u64;
    copy_dir_inner(source, dest, 0, &mut files, &mut bytes)
}

fn copy_dir_inner(
    source: &Path,
    dest: &Path,
    depth: usize,
    files: &mut usize,
    bytes: &mut u64,
) -> Result<(), NightingaleError> {
    if depth > 16 {
        return Err(NightingaleError::Other("plugin folder is too deep".into()));
    }
    std::fs::create_dir_all(dest).map_err(|error| {
        NightingaleError::Other(format!("failed creating plugin folder: {error}"))
    })?;
    let entries = std::fs::read_dir(source).map_err(|error| {
        NightingaleError::Other(format!("failed reading plugin folder: {error}"))
    })?;
    for entry in entries {
        let entry = entry.map_err(|error| {
            NightingaleError::Other(format!("failed reading plugin folder: {error}"))
        })?;
        let file_type = entry.file_type().map_err(|error| {
            NightingaleError::Other(format!("failed reading plugin entry: {error}"))
        })?;
        if file_type.is_symlink() {
            return Err(NightingaleError::Other(
                "plugin folder cannot contain symlinks".into(),
            ));
        }
        let from = entry.path();
        let to = dest.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_inner(&from, &to, depth + 1, files, bytes)?;
        } else if file_type.is_file() {
            let size = entry
                .metadata()
                .map_err(|error| {
                    NightingaleError::Other(format!("failed reading plugin entry: {error}"))
                })?
                .len();
            *files += 1;
            *bytes = bytes.saturating_add(size);
            if *files > MAX_COPY_FILES || *bytes > MAX_COPY_BYTES {
                return Err(NightingaleError::Other(
                    "plugin folder exceeds size limits".into(),
                ));
            }
            std::fs::copy(&from, &to).map_err(|error| {
                NightingaleError::Other(format!("failed copying plugin file: {error}"))
            })?;
        }
    }
    Ok(())
}

fn sync_library_meta_best_effort(config: &AppConfig) {
    if let Err(error) = crate::sync_library_meta(config) {
        warn!("[plugin] failed to sync library meta: {error}");
    }
}

fn remove_sources_for_plugin(config: &mut AppConfig, plugin_id: &str) -> Vec<String> {
    let removed: Vec<String> = config
        .library_sources
        .iter()
        .filter(|entry| {
            matches!(
                &entry.source,
                LibrarySource::Plugin { plugin_id: id, .. } if id == plugin_id
            )
        })
        .map(|entry| entry.id.clone())
        .collect();
    config.library_sources.retain(|entry| {
        !matches!(
            &entry.source,
            LibrarySource::Plugin { plugin_id: id, .. } if id == plugin_id
        )
    });
    config.library_source = config
        .library_sources
        .first()
        .map(|entry| entry.source.clone());
    removed
}

fn detach_source_library_data(source_ids: &[String]) {
    for source_id in source_ids {
        let _ = library_db::detach_songs_for_source(source_id);
    }
    let _ = library_db::analysis_queue_prune_orphans();
}

fn enable_source(config: &mut AppConfig, plugin_id: &str) -> (LibrarySourceEntry, bool) {
    if let Some(entry) = config.library_sources.iter().find(|entry| {
        matches!(
            &entry.source,
            LibrarySource::Plugin { plugin_id: id, .. } if id == plugin_id
        )
    }) {
        return (entry.clone(), false);
    }
    let entry = config.upsert_source(LibrarySource::Plugin {
        plugin_id: plugin_id.to_string(),
        config: serde_json::json!({}),
    });
    (entry, true)
}

fn add_plugin_from_dir(
    source_dir: &Path,
    config: &mut AppConfig,
    root: &Path,
) -> Result<PluginDescriptor, NightingaleError> {
    let manifest = load_manifest_from_dir(source_dir)?;
    let dest = root.join(&manifest.id);
    let same_dir = source_dir
        .canonicalize()
        .ok()
        .zip(dest.canonicalize().ok())
        .is_some_and(|(left, right)| left == right);
    if !same_dir {
        if source_dir.starts_with(&dest) {
            return Err(NightingaleError::Other(
                "plugin source folder cannot be inside its destination".into(),
            ));
        }
        if dest.exists() {
            std::fs::remove_dir_all(&dest).map_err(|error| {
                NightingaleError::Other(format!("failed replacing plugin folder: {error}"))
            })?;
        }
        copy_plugin_dir(source_dir, &dest)?;
    }

    let manifest = load_manifest_from_dir(&dest)?;
    let (_, changed) = enable_source(config, &manifest.id);
    if changed {
        config.save();
        sync_library_meta_best_effort(config);
    }
    Ok(descriptor_for(manifest, &dest, config))
}

fn add_plugin_root() -> Result<(AppConfig, PathBuf), NightingaleError> {
    let config = AppConfig::load();
    let root = plugins_dir_at(&config.effective_data_path());
    std::fs::create_dir_all(&root).map_err(|error| {
        NightingaleError::Other(format!("failed creating plugins folder: {error}"))
    })?;
    Ok((config, root))
}

pub fn add_plugin_by_path(path: &Path) -> Result<PluginDescriptor, NightingaleError> {
    let source_dir = if path.is_dir() {
        path.to_path_buf()
    } else if path.file_name().and_then(|name| name.to_str()) == Some("plugin.json") {
        path.parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| NightingaleError::Other("invalid plugin path".into()))?
    } else {
        return Err(NightingaleError::Other(
            "plugin path must be a folder or plugin.json".into(),
        ));
    };
    let (mut config, root) = add_plugin_root()?;
    add_plugin_from_dir(&source_dir, &mut config, &root)
}

pub fn add_plugin(input: &str) -> Result<PluginDescriptor, NightingaleError> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(NightingaleError::Other(
            "plugin path or GitHub link is required".into(),
        ));
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let (mut config, root) = add_plugin_root()?;
        return github::with_github_plugin(trimmed, &root, |source_dir| {
            add_plugin_from_dir(source_dir, &mut config, &root)
        });
    }
    add_plugin_by_path(Path::new(trimmed))
}

pub fn remove_plugin(plugin_id: &str) -> Result<(), NightingaleError> {
    if !valid_id(plugin_id) {
        return Err(NightingaleError::Other("invalid plugin id".into()));
    }
    let mut config = AppConfig::load();
    let dir = plugins_dir_at(&config.effective_data_path()).join(plugin_id);
    if dir.exists() {
        std::fs::remove_dir_all(&dir).map_err(|error| {
            NightingaleError::Other(format!("failed removing plugin folder: {error}"))
        })?;
    }
    let removed_sources = remove_sources_for_plugin(&mut config, plugin_id);
    config.plugin_settings.remove(plugin_id);
    config.save();
    detach_source_library_data(&removed_sources);
    sync_library_meta_best_effort(&config);
    Ok(())
}

pub fn get_plugin_song(
    plugin_id: &str,
    ref_id: &str,
) -> Result<Option<crate::song::Song>, NightingaleError> {
    if !valid_id(plugin_id) || ref_id.trim().is_empty() {
        return Err(NightingaleError::Other("invalid plugin reference".into()));
    }
    library_db::load_plugin_song(plugin_id, ref_id)
}

pub fn get_plugin_config(plugin_id: &str) -> Result<Value, NightingaleError> {
    if !plugin_dir_exists(plugin_id) {
        return Err(NightingaleError::Other("plugin not found".into()));
    }
    let config = AppConfig::load();
    Ok(config
        .plugin_settings
        .get(plugin_id)
        .cloned()
        .unwrap_or_else(|| Value::Object(Map::new())))
}

fn validate_config_value(
    setting: &PluginSettingSchema,
    value: &Value,
) -> Result<(), NightingaleError> {
    match setting.kind {
        PluginSettingType::String | PluginSettingType::Secret => {
            let Some(text) = value.as_str() else {
                return Err(NightingaleError::Other(format!(
                    "setting {} must be a string",
                    setting.key
                )));
            };
            if text.chars().count() > MAX_CONFIG_STRING_CHARS {
                return Err(NightingaleError::Other(format!(
                    "setting {} is too long",
                    setting.key
                )));
            }
            if setting.required && text.trim().is_empty() {
                return Err(NightingaleError::Other(format!(
                    "setting {} is required",
                    setting.key
                )));
            }
        }
        PluginSettingType::Number => {
            let Some(number) = value.as_f64() else {
                return Err(NightingaleError::Other(format!(
                    "setting {} must be a number",
                    setting.key
                )));
            };
            if !number.is_finite() {
                return Err(NightingaleError::Other(format!(
                    "setting {} must be finite",
                    setting.key
                )));
            }
            if setting.min.is_some_and(|min| number < min)
                || setting.max.is_some_and(|max| number > max)
            {
                return Err(NightingaleError::Other(format!(
                    "setting {} is out of range",
                    setting.key
                )));
            }
        }
        PluginSettingType::Boolean => {
            if !value.is_boolean() {
                return Err(NightingaleError::Other(format!(
                    "setting {} must be a boolean",
                    setting.key
                )));
            }
        }
        PluginSettingType::Select => {
            let Some(text) = value.as_str() else {
                return Err(NightingaleError::Other(format!(
                    "setting {} must be an option",
                    setting.key
                )));
            };
            let allowed = setting
                .options
                .as_ref()
                .is_some_and(|options| options.iter().any(|option| option == text));
            if !allowed {
                return Err(NightingaleError::Other(format!(
                    "setting {} is not an allowed option",
                    setting.key
                )));
            }
        }
    }
    Ok(())
}

pub fn set_plugin_config(plugin_id: &str, config_value: Value) -> Result<Value, NightingaleError> {
    let (manifest, dir) = load_manifest(plugin_id)?;
    let Value::Object(values) = config_value else {
        return Err(NightingaleError::Other(
            "plugin config must be an object".into(),
        ));
    };
    for key in values.keys() {
        if !manifest.settings.iter().any(|setting| &setting.key == key) {
            return Err(NightingaleError::Other(format!(
                "unknown plugin setting: {key}"
            )));
        }
    }
    for setting in &manifest.settings {
        match values.get(&setting.key) {
            Some(value) => validate_config_value(setting, value)?,
            None if setting.required => {
                return Err(NightingaleError::Other(format!(
                    "setting {} is required",
                    setting.key
                )));
            }
            None => {}
        }
    }

    let cleaned = Value::Object(values);
    let mut config = AppConfig::load();
    config
        .plugin_settings
        .insert(plugin_id.to_string(), cleaned.clone());
    config.save();

    let sink = noop_sink();
    match PluginClient::spawn(&manifest, &dir, sink) {
        Ok(client) => {
            if let Err(error) =
                client.request("set_config", serde_json::json!({ "config": cleaned }))
            {
                warn!("[plugin {plugin_id}] set_config failed: {error}");
            }
        }
        Err(error) => warn!("[plugin {plugin_id}] set_config failed: {error}"),
    }
    Ok(cleaned)
}

fn secret_keys_for(data_path: &Path, plugin_id: &str) -> Option<HashSet<String>> {
    let (manifest, _) = manifest_for_dir(data_path, plugin_id)?;
    Some(
        manifest
            .settings
            .iter()
            .filter(|setting| setting.kind == PluginSettingType::Secret)
            .map(|setting| setting.key.clone())
            .collect(),
    )
}

fn transform_settings(
    data_path: &Path,
    settings: &mut HashMap<String, Value>,
    transform: impl Fn(&str) -> String,
) {
    for (plugin_id, value) in settings.iter_mut() {
        let Some(object) = value.as_object_mut() else {
            continue;
        };
        let secret_keys = secret_keys_for(data_path, plugin_id);
        for (key, setting_value) in object.iter_mut() {
            let is_secret = secret_keys.as_ref().is_none_or(|keys| keys.contains(key));
            if is_secret && let Some(text) = setting_value.as_str() {
                *setting_value = Value::String(transform(text));
            }
        }
    }
}

pub(crate) fn encrypt_plugin_settings(data_path: &Path, settings: &mut HashMap<String, Value>) {
    transform_settings(data_path, settings, crate::secret::encrypt_string);
}

pub(crate) fn decrypt_plugin_settings(data_path: &Path, settings: &mut HashMap<String, Value>) {
    transform_settings(data_path, settings, crate::secret::decrypt_string);
}

pub(crate) fn plugin_settings_need_encryption(
    data_path: &Path,
    settings: &HashMap<String, Value>,
) -> bool {
    settings.iter().any(|(plugin_id, value)| {
        let Some(object) = value.as_object() else {
            return false;
        };
        let secret_keys = secret_keys_for(data_path, plugin_id);
        object.iter().any(|(key, setting_value)| {
            let is_secret = secret_keys.as_ref().is_none_or(|keys| keys.contains(key));
            is_secret
                && setting_value
                    .as_str()
                    .is_some_and(|text| !text.is_empty() && !crate::secret::is_encrypted(text))
        })
    })
}

pub(crate) fn resolve_ref_result(
    plugin_id: &str,
    ref_id: &str,
) -> Result<RemoteSearchResult, NightingaleError> {
    search::resolve_ref_result(plugin_id, ref_id)
}

pub(crate) fn download_ref(
    plugin_id: &str,
    ref_id: &str,
    dest: &Path,
    sink: PluginEventSink,
) -> Result<(), NightingaleError> {
    let config = plugin_config(plugin_id)?;
    let (_, _, client) = open_client(plugin_id, &config, sink)?;
    let dest_text = dest.to_string_lossy().into_owned();
    client.request_with_timeout(
        "download",
        serde_json::json!({ "ref_id": ref_id, "dest": dest_text }),
        DOWNLOAD_TIMEOUT,
    )?;
    if !dest.is_file() {
        return Err(NightingaleError::Other(
            "plugin download did not create the destination file".into(),
        ));
    }
    Ok(())
}

pub(crate) fn fetch_cover(url: Option<&str>, cache: &crate::cache::CacheDir) -> Option<PathBuf> {
    const MAX_COVER_BYTES: u64 = 8 * 1024 * 1024;
    let url = url?;
    let response = ureq::get(url).call().ok()?;
    let mut body = response.into_body();
    let mut reader = body.as_reader().take(MAX_COVER_BYTES + 1);
    let mut bytes = Vec::new();
    reader.read_to_end(&mut bytes).ok()?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_COVER_BYTES {
        return None;
    }
    let cover_hash = blake3::hash(&bytes).to_hex()[..32].to_string();
    let path = cache.cover_path(&cover_hash);
    if !path.exists() {
        std::fs::write(&path, &bytes).ok()?;
    }
    Some(path)
}

pub(crate) fn ensure_download_destination(
    cache: &crate::cache::CacheDir,
    source_id: &str,
    dest: &Path,
) -> Result<(), NightingaleError> {
    let root = cache.path.join("sources").join(source_id);
    if !is_plain_name(source_id) || !dest.starts_with(&root) {
        return Err(NightingaleError::Other(
            "plugin download destination is outside the source cache".into(),
        ));
    }
    Ok(())
}

pub(crate) fn config_for_plugin(plugin_id: &str) -> Result<Value, NightingaleError> {
    plugin_config(plugin_id)
}

pub(crate) fn open_plugin_client(
    plugin_id: &str,
    config: &Value,
    sink: PluginEventSink,
) -> Result<(PluginManifest, PathBuf, PluginClient), NightingaleError> {
    open_client(plugin_id, config, sink)
}

pub(crate) fn invalidate_in_flight(key: &str) {
    if let Ok(mut set) = in_flight().lock() {
        set.remove(key);
    }
}

pub(crate) fn claim_in_flight(key: &str) -> bool {
    let Ok(mut set) = in_flight().lock() else {
        return false;
    };
    set.insert(key.to_string())
}

fn in_flight() -> &'static Mutex<HashSet<String>> {
    static IN_FLIGHT: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    IN_FLIGHT.get_or_init(|| Mutex::new(HashSet::new()))
}

pub(crate) fn ensure_plugin_source(
    plugin_id: &str,
) -> Result<LibrarySourceEntry, NightingaleError> {
    if !plugin_dir_exists(plugin_id) {
        return Err(NightingaleError::Other("plugin not found".into()));
    }
    let mut config = AppConfig::load();
    let (entry, changed) = enable_source(&mut config, plugin_id);
    if changed {
        config.save();
        sync_library_meta_best_effort(&config);
    }
    Ok(entry)
}

pub(crate) fn refresh_library_meta() {
    sync_library_meta_best_effort(&AppConfig::load());
}

pub(crate) fn plugin_source_id(plugin_id: &str) -> String {
    LibrarySource::Plugin {
        plugin_id: plugin_id.to_string(),
        config: serde_json::json!({}),
    }
    .stable_id()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_download_needs_a_source_id_that_names_one_folder() {
        let cache = crate::cache::CacheDir {
            path: PathBuf::from("cache"),
        };
        let check = |id: &str| {
            let dest = cache.path.join("sources").join(id).join("song.mp3");
            ensure_download_destination(&cache, id, &dest).is_ok()
        };
        assert!(check("plugin-0123"));
        assert!(!check(".."));
    }
}
