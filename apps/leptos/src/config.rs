pub const DEFAULT_BFF_URL: &str = "http://localhost:3000";

pub fn check_bff_url(value: &str) -> Result<String, String> {
    let value = value.trim();
    let rest = value
        .strip_prefix("http://")
        .or_else(|| value.strip_prefix("https://"))
        .ok_or_else(|| format!("TODO_BFF_URL must be an http:// or https:// URL, not \"{value}\"."))?;
    let host = rest.split('/').next().unwrap_or_default();
    if host.is_empty() || host.starts_with(':') || rest.contains(['?', '#', ' ']) {
        return Err(format!("TODO_BFF_URL is not a valid URL: \"{value}\"."));
    }
    Ok(value.trim_end_matches('/').to_owned())
}

#[cfg(target_arch = "wasm32")]
pub fn bff_url() -> Result<String, String> {
    use wasm_bindgen::JsValue;
    let from_page = web_sys::window()
        .and_then(|window| js_sys::Reflect::get(&window, &JsValue::from_str("__CONFIG__")).ok())
        .filter(|config| config.is_object())
        .and_then(|config| js_sys::Reflect::get(&config, &JsValue::from_str("TODO_BFF_URL")).ok())
        .and_then(|value| value.as_string());
    let value = from_page.unwrap_or_else(|| option_env!("TODO_BFF_URL").unwrap_or(DEFAULT_BFF_URL).to_owned());
    check_bff_url(&value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_http_and_https_urls() {
        assert_eq!(check_bff_url("http://localhost:3000").unwrap(), "http://localhost:3000");
        assert_eq!(
            check_bff_url(" https://bff.example/base/ ").unwrap(),
            "https://bff.example/base"
        );
    }

    #[test]
    fn refuses_anything_else() {
        for bad in [
            "",
            "localhost:3000",
            "ftp://x",
            "http://",
            "http://:3000",
            "http://x?y=1",
            "bff",
        ] {
            assert!(check_bff_url(bad).is_err(), "{bad}");
        }
    }
}
