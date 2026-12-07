use std::{
    io::Write,
    sync::{Arc, Mutex},
};

use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

#[derive(Clone)]
struct LogFileWriter(Arc<Mutex<std::fs::File>>);

impl Write for LogFileWriter {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let mut file = self
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        file.write(buf)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .flush()
    }
}

fn open_log_file() -> Option<LogFileWriter> {
    let log_dir = app_core::default_nightingale_dir();
    let _ = std::fs::create_dir_all(&log_dir);
    let file = std::fs::File::create(log_dir.join("nightingale.log")).ok()?;
    let writer = LogFileWriter(Arc::new(Mutex::new(file)));
    let _ = writeln!(
        writer
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner),
        "--- Nightingale log started ---"
    );

    Some(writer)
}

pub(crate) fn init() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,app_core=debug,client_lib=debug"));
    let registry = tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer());

    match open_log_file() {
        Some(writer) => {
            let _ = registry
                .with(
                    fmt::layer()
                        .with_target(true)
                        .with_ansi(false)
                        .with_writer(move || writer.clone()),
                )
                .try_init();
        }
        None => {
            let _ = registry.try_init();
        }
    }
}
