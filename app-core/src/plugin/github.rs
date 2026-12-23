use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

use crate::error::NightingaleError;
use crate::vendor::silent_command;

const MAX_ARCHIVE_BYTES: u64 = 128 * 1024 * 1024;
const MAX_ERROR_CHARS: usize = 512;

struct GithubRepo {
    owner: String,
    repo: String,
    branch: Option<String>,
    subpath: Vec<String>,
}

fn valid_segment(value: &str) -> bool {
    !value.is_empty()
        && value != "."
        && value != ".."
        && !value
            .chars()
            .any(|ch| ch.is_control() || matches!(ch, '/' | '\\'))
}

fn validate_repo_segment(value: &str) -> bool {
    valid_segment(value)
        && value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
}

fn parse_segment(segment: &str) -> Result<String, NightingaleError> {
    let decoded = urlencoding::decode(segment)
        .map_err(|_| NightingaleError::Other("invalid GitHub link encoding".into()))?
        .into_owned();
    if !valid_segment(&decoded) {
        return Err(NightingaleError::Other(
            "GitHub link contains an unsafe path".into(),
        ));
    }
    Ok(decoded)
}

fn parse_github_url(input: &str) -> Result<GithubRepo, NightingaleError> {
    let parsed = url::Url::parse(input)
        .map_err(|_| NightingaleError::Other("invalid GitHub link".into()))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(NightingaleError::Other(
            "GitHub link must use http or https".into(),
        ));
    }
    let host = parsed.host_str().unwrap_or_default();
    if !host.eq_ignore_ascii_case("github.com") && !host.eq_ignore_ascii_case("www.github.com") {
        return Err(NightingaleError::Other(
            "only GitHub repository links are supported".into(),
        ));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(NightingaleError::Other(
            "GitHub link cannot contain credentials".into(),
        ));
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(NightingaleError::Other(
            "GitHub link cannot contain a query or fragment".into(),
        ));
    }
    let segments: Vec<&str> = parsed
        .path_segments()
        .map(|segments| segments.filter(|segment| !segment.is_empty()).collect())
        .unwrap_or_default();
    if segments.len() < 2 {
        return Err(NightingaleError::Other(
            "GitHub link must point to a repository".into(),
        ));
    }
    let owner = parse_segment(segments[0])?;
    let repo = parse_segment(segments[1])?
        .trim_end_matches(".git")
        .to_string();
    if !validate_repo_segment(&owner) || !validate_repo_segment(&repo) {
        return Err(NightingaleError::Other(
            "GitHub repository name is invalid".into(),
        ));
    }
    if segments.len() == 2 {
        return Ok(GithubRepo {
            owner,
            repo,
            branch: None,
            subpath: Vec::new(),
        });
    }
    if segments[2] != "tree" || segments.len() < 4 {
        return Err(NightingaleError::Other(
            "GitHub link must point to a repository or a folder inside it".into(),
        ));
    }
    let branch = parse_segment(segments[3])?;
    let mut subpath = Vec::new();
    for segment in &segments[4..] {
        subpath.push(parse_segment(segment)?);
    }
    Ok(GithubRepo {
        owner,
        repo,
        branch: Some(branch),
        subpath,
    })
}

fn archive_url(repo: &GithubRepo) -> String {
    match repo.branch.as_deref() {
        Some(branch) => format!(
            "https://github.com/{}/{}/archive/refs/heads/{}.tar.gz",
            repo.owner,
            repo.repo,
            urlencoding::encode(branch)
        ),
        None => format!(
            "https://github.com/{}/{}/archive/HEAD.tar.gz",
            repo.owner, repo.repo
        ),
    }
}

fn download_archive(url: &str, dest: &Path) -> Result<(), NightingaleError> {
    let response = ureq::get(url).call().map_err(|error| {
        NightingaleError::Other(format!("failed downloading GitHub plugin: {error}"))
    })?;
    let mut body = response.into_body();
    let mut reader = body.as_reader();
    let mut file = File::create(dest).map_err(|error| {
        NightingaleError::Other(format!("failed creating plugin archive: {error}"))
    })?;
    let mut total = 0u64;
    let mut buffer = [0u8; 8192];
    loop {
        let read = reader.read(&mut buffer).map_err(|error| {
            NightingaleError::Other(format!("failed downloading GitHub plugin: {error}"))
        })?;
        if read == 0 {
            break;
        }
        total = total.saturating_add(read as u64);
        if total > MAX_ARCHIVE_BYTES {
            return Err(NightingaleError::Other(
                "GitHub plugin archive is too large".into(),
            ));
        }
        file.write_all(&buffer[..read]).map_err(|error| {
            NightingaleError::Other(format!("failed writing plugin archive: {error}"))
        })?;
    }
    Ok(())
}

fn truncate_error(stderr: &str) -> String {
    stderr.trim().chars().take(MAX_ERROR_CHARS).collect()
}

fn validate_archive_entries(archive: &Path) -> Result<(), NightingaleError> {
    let output = silent_command("tar")
        .args(["-tzf"])
        .arg(archive)
        .output()
        .map_err(|error| {
            NightingaleError::Other(format!("failed inspecting plugin archive: {error}"))
        })?;
    if !output.status.success() {
        return Err(NightingaleError::Other(format!(
            "failed inspecting plugin archive: {}",
            truncate_error(&String::from_utf8_lossy(&output.stderr))
        )));
    }
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let entry = Path::new(line);
        if entry.is_absolute()
            || entry.components().any(|component| {
                matches!(
                    component,
                    Component::ParentDir | Component::RootDir | Component::Prefix(_)
                )
            })
        {
            return Err(NightingaleError::Other(
                "plugin archive contains unsafe paths".into(),
            ));
        }
    }
    Ok(())
}

fn extract_archive(archive: &Path, dest: &Path) -> Result<(), NightingaleError> {
    validate_archive_entries(archive)?;
    let output = silent_command("tar")
        .args(["-xmzf"])
        .arg(archive)
        .arg("-C")
        .arg(dest)
        .output()
        .map_err(|error| {
            NightingaleError::Other(format!("failed extracting plugin archive: {error}"))
        })?;
    if !output.status.success() {
        return Err(NightingaleError::Other(format!(
            "failed extracting plugin archive: {}",
            truncate_error(&String::from_utf8_lossy(&output.stderr))
        )));
    }
    Ok(())
}

fn top_level_dir(extract: &Path) -> PathBuf {
    let mut directories = fs::read_dir(extract)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|file_type| file_type.is_dir()))
        .map(|entry| entry.path())
        .collect::<Vec<_>>();
    if directories.len() == 1
        && let Some(directory) = directories.pop()
    {
        return directory;
    }
    extract.to_path_buf()
}

fn find_manifest_dir(root: &Path, depth: usize) -> Option<PathBuf> {
    if root.join("plugin.json").is_file() {
        return Some(root.to_path_buf());
    }
    if depth == 0 {
        return None;
    }
    let entries = fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_dir() {
            continue;
        }
        if let Some(found) = find_manifest_dir(&entry.path(), depth - 1) {
            return Some(found);
        }
    }
    None
}

fn cleanup_temp_after<T>(
    temp: &Path,
    result: Result<T, NightingaleError>,
) -> Result<T, NightingaleError> {
    let _ = fs::remove_dir_all(temp);
    result
}

pub(crate) fn with_github_plugin<T>(
    url: &str,
    plugins_root: &Path,
    handler: impl FnOnce(&Path) -> Result<T, NightingaleError>,
) -> Result<T, NightingaleError> {
    let repo = parse_github_url(url)?;
    let temp = plugins_root.join(format!(".import-{:016x}", rand::random::<u64>()));
    fs::create_dir_all(&temp).map_err(|error| {
        NightingaleError::Other(format!("failed creating plugin import folder: {error}"))
    })?;
    let result = (|| {
        let archive = temp.join("plugin.tar.gz");
        download_archive(&archive_url(&repo), &archive)?;
        let extract = temp.join("extract");
        fs::create_dir_all(&extract).map_err(|error| {
            NightingaleError::Other(format!("failed creating plugin extract folder: {error}"))
        })?;
        extract_archive(&archive, &extract)?;
        let top = top_level_dir(&extract);
        let mut candidate = top.clone();
        for segment in &repo.subpath {
            candidate.push(segment);
        }
        if candidate.join("plugin.json").is_file() {
            return handler(&candidate);
        }
        if repo.subpath.is_empty()
            && let Some(found) = find_manifest_dir(&top, 2)
        {
            return handler(&found);
        }
        Err(NightingaleError::Other(
            "plugin.json not found in GitHub repository".into(),
        ))
    })();
    cleanup_temp_after(&temp, result)
}
