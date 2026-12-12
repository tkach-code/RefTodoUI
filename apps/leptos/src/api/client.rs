use std::sync::Arc;

use serde::de::DeserializeOwned;
use serde_json::{Map, Value};
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;
use web_sys::{Headers, RequestInit, Response};

use super::error::{ApiError, parse_retry_after};
use super::types::{Meta, ViewPage, ViewQuery};
use crate::domain::TodoItem;
use crate::routes::encode_segment;

pub type ApiResult<T> = Result<(T, Meta), ApiError>;

#[derive(Clone, Debug)]
pub struct BffClient {
    base_url: Arc<str>,
}

impl BffClient {
    pub fn new(base_url: &str) -> Self {
        Self {
            base_url: base_url.into(),
        }
    }

    pub async fn get_view(&self, query: &ViewQuery) -> ApiResult<ViewPage> {
        self.json("GET", &format!("/bff/todos?{}", query.to_query_string()), None)
            .await
    }

    pub async fn get_item(&self, id: &str) -> ApiResult<TodoItem> {
        self.json("GET", &item_path(id), None).await
    }

    pub async fn create_item(&self, body: &Value) -> ApiResult<TodoItem> {
        self.json("POST", "/api/v1/todos", Some(("application/json", body.to_string())))
            .await
    }

    pub async fn patch_item(&self, id: &str, patch: &Map<String, Value>) -> ApiResult<TodoItem> {
        let body = Value::Object(patch.clone()).to_string();
        self.json("PATCH", &item_path(id), Some(("application/merge-patch+json", body)))
            .await
    }

    pub async fn delete_item(&self, id: &str) -> ApiResult<()> {
        let (_, _, meta) = self.send("DELETE", &item_path(id), None).await?;
        Ok(((), meta))
    }

    async fn json<T: DeserializeOwned>(&self, method: &str, path: &str, body: Option<(&str, String)>) -> ApiResult<T> {
        let (status, text, meta) = self.send(method, path, body).await?;
        match serde_json::from_str(&text) {
            Ok(value) => Ok((value, meta)),
            Err(error) => Err(ApiError::unreadable(
                status,
                format!("Unreadable response: {error}"),
                meta.request_id,
            )),
        }
    }

    async fn send(
        &self,
        method: &str,
        path: &str,
        body: Option<(&str, String)>,
    ) -> Result<(u16, String, Meta), ApiError> {
        let request_id = new_request_id();
        let network = |error: JsValue| {
            let detail = error
                .dyn_ref::<js_sys::Error>()
                .map(|e| String::from(e.message()))
                .unwrap_or_else(|| "The request failed.".to_owned());
            ApiError::network(detail, request_id.clone())
        };

        let headers = Headers::new().map_err(network)?;
        headers.append("Accept", "application/json").map_err(network)?;
        headers.append("X-Request-Id", &request_id).map_err(network)?;
        let init = RequestInit::new();
        init.set_method(method);
        if let Some((content_type, text)) = &body {
            headers.append("Content-Type", content_type).map_err(network)?;
            init.set_body(&JsValue::from_str(text));
        }
        init.set_headers(&headers);

        let window = web_sys::window().ok_or_else(|| ApiError::network("No window.", request_id.clone()))?;
        let url = format!("{}{path}", self.base_url);
        let response: Response = JsFuture::from(window.fetch_with_str_and_init(&url, &init))
            .await
            .map_err(network)?
            .unchecked_into();
        let text = match response.text() {
            Ok(promise) => JsFuture::from(promise)
                .await
                .ok()
                .and_then(|v| v.as_string())
                .unwrap_or_default(),
            Err(_) => String::new(),
        };

        let header = |name: &str| response.headers().get(name).ok().flatten();
        let meta = Meta {
            backend: header("X-Backend").filter(|b| !b.is_empty()),
            request_id: header("X-Request-Id").unwrap_or_else(|| request_id.clone()),
        };
        let status = response.status();
        if response.ok() {
            return Ok((status, text, meta));
        }
        let retry_after = header("Retry-After").map(|value| match parse_retry_after(&value) {
            Some(seconds) => seconds.to_string(),
            None => http_date_to_seconds(&value).map(|s| s.to_string()).unwrap_or_default(),
        });
        Err(ApiError::from_response(
            status,
            &text,
            retry_after.as_deref(),
            meta.request_id,
        ))
    }
}

fn item_path(id: &str) -> String {
    format!("/api/v1/todos/{}", encode_segment(id))
}

fn http_date_to_seconds(value: &str) -> Option<u32> {
    let at = js_sys::Date::parse(value);
    if at.is_nan() {
        return None;
    }
    Some(((at - js_sys::Date::now()) / 1000.0).ceil().max(0.0) as u32)
}

fn new_request_id() -> String {
    let mut bytes = [0u8; 16];
    for byte in &mut bytes {
        *byte = (js_sys::Math::random() * 256.0) as u8;
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    format!(
        "{}-{}-{}-{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..32]
    )
}
