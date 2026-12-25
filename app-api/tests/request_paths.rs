//! Values in a request must not make the app write or delete outside its folders.

use std::sync::Arc;

use app_api::{CommandRuntime, CommandState, dispatch};
use app_core::AppConfig;
use serde_json::{Value, json};

struct Silent;

impl CommandRuntime for Silent {
    fn emit(&self, _name: &str, _payload: Value) {}
}

#[test]
fn a_request_cannot_reach_outside_the_app_folders() {
    let root = std::env::temp_dir().join(format!("nightingale-paths-{}", std::process::id()));
    let data = root.join("data");
    let outside = root.join("outside");
    let keep = outside.join("keep.mp4");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&outside).expect("folder");
    std::fs::write(&keep, "x").expect("file");
    app_core::set_default_data_path(data.clone()).expect("data path");

    let runtime = tokio::runtime::Builder::new_current_thread()
        .build()
        .expect("runtime");
    let state = CommandState::new(Arc::new(Silent));
    let run = |name: &str, args: Value| runtime.block_on(dispatch(state.clone(), name, args));

    let mut config = serde_json::to_value(AppConfig::load()).expect("config");
    let source = json!({ "kind": "folder", "path": outside });
    config["data_path"] = json!(outside);
    config["cache_paths"] = json!({ "models": outside });
    config["last_folder"] = json!(outside);
    config["library_source"] = source.clone();
    config["library_sources"] = json!([{ "id": outside, "label": "x", "source": source }]);
    config["dark_mode"] = json!(true);
    run("save_config", json!({ "config": config })).expect("save_config");
    let saved = AppConfig::load();
    assert_eq!(saved.dark_mode, Some(true));
    assert_eq!(saved.data_path, Some(data.clone()));
    assert!(saved.cache_paths.is_none());
    assert!(saved.library_sources.is_empty());
    run("clear_models_command", Value::Null).expect("clear_models_command");
    assert!(keep.is_file());

    let hash = outside.join("keep");
    let target = json!({ "target": { "kind": "hashes", "hashes": [hash] } });
    run("delete_song_cache", target).expect("delete_song_cache");
    assert!(keep.is_file());
    let lyrics = json!({ "fileHash": hash, "lines": ["a"] });
    assert!(run("save_lyrics", lyrics).is_err());
    assert!(!outside.join("keep_lyrics.json").exists());
    assert!(run("load_lyrics", json!({ "fileHash": hash })).is_err());
    run("load_lyrics", json!({ "fileHash": "0".repeat(32) })).expect("load_lyrics");

    let flavor = json!({ "flavor": outside });
    assert!(run("fetch_pixabay_videos", flavor).is_err());
    assert!(run("remove_plugin", json!({ "pluginId": ".." })).is_err());
    assert!(data.join("config.json").is_file());

    let _ = std::fs::remove_dir_all(root);
}
