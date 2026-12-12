use leptos::prelude::*;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::HtmlElement;

use crate::domain::CalendarDate;
use crate::domain::dates::shows_year;

pub fn focus_later(selector: &str) {
    let selector = selector.to_owned();
    request_animation_frame(move || {
        focus_now(&selector);
    });
}

pub fn focus_now(selector: &str) -> bool {
    match document()
        .query_selector(selector)
        .ok()
        .flatten()
        .and_then(|e| e.dyn_into::<HtmlElement>().ok())
    {
        Some(element) => {
            let _ = element.focus();
            true
        }
        None => false,
    }
}

pub fn is_narrow() -> bool {
    window()
        .match_media("(max-width: 767px)")
        .ok()
        .flatten()
        .is_some_and(|query| query.matches())
}

pub fn format_due_date(due: &str, today: CalendarDate) -> String {
    let Some(date) = CalendarDate::parse(due) else {
        return due.to_owned();
    };
    let options = js_sys::Object::new();
    let set = |key: &str, value: &str| {
        let _ = js_sys::Reflect::set(&options, &JsValue::from_str(key), &JsValue::from_str(value));
    };
    set("day", "numeric");
    set("month", "short");
    if shows_year(date, today) {
        set("year", "numeric");
    }
    let format = js_sys::Intl::DateTimeFormat::new(&js_sys::Array::new(), &options);
    let local = js_sys::Date::new_with_year_month_day(date.year as u32, date.month as i32 - 1, date.day as i32);
    format
        .format()
        .call1(&format, &local)
        .ok()
        .and_then(|text| text.as_string())
        .unwrap_or_else(|| due.to_owned())
}
