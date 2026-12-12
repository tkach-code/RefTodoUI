use leptos::ev;
use leptos::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{HtmlAnchorElement, MouseEvent};

use super::Ctx;
use crate::domain::dates::local_today;
use crate::routes::{ItemRef, NotebookState, Route};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Pending {

    Navigate { url: String, replace: bool, from_pop: bool },

    Toggle(String),
}

fn location() -> (String, String) {
    let location = window().location();
    (
        location.pathname().unwrap_or_default(),
        location.search().unwrap_or_default(),
    )
}

fn split(url: &str) -> (&str, &str) {
    url.split_once('?').unwrap_or((url, ""))
}

fn current_url() -> String {
    let (path, search) = location();
    format!("{path}{search}")
}

pub fn current_route() -> Route {
    let (path, search) = location();
    Route::parse(&path, &search)
}

fn history_write(url: &str, replace: bool) {
    let history = window().history().expect("history");
    let state = wasm_bindgen::JsValue::NULL;
    let _ = if replace {
        history.replace_state_with_url(&state, "", Some(url))
    } else {
        history.push_state_with_url(&state, "", Some(url))
    };
}

fn sync_from_location(ctx: Ctx) {
    let route = current_route();
    if let Some(canonical) = route.canonical_url()
        && canonical != current_url()
    {
        history_write(&canonical, true);
    }
    ctx.route.set(route);
}

fn item_of(route: &Route) -> Option<ItemRef> {
    match route {
        Route::Notebook(state) => state.item.clone(),
        _ => None,
    }
}

fn leaves_dirty_draft(ctx: Ctx, url: &str) -> bool {
    let (path, search) = split(url);
    let target = Route::parse(path, search);
    ctx.editor
        .with_untracked(|editor| editor.is_dirty() && item_of(&target).as_ref() != editor.target())
}

pub fn navigate(ctx: Ctx, url: &str, replace: bool) {
    if leaves_dirty_draft(ctx, url) {
        ctx.pending.set(Some(Pending::Navigate {
            url: url.to_owned(),
            replace,
            from_pop: false,
        }));
    } else {
        go(ctx, url, replace);
    }
}

pub fn go(ctx: Ctx, url: &str, replace: bool) {
    history_write(url, replace || url == current_url());
    sync_from_location(ctx);
}

pub fn proceed(ctx: Ctx, url: &str, replace: bool, from_pop: bool) {
    if from_pop {

        ctx.allow_next_pop.set_value(true);
        let _ = window().history().map(|history| history.back());
    } else {
        go(ctx, url, replace);
    }
}

pub fn notebook_state(ctx: Ctx) -> Option<NotebookState> {
    match ctx.route.get_untracked() {
        Route::Notebook(state) => Some(state),
        _ => None,
    }
}

pub fn install(ctx: Ctx) {
    sync_from_location(ctx);

    window_event_listener(ev::click, move |event: MouseEvent| {
        if event.default_prevented()
            || event.button() != 0
            || event.meta_key()
            || event.ctrl_key()
            || event.shift_key()
            || event.alt_key()
        {
            return;
        }
        let Some(anchor) = event
            .target()
            .and_then(|target| target.dyn_into::<web_sys::Element>().ok())
            .and_then(|element| element.closest("a[href]").ok().flatten())
            .and_then(|element| element.dyn_into::<HtmlAnchorElement>().ok())
        else {
            return;
        };
        let own_origin = window().location().origin().unwrap_or_default();
        if anchor.origin() != own_origin || !anchor.target().is_empty() || anchor.has_attribute("download") {
            return;
        }
        event.prevent_default();
        navigate(ctx, &format!("{}{}", anchor.pathname(), anchor.search()), false);
    });

    window_event_listener(ev::popstate, move |_| {
        if ctx.allow_next_pop.get_value() {
            ctx.allow_next_pop.set_value(false);
            sync_from_location(ctx);
            return;
        }
        let target = current_url();
        if leaves_dirty_draft(ctx, &target) {
            let shown = ctx
                .route
                .get_untracked()
                .canonical_url()
                .unwrap_or_else(|| "/".to_owned());
            history_write(&shown, false);
            ctx.pending.set(Some(Pending::Navigate {
                url: target,
                replace: false,
                from_pop: true,
            }));
        } else {
            sync_from_location(ctx);
        }
    });

    window_event_listener(ev::beforeunload, move |event: web_sys::BeforeUnloadEvent| {
        if ctx.editor.with_untracked(|editor| editor.is_dirty()) {
            event.prevent_default();
            event.set_return_value("unsaved");
        }
    });

    let recheck_today = move || {
        let today = local_today();
        if ctx.today.get_untracked() != today {
            ctx.today.set(today);
        }
    };
    window_event_listener(ev::focus, move |_| recheck_today());
    window_event_listener(ev::visibilitychange, move |_| recheck_today());
}
