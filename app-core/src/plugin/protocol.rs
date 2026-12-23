use std::io::{BufRead, BufReader, BufWriter, Write};
use std::path::Path;
use std::process::Child;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tracing::warn;
use ts_rs::TS;

use crate::error::NightingaleError;

use super::PluginManifest;
use super::process::{self, SpawnedProcess};

const MAX_RESPONSE_BYTES: usize = 8 * 1024 * 1024;
const MAX_REQUEST_BYTES: usize = 1024 * 1024;
const MAX_EVENT_REF_CHARS: usize = 512;
const MAX_ERROR_CHARS: usize = 2048;

pub(crate) const DEFAULT_TIMEOUT: Duration = Duration::from_secs(120);
pub(crate) const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(3600);
pub(crate) const HEALTH_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RemoteSearchResult {
    #[serde(default)]
    pub ref_id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: Option<String>,
    #[serde(default)]
    pub genre: Option<String>,
    #[serde(default)]
    pub duration_secs: f64,
    #[serde(default)]
    pub is_video: bool,
    #[serde(default)]
    pub cover_url: Option<String>,
    #[serde(default)]
    pub container: Option<String>,
}

#[derive(Debug, Clone)]
pub(crate) enum PluginEvent {
    DownloadProgress { ref_id: String, pct: f64 },
}

pub(crate) type PluginEventSink = Arc<dyn Fn(PluginEvent) + Send + Sync>;

enum Inbound {
    Response(Value),
    Closed,
    Invalid(String),
}

pub(crate) struct PluginClient {
    child: Mutex<Child>,
    stdin: Mutex<BufWriter<std::process::ChildStdin>>,
    receiver: Mutex<mpsc::Receiver<Inbound>>,
    next_req_id: AtomicU64,
}

fn lock_unpoisoned<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl PluginClient {
    pub(crate) fn spawn(
        manifest: &PluginManifest,
        dir: &Path,
        sink: PluginEventSink,
    ) -> Result<Self, NightingaleError> {
        let SpawnedProcess {
            child,
            stdin,
            stdout,
            stderr,
        } = process::spawn_process(manifest, dir)?;
        if let Some(stderr) = stderr {
            process::drain_stderr(stderr, manifest.id.clone());
        }

        let (sender, receiver) = mpsc::channel();
        let plugin_id = manifest.id.clone();
        std::thread::spawn(move || {
            read_stdout(BufReader::new(stdout), sender, &plugin_id, sink);
        });

        Ok(Self {
            child: Mutex::new(child),
            stdin: Mutex::new(BufWriter::new(stdin)),
            receiver: Mutex::new(receiver),
            next_req_id: AtomicU64::new(1),
        })
    }

    pub(crate) fn request(&self, verb: &str, fields: Value) -> Result<Value, NightingaleError> {
        self.request_with_timeout(verb, fields, DEFAULT_TIMEOUT)
    }

    pub(crate) fn request_with_timeout(
        &self,
        verb: &str,
        fields: Value,
        timeout: Duration,
    ) -> Result<Value, NightingaleError> {
        let req_id = self.next_req_id.fetch_add(1, Ordering::Relaxed);
        let mut request = Map::new();
        request.insert("req_id".to_string(), Value::from(req_id));
        request.insert("verb".to_string(), Value::from(verb));
        match fields {
            Value::Object(extra) => {
                for (key, value) in extra {
                    if key == "req_id" || key == "verb" {
                        return Err(NightingaleError::Other(
                            "plugin request tried to override protocol fields".into(),
                        ));
                    }
                    request.insert(key, value);
                }
            }
            Value::Null => {}
            _ => {
                return Err(NightingaleError::Other(
                    "plugin request fields must be an object".into(),
                ));
            }
        }

        let line = serde_json::to_string(&Value::Object(request))?;
        if line.len() > MAX_REQUEST_BYTES {
            return Err(NightingaleError::Other(
                "plugin request exceeds size limit".into(),
            ));
        }
        {
            let mut writer = lock_unpoisoned(&self.stdin);
            writer.write_all(line.as_bytes())?;
            writer.write_all(b"\n")?;
            writer.flush()?;
        }

        let receiver = lock_unpoisoned(&self.receiver);
        let deadline = Instant::now() + timeout;
        let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
            return Err(NightingaleError::Other(format!(
                "plugin request {verb} timed out"
            )));
        };
        let inbound = match receiver.recv_timeout(remaining) {
            Ok(inbound) => inbound,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                return Err(NightingaleError::Other(format!(
                    "plugin request {verb} timed out"
                )));
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err(NightingaleError::Other(
                    "plugin closed its output stream".into(),
                ));
            }
        };
        match inbound {
            Inbound::Response(value) => parse_response(value, req_id),
            Inbound::Closed => Err(NightingaleError::Other(
                "plugin process exited unexpectedly".into(),
            )),
            Inbound::Invalid(message) => Err(NightingaleError::Other(format!(
                "invalid plugin output: {message}"
            ))),
        }
    }
}

impl Drop for PluginClient {
    fn drop(&mut self) {
        let child = lock_unpoisoned(&self.child);
        let mut child = child;
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn parse_response(value: Value, expected_req_id: u64) -> Result<Value, NightingaleError> {
    let Some(object) = value.as_object() else {
        return Err(NightingaleError::Other(
            "plugin response must be a JSON object".into(),
        ));
    };
    let response_id = object
        .get("req_id")
        .and_then(Value::as_u64)
        .ok_or_else(|| NightingaleError::Other("plugin response has no req_id".into()))?;
    if response_id != expected_req_id {
        return Err(NightingaleError::Other(
            "plugin response req_id does not match request".into(),
        ));
    }
    let ok = object
        .get("ok")
        .and_then(Value::as_bool)
        .ok_or_else(|| NightingaleError::Other("plugin response has no ok flag".into()))?;
    if !ok {
        let message = object
            .get("error")
            .and_then(Value::as_str)
            .map(|text| truncate_chars(text, MAX_ERROR_CHARS))
            .unwrap_or_else(|| "plugin request failed".to_string());
        return Err(NightingaleError::Other(format!("plugin error: {message}")));
    }
    Ok(value)
}

fn truncate_chars(value: &str, max_chars: usize) -> String {
    value.chars().take(max_chars).collect()
}

fn parse_progress(object: &Map<String, Value>) -> Option<PluginEvent> {
    let ref_id = object.get("ref_id")?.as_str()?;
    if ref_id.is_empty() || ref_id.chars().count() > MAX_EVENT_REF_CHARS {
        return None;
    }
    let pct = object.get("pct")?.as_f64()?;
    if !pct.is_finite() {
        return None;
    }
    Some(PluginEvent::DownloadProgress {
        ref_id: ref_id.to_string(),
        pct: pct.clamp(0.0, 100.0),
    })
}

fn read_stdout<R: BufRead>(
    mut reader: R,
    sender: mpsc::Sender<Inbound>,
    plugin_id: &str,
    sink: PluginEventSink,
) {
    loop {
        match process::read_bounded_line(&mut reader, MAX_RESPONSE_BYTES) {
            Ok(Some(bytes)) => {
                let text = match String::from_utf8(bytes) {
                    Ok(text) => text,
                    Err(_) => {
                        warn!("[plugin {plugin_id}] invalid UTF-8 on stdout");
                        continue;
                    }
                };
                let trimmed = text.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let value: Value = match serde_json::from_str(trimmed) {
                    Ok(value) => value,
                    Err(error) => {
                        warn!("[plugin {plugin_id}] invalid JSON on stdout: {error}");
                        continue;
                    }
                };
                let Some(object) = value.as_object() else {
                    warn!("[plugin {plugin_id}] stdout message is not an object");
                    continue;
                };
                if object.contains_key("req_id") {
                    if object.get("req_id").and_then(Value::as_u64).is_none() {
                        warn!("[plugin {plugin_id}] response has invalid req_id");
                        continue;
                    }
                    if sender.send(Inbound::Response(value)).is_err() {
                        return;
                    }
                } else if let Some(event) = object.get("event").and_then(Value::as_str) {
                    match event {
                        "download_progress" => match parse_progress(object) {
                            Some(event) => sink(event),
                            None => warn!("[plugin {plugin_id}] invalid download_progress event"),
                        },
                        other => warn!("[plugin {plugin_id}] unknown event {other}"),
                    }
                } else {
                    warn!("[plugin {plugin_id}] unrecognised stdout message");
                }
            }
            Ok(None) => {
                let _ = sender.send(Inbound::Closed);
                return;
            }
            Err(error) => {
                let _ = sender.send(Inbound::Invalid(error.to_string()));
                return;
            }
        }
    }
}
