use axum::{
    extract::{Request, State},
    http::{header, HeaderValue, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
};
use base64::{engine::general_purpose::STANDARD, Engine};
use tower::ServiceExt;

use crate::AppState;

pub fn configured() -> bool {
    std::env::var("NIGHTINGALE_ADMIN_PASSWORD")
        .is_ok_and(|password| password.len() >= 16)
}

fn authorized(headers: &header::HeaderMap) -> bool {
    let Ok(password) = std::env::var("NIGHTINGALE_ADMIN_PASSWORD") else {
        return false;
    };
    if password.len() < 16 {
        return false;
    }
    let Some(encoded) = headers.get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Basic ")) else {
        return false;
    };
    let Ok(decoded) = STANDARD.decode(encoded) else {
        return false;
    };
    let expected = format!("admin:{password}");
    decoded.len() == expected.len()
        && decoded.iter().zip(expected.as_bytes()).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0
}

pub(crate) async fn require_admin(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Response {
    // An explicit pairing link always enters the restricted guest surface.
    let pairing_link = request.uri().path() == "/q"
        && request.uri().query().is_some_and(|q| q.split('&').any(|p| p.starts_with("t=")));
    if !pairing_link && authorized(request.headers()) {
        let mut response = next.run(request).await;
        response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
        return response;
    }

    // Guest requests are dispatched through the existing token middleware and
    // restricted command/media handlers, never the administrator handlers.
    if pairing_link || request.headers().contains_key("x-nightingale-token")
        || request.headers().get(header::COOKIE).and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.split(';').any(|p| p.trim().starts_with("nightingale_remote="))) {
        return match crate::remote_router(state).oneshot(request).await {
            Ok(response) => response,
            Err(error) => match error {},
        };
    }

    let mut response = (StatusCode::UNAUTHORIZED, "Administrator authentication required").into_response();
    response.headers_mut().insert(header::WWW_AUTHENTICATE, HeaderValue::from_static("Basic realm=\"Nightingale\", charset=\"UTF-8\""));
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
