use std::net::SocketAddr;
use std::sync::Arc;

use clap::Parser;
use server::{AppState, EventBus};

mod logging;

#[derive(Debug, Parser)]
#[command(name = "server", about = "Nightingale self-hosted web server.")]
struct Args {
    /// Address to bind the HTTP/WS listener to. Non-loopback listeners require
    /// an explicit opt-in because the management API is not authenticated.
    #[arg(long, env = "NIGHTINGALE_BIND", default_value = "127.0.0.1:8080")]
    bind: SocketAddr,

    /// Explicitly allow an unauthenticated non-loopback listener. Only use
    /// behind an access-controlled proxy or on an isolated network.
    #[arg(long, env = "NIGHTINGALE_ALLOW_UNAUTHENTICATED_NETWORK")]
    allow_unauthenticated_network: bool,

    /// Override the data folder. Equivalent to `NIGHTINGALE_DATA_PATH=...`.
    #[arg(long, env = "NIGHTINGALE_DATA_PATH")]
    data: Option<String>,

    /// Pin the library to a folder at this server-visible path. Equivalent to
    /// `NIGHTINGALE_LIBRARY_PATH=...`. When set, Nightingale configures a folder
    /// library source pointing here on startup, so the music folder never has to
    /// be picked in the browser (ideal for Docker / headless installs).
    #[arg(long, env = "NIGHTINGALE_LIBRARY_PATH")]
    library: Option<String>,

    /// Base URL phones should use for the queue QR, e.g.
    /// `http://192.168.1.10:8080`. Equivalent to `NIGHTINGALE_REMOTE_URL=...`.
    /// Overrides LAN address detection, which cannot see a container port
    /// mapping or a proxy forwarding to a loopback bind.
    #[arg(long, env = "NIGHTINGALE_REMOTE_URL")]
    remote_url: Option<String>,
}

#[tokio::main(flavor = "multi_thread")]
async fn main() -> Result<(), String> {
    let args = Args::parse();
    if !args.bind.ip().is_loopback() && !args.allow_unauthenticated_network {
        return Err("Refusing unauthenticated non-loopback listener; configure an access-controlled proxy or explicitly opt in with --allow-unauthenticated-network".into());
    }
    let data = args
        .data
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty());
    let library = args
        .library
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty());

    if let Some(data) = data {
        app_core::set_default_data_path(data.into())?;
    }

    let _ = dotenvy_quiet();

    logging::init();

    if let Err(e) = app_core::startup() {
        tracing::error!("startup failed: {e}");
        std::process::exit(1);
    }

    if let Some(library) = library {
        pin_folder_library(library);
    }

    let events = Arc::new(EventBus::new());
    let commands = app_api::CommandState::new(events.clone());
    let state = AppState::new(
        commands,
        events,
        app_core::RemoteControl::load(),
        server::RemoteAddress::new(args.bind, args.remote_url.clone()),
        data.is_some(),
        library.is_some(),
    );

    let app = server::router(state);

    let listener = match tokio::net::TcpListener::bind(args.bind).await {
        Ok(l) => l,
        Err(e) => {
            tracing::error!("failed to bind {}: {e}", args.bind);
            std::process::exit(1);
        }
    };

    tracing::info!(addr = %args.bind, "Nightingale self-hosted server listening");

    let server =
        axum::serve(listener, app.into_make_service()).with_graceful_shutdown(shutdown_signal());

    if let Err(e) = server.await {
        tracing::error!("server error: {e}");
    }

    tracing::info!("shutting down analyzer / vendor processes");
    app_core::shutdown_server();
    Ok(())
}

/// Force the library source to a folder at `path`, declaratively. Running with
/// `NIGHTINGALE_LIBRARY_PATH` set means the operator owns the library choice, so
/// this overrides whatever was previously configured (including a remote source)
/// and kicks off a scan. It no-ops when the folder source is already pinned here
/// to avoid a needless rescan on every restart.
fn pin_folder_library(path: &str) {
    use app_core::{AppConfig, LibrarySource, LibrarySourceEntry};

    let desired = LibrarySource::Folder {
        path: std::path::PathBuf::from(path),
    };
    let desired_entry = LibrarySourceEntry::new(desired.clone());

    let config = AppConfig::load();
    if config.library_sources.len() == 1 && config.library_sources[0] == desired_entry {
        tracing::info!(path, "library already pinned to folder; not rescanning");
        return;
    }

    if let Err(error) = app_core::replace_library_sources(vec![desired]) {
        tracing::warn!(path, %error, "failed to pin library folder");
        return;
    }

    tracing::info!(
        path,
        "pinned library to folder from NIGHTINGALE_LIBRARY_PATH"
    );
}

fn dotenvy_quiet() -> std::io::Result<()> {
    match dotenvy::dotenv() {
        Ok(_) => Ok(()),
        Err(dotenvy::Error::Io(e)) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(std::io::Error::other(e.to_string())),
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(e) = tokio::signal::ctrl_c().await {
            tracing::warn!("ctrl_c install failed: {e}");
        }
    };

    #[cfg(unix)]
    let term = async {
        let mut s = match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            Ok(s) => s,
            Err(e) => {
                tracing::warn!("SIGTERM listener failed: {e}");
                return;
            }
        };
        s.recv().await;
    };

    #[cfg(not(unix))]
    let term = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = term => {},
    }
}
