use axum::{
    extract::{Request, State},
    http::{header, HeaderValue, StatusCode},
    middleware::Next,
    response::Response,
};

use crate::state::AppState;

/// Cookie the phone receives after a valid `?t=` link, so assets, XHR, and the
/// WebSocket handshake are authorised without repeating the token in URLs.
pub(crate) const COOKIE: &str = "nightingale_remote";

/// Commands the phone surface may dispatch. Everything else in `app-api` stays
/// host-only: the desktop adapter mounts this router without `/api/cmd` for any
/// other command, and the self-hosted server rejects them outright here.
pub(crate) const REMOTE_COMMANDS: &[&str] = &[
    "load_playback_queue",
    "add_playback_queue_entry",
    "move_playback_queue_entry",
    "remove_playback_queue_entry",
    "clear_playback_queue",
    "load_songs",
    "load_profiles",
    "load_interface_language",
    "load_remote_microphones",
    "load_playback_status",
    "load_playback_progress",
    "load_playback_options",
    "request_playback_command",
    "request_playback_control",
    "request_queue_playback",
];

/// Branding the browser fetches on its own, often before the pairing cookie
/// exists (tab icon, iOS home-screen icon). They carry no data, so they stay
/// public instead of rendering the phone link iconless.
const PUBLIC_PATHS: &[&str] = &["/favicon.png", "/favicon.ico", "/apple-touch-icon.png"];

pub(crate) async fn require_token(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    if PUBLIC_PATHS.contains(&request.uri().path()) {
        return next.run(request).await;
    }

    let token = state.remote_token();
    let from_query = query_token(request.uri().query()).map(str::to_owned);
    // A link's own token wins: the cookie may be left over from an earlier
    // pairing, and a phone that scans a fresh QR code means the new one.
    let presented = from_query
        .as_deref()
        .or_else(|| header_token(request.headers()))
        .or_else(|| cookie_token(request.headers()));

    if token.is_empty() || !presented.is_some_and(|value| constant_time_eq(value, &token)) {
        return Response::builder()
            .status(StatusCode::UNAUTHORIZED)
            .body("remote link is not valid".into())
            .unwrap_or_default();
    }

    let secure = request.headers().get("x-forwarded-proto").and_then(|v| v.to_str().ok()) == Some("https");
    let mut response = if from_query.is_some() && request.uri().path() == "/q" {
        use axum::response::IntoResponse;
        axum::response::Redirect::to("/q").into_response()
    } else {
        next.run(request).await
    };
    response.headers_mut().insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));

    if from_query.is_some() {
        if let Ok(value) =
            HeaderValue::from_str(&format!("{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200{}", if secure { "; Secure" } else { "" }))
        {
            response.headers_mut().append(header::SET_COOKIE, value);
        }
    }

    response
}

fn header_token(headers: &header::HeaderMap) -> Option<&str> {
    headers
        .get("x-nightingale-token")
        .and_then(|value| value.to_str().ok())
}

fn cookie_token(headers: &header::HeaderMap) -> Option<&str> {
    headers
        .get(header::COOKIE)
        .and_then(|value| value.to_str().ok())?
        .split(';')
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, _)| *name == COOKIE)
        .map(|(_, value)| value)
}

fn query_token(query: Option<&str>) -> Option<&str> {
    query?
        .split('&')
        .filter_map(|pair| pair.split_once('='))
        .find(|(name, _)| *name == "t")
        .map(|(_, value)| value)
}

fn constant_time_eq(left: &str, right: &str) -> bool {
    let (left, right) = (left.as_bytes(), right.as_bytes());
    if left.len() != right.len() {
        return false;
    }

    left.iter()
        .zip(right)
        .fold(0_u8, |acc, (a, b)| acc | (a ^ b))
        == 0
}
