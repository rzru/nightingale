use app_core::{CachePaths, SetupFolders};
use serde::Deserialize;
use serde_json::Value;

use crate::{ApiError, CmdResult, EventEmitter};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TriggerSetupArgs {
    #[serde(default)]
    data_path: Option<String>,
    #[serde(default)]
    cache_paths: Option<CachePaths>,
}

fn setup_args(payload: Value) -> Result<TriggerSetupArgs, ApiError> {
    // A server with a fixed data folder keeps every folder fixed, so it takes none.
    if payload.is_null() || app_core::data_path_pinned() {
        return Ok(TriggerSetupArgs::default());
    }
    serde_json::from_value(payload)
        .map_err(|e| ApiError::bad_request(format!("invalid trigger_setup args: {e}")))
}

pub(crate) fn trigger_setup(events: EventEmitter, payload: Value) -> CmdResult {
    let args = setup_args(payload)?;

    std::thread::spawn(move || {
        if let Some(paths) = args.cache_paths.as_ref() {
            for path in [&paths.songs, &paths.videos, &paths.models, &paths.vendor]
                .into_iter()
                .flatten()
            {
                if let Err(error) = events.allow_directory(path) {
                    events.emit_value("setup-error", Value::String(error));
                    return;
                }
            }
        }

        let events_for_progress = events.clone();
        let events_for_migration = events.clone();
        if let Err(error) = app_core::run_vendor_setup(
            SetupFolders {
                data_path: args.data_path,
                cache_paths: args.cache_paths,
            },
            move |progress| events_for_progress.emit("setup-progress", &progress),
            move |new_path| events_for_migration.allow_directory(new_path),
        ) {
            events.emit_value("setup-error", Value::String(error));
        }
    });
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_fixed_data_folder_ignores_the_folders_sent_to_setup() {
        let kept = || {
            let payload = json!({ "dataPath": "data", "cachePaths": { "models": "models" } });
            let args = setup_args(payload).expect("args");
            (args.data_path.is_some(), args.cache_paths.is_some())
        };
        assert_eq!(kept(), (true, true));
        let data = std::env::temp_dir().join("nightingale-setup");
        app_core::set_default_data_path(data).expect("data path");
        assert_eq!(kept(), (false, false));
    }
}
