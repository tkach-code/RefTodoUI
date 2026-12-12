use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ErrorKind {
    Validation,
    NotFound,
    RateLimited,
    Unauthorized,
    Unavailable,
    Bug,
}

impl ErrorKind {
    pub fn from_status(status: u16) -> Self {
        match status {
            422 => ErrorKind::Validation,
            404 => ErrorKind::NotFound,
            429 => ErrorKind::RateLimited,
            401 => ErrorKind::Unauthorized,
            0 | 502 | 503 | 504 => ErrorKind::Unavailable,
            _ => ErrorKind::Bug,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ApiError {

    pub status: u16,
    pub kind: ErrorKind,
    pub detail: String,

    pub field_errors: BTreeMap<String, String>,

    pub retry_after: Option<u32>,
    pub request_id: String,
}

#[derive(Deserialize, Default)]
struct Problem {
    #[serde(default)]
    detail: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    errors: BTreeMap<String, Vec<String>>,
}

impl ApiError {

    pub fn from_response(status: u16, body: &str, retry_after: Option<&str>, request_id: String) -> Self {
        let problem: Problem = serde_json::from_str(body).unwrap_or_default();
        let field_errors = problem
            .errors
            .into_iter()
            .filter_map(|(key, messages)| messages.into_iter().next().map(|message| (key, message)))
            .collect();
        Self {
            status,
            kind: ErrorKind::from_status(status),
            detail: problem
                .detail
                .or(problem.title)
                .unwrap_or_else(|| format!("HTTP {status}")),
            field_errors,
            retry_after: retry_after.and_then(parse_retry_after),
            request_id,
        }
    }

    pub fn network(detail: impl Into<String>, request_id: String) -> Self {
        Self {
            status: 0,
            kind: ErrorKind::Unavailable,
            detail: detail.into(),
            field_errors: BTreeMap::new(),
            retry_after: None,
            request_id,
        }
    }

    pub fn unreadable(status: u16, detail: impl Into<String>, request_id: String) -> Self {
        Self {
            kind: ErrorKind::Bug,
            status,
            ..Self::network(detail, request_id)
        }
    }
}

pub fn parse_retry_after(value: &str) -> Option<u32> {
    value.trim().parse::<u32>().ok()
}

pub fn error_message(error: &ApiError) -> String {
    match error.kind {
        ErrorKind::Validation => "Some fields need attention.".into(),
        ErrorKind::NotFound => "This todo item no longer exists.".into(),
        ErrorKind::RateLimited => match error.retry_after {
            Some(1) => "Too many requests. Try again in 1 second.".into(),
            Some(seconds) => format!("Too many requests. Try again in {seconds} seconds."),
            None => "Too many requests. Try again in a moment.".into(),
        },
        ErrorKind::Unauthorized => "The API key is missing or invalid. Check the BFF configuration.".into(),
        ErrorKind::Unavailable => {
            "The notebook can't be reached right now. Check your connection, then try again.".into()
        }
        ErrorKind::Bug => "Something went wrong.".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error(status: u16, body: &str) -> ApiError {
        ApiError::from_response(status, body, None, "req-1".into())
    }

    #[test]
    fn kind_follows_the_status() {
        let cases = [
            (422, ErrorKind::Validation),
            (404, ErrorKind::NotFound),
            (429, ErrorKind::RateLimited),
            (401, ErrorKind::Unauthorized),
            (502, ErrorKind::Unavailable),
            (503, ErrorKind::Unavailable),
            (400, ErrorKind::Bug),
            (415, ErrorKind::Bug),
            (500, ErrorKind::Bug),
        ];
        for (status, kind) in cases {
            assert_eq!(error(status, "").kind, kind, "{status}");
        }
    }

    #[test]
    fn reads_problem_details_with_field_errors() {
        let body = r#"{"type":"https://todo.example/problems/validation","title":"Unprocessable Content",
            "status":422,"detail":"The request body has invalid fields.","instance":"/api/v1/todos",
            "errors":{"dueDate":["must be a valid date"],"title":["must not be empty"]}}"#;
        let e = error(422, body);
        assert_eq!(e.detail, "The request body has invalid fields.");
        assert_eq!(
            e.field_errors.get("title").map(String::as_str),
            Some("must not be empty")
        );
        assert_eq!(e.field_errors.len(), 2);
        assert_eq!(e.request_id, "req-1");
    }

    #[test]
    fn a_body_that_is_not_problem_details_still_gives_an_error() {
        let e = error(503, "<html>bad gateway</html>");
        assert_eq!(e.kind, ErrorKind::Unavailable);
        assert_eq!(e.detail, "HTTP 503");
    }

    #[test]
    fn retry_after_seconds() {
        assert_eq!(parse_retry_after("30"), Some(30));
        assert_eq!(parse_retry_after(" 5 "), Some(5));
        assert_eq!(parse_retry_after("-1"), None);
        assert_eq!(parse_retry_after("soon"), None);
        let e = ApiError::from_response(429, "{}", Some("12"), "r".into());
        assert_eq!(e.retry_after, Some(12));
        assert_eq!(error_message(&e), "Too many requests. Try again in 12 seconds.");
    }

    #[test]
    fn network_failure_is_unavailable_with_status_0() {
        let e = ApiError::network("Failed to fetch", "r".into());
        assert_eq!((e.status, e.kind), (0, ErrorKind::Unavailable));
    }

    #[test]
    fn messages_match_the_design() {
        assert_eq!(error_message(&error(404, "")), "This todo item no longer exists.");
        assert_eq!(
            error_message(&error(401, "")),
            "The API key is missing or invalid. Check the BFF configuration."
        );
        assert_eq!(error_message(&error(500, "")), "Something went wrong.");
    }
}
