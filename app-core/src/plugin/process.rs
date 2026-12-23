use std::io::{self, BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command, Stdio};

use tracing::info;

use crate::error::NightingaleError;
use crate::vendor::{ffmpeg_path, python_path, silent_command};

use super::{PluginManifest, resolve_executable};

pub(crate) struct SpawnedProcess {
    pub child: Child,
    pub stdin: ChildStdin,
    pub stdout: ChildStdout,
    pub stderr: Option<ChildStderr>,
}

fn prepend_path(command: &mut Command, directory: &Path) {
    let Some(existing) = std::env::var_os("PATH") else {
        command.env("PATH", directory);
        return;
    };
    let mut paths = std::env::split_paths(&existing).collect::<Vec<_>>();
    if !paths.iter().any(|path| path == directory) {
        paths.insert(0, directory.to_path_buf());
    }
    if let Ok(joined) = std::env::join_paths(paths) {
        command.env("PATH", joined);
    }
}

fn configure_command(command: &mut Command, dir: &Path) {
    command
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let ffmpeg = ffmpeg_path();
    if let Some(parent) = ffmpeg.parent().filter(|parent| parent.is_dir()) {
        prepend_path(command, parent);
    }
}

fn is_python_script(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            extension.eq_ignore_ascii_case("py") || extension.eq_ignore_ascii_case("pyw")
        })
}

fn python_candidates() -> Vec<(PathBuf, Vec<&'static str>)> {
    let mut candidates = Vec::new();
    let bundled = python_path();
    if bundled.is_file() {
        candidates.push((bundled, Vec::new()));
    }
    if cfg!(windows) {
        candidates.push((PathBuf::from("py"), vec!["-3"]));
        candidates.push((PathBuf::from("python"), Vec::new()));
        candidates.push((PathBuf::from("python3"), Vec::new()));
    } else {
        candidates.push((PathBuf::from("python3"), Vec::new()));
        candidates.push((PathBuf::from("python"), Vec::new()));
    }
    candidates
}

fn spawn_python_plugin(
    manifest: &PluginManifest,
    dir: &Path,
    executable: &Path,
) -> Result<Child, NightingaleError> {
    let mut last_error = None;
    for (program, prefix_args) in python_candidates() {
        let mut command = silent_command(&program);
        command
            .args(prefix_args)
            .arg(executable)
            .args(&manifest.args);
        configure_command(&mut command, dir);
        match command.spawn() {
            Ok(child) => return Ok(child),
            Err(error) => last_error = Some(error),
        }
    }
    let detail = last_error
        .map(|error| error.to_string())
        .unwrap_or_else(|| "no Python interpreter found".into());
    Err(NightingaleError::Other(format!(
        "failed to start plugin {}: {detail}",
        manifest.id
    )))
}

pub(crate) fn spawn_process(
    manifest: &PluginManifest,
    dir: &Path,
) -> Result<SpawnedProcess, NightingaleError> {
    let executable = resolve_executable(manifest, dir)?;
    let child = if is_python_script(&executable) {
        spawn_python_plugin(manifest, dir, &executable)?
    } else {
        let mut command = silent_command(&executable);
        command.args(&manifest.args);
        configure_command(&mut command, dir);
        command.spawn().map_err(|error| {
            NightingaleError::Other(format!("failed to start plugin {}: {error}", manifest.id))
        })?
    };

    let mut child = child;
    let Some(stdin) = child.stdin.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(NightingaleError::Other(
            "plugin process has no stdin pipe".into(),
        ));
    };
    let Some(stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return Err(NightingaleError::Other(
            "plugin process has no stdout pipe".into(),
        ));
    };
    let stderr = child.stderr.take();

    Ok(SpawnedProcess {
        child,
        stdin,
        stdout,
        stderr,
    })
}

pub(crate) fn drain_stderr(stderr: ChildStderr, plugin_id: String) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        loop {
            match read_bounded_line(&mut reader, 16 * 1024) {
                Ok(Some(line)) => {
                    let text = String::from_utf8_lossy(&line);
                    let trimmed = text.trim_end();
                    if !trimmed.is_empty() {
                        info!("[plugin {plugin_id} stderr] {trimmed}");
                    }
                }
                Ok(None) | Err(_) => return,
            }
        }
    });
}

pub(crate) fn read_bounded_line<R: BufRead>(
    reader: &mut R,
    max_bytes: usize,
) -> io::Result<Option<Vec<u8>>> {
    let mut output = Vec::new();
    loop {
        let (chunk, consumed) = {
            let available = reader.fill_buf()?;
            if available.is_empty() {
                return Ok((!output.is_empty()).then_some(output));
            }
            match available.iter().position(|&byte| byte == b'\n') {
                Some(index) => (available[..index].to_vec(), index + 1),
                None => (available.to_vec(), available.len()),
            }
        };
        if output.len().saturating_add(chunk.len()) > max_bytes {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "plugin message exceeds size limit",
            ));
        }
        output.extend_from_slice(&chunk);
        reader.consume(consumed);
        if consumed > chunk.len() {
            return Ok(Some(output));
        }
    }
}
