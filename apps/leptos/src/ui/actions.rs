use leptos::prelude::*;
use leptos::task::spawn_local;
use serde_json::{Map, Value};
use wasm_bindgen::JsCast;

use super::nav::{self, Pending};
use super::{Ctx, FocusAfterLoad, dom};
use crate::api::{ApiError, ErrorKind, ViewQuery};
use crate::domain::TodoItem;
use crate::models::{EditorLoad, LoadRequest, SaveOutcome, SaveRequest};
use crate::routes::ItemRef;

pub fn load(ctx: Ctx, query: ViewQuery) {
    if let Some(request) = ctx.store.try_update(|store| store.load(query)) {
        run_load(ctx, request);
    }
}

pub fn refresh(ctx: Ctx) {
    if let Some(request) = ctx.store.try_update(|store| store.refresh()).flatten() {
        run_load(ctx, request);
    }
}

fn run_load(ctx: Ctx, request: LoadRequest) {
    let client = ctx.client();
    spawn_local(async move {
        let result = client.get_view(&request.query).await;
        if ctx.store.try_update(|store| store.finish_load(request.token, result)) == Some(true)
            && let Some(focus) = ctx.focus_after_load.try_update_value(Option::take).flatten()
        {
            apply_focus(focus);
        }
    });
}

fn apply_focus(focus: FocusAfterLoad) {
    request_animation_frame(move || match focus {
        FocusAfterLoad::Row { index, checkbox } => {
            let part = if checkbox { ".row__check" } else { ".row__open" };
            let found = dom::focus_now(&format!(".row[data-index=\"{index}\"] {part}"))
                || dom::focus_now(&format!(".row:last-child {part}"))
                || dom::focus_now("[data-empty-state]");
            if !found {
                dom::focus_now("#list-title");
            }
        }
        FocusAfterLoad::ListHeading => {
            dom::focus_now("#list-title");
        }
    });
}

pub fn toggle(ctx: Ctx, id: String) {
    let open_and_dirty = ctx
        .editor
        .with_untracked(|editor| editor.open_id() == Some(id.as_str()) && editor.is_dirty());
    if open_and_dirty {
        ctx.pending.set(Some(Pending::Toggle(id)));
    } else {
        start_toggle(ctx, id);
    }
}

fn start_toggle(ctx: Ctx, id: String) {
    let Some(value) = ctx.store.try_update(|store| store.begin_toggle(&id)).flatten() else {
        return;
    };
    let (index, title) = ctx.store.with_untracked(|store| {
        (
            store.index_of(&id).unwrap_or(0),
            store.item(&id).map(|item| item.title.clone()).unwrap_or_default(),
        )
    });
    let had_focus = document()
        .active_element()
        .and_then(|element| element.get_attribute("data-check-id"))
        .is_some_and(|focused| focused == id);
    let client = ctx.client();
    spawn_local(async move {
        let mut patch = Map::new();
        patch.insert("isCompleted".into(), Value::Bool(value));
        let result = client.patch_item(&id, &patch).await;
        if let Ok((item, _)) = &result {
            ctx.editor.update(|editor| editor.sync(item));
        }
        let ok = result.is_ok();
        ctx.store.update(|store| store.finish_toggle(&id, result));
        if ok {
            ctx.announce(if value {
                format!("Completed: {title}")
            } else {
                format!("Reopened: {title}")
            });
            if had_focus {
                ctx.focus_after_load
                    .set_value(Some(FocusAfterLoad::Row { index, checkbox: true }));
            }
            refresh(ctx);
        }
    });
}

pub fn sync_editor(ctx: Ctx, item: Option<ItemRef>) {
    let current = ctx.editor.with_untracked(|editor| editor.target().cloned());
    if item == current {
        return;
    }
    let Some(target) = item else {
        ctx.editor.update(|editor| editor.close());
        if let Some(origin) = ctx.editor_origin.try_update_value(Option::take).flatten() {
            focus_origin(&origin);
        }
        return;
    };
    if current.is_none() {
        let origin = document().active_element().and_then(|element| {
            element
                .get_attribute("data-open-id")
                .or_else(|| element.has_attribute("data-new-link").then(|| "new".to_owned()))
        });
        ctx.editor_origin.set_value(origin);
    }
    match ctx.editor.try_update(|editor| editor.open(target)).flatten() {
        Some(token) => load_item(ctx, token),
        None => dom::focus_later("#field-title"),
    }
}

fn focus_origin(origin: &str) {
    let origin = origin.to_owned();
    request_animation_frame(move || {
        if origin == "new" {
            dom::focus_now("[data-new-link]");
            return;
        }
        let Ok(links) = document().query_selector_all("[data-open-id]") else {
            return;
        };
        for index in 0..links.length() {
            if let Some(element) = links
                .item(index)
                .and_then(|node| node.dyn_into::<web_sys::HtmlElement>().ok())
                && element.get_attribute("data-open-id").as_deref() == Some(origin.as_str())
            {
                let _ = element.focus();
                return;
            }
        }
    });
}

fn load_item(ctx: Ctx, token: u64) {
    let Some(id) = ctx.editor.with_untracked(|editor| editor.open_id().map(str::to_owned)) else {
        return;
    };
    let client = ctx.client();
    spawn_local(async move {
        let result = client.get_item(&id).await;
        let result = result.map(|(item, meta)| {
            ctx.store.update(|store| store.record_backend(&meta));
            item
        });
        ctx.editor.update(|editor| editor.finish_load(token, result));
        if ctx
            .editor
            .with_untracked(|editor| *editor.load_state() == EditorLoad::Ready)
        {
            dom::focus_later("#editor-heading");
        }
    });
}

pub fn retry_load(ctx: Ctx) {
    if let Some((token, _)) = ctx.editor.try_update(|editor| editor.retry_load()).flatten() {
        load_item(ctx, token);
    }
}

pub fn save(ctx: Ctx, then: Option<Pending>) {
    match ctx.editor.try_update(|editor| editor.begin_save()).flatten() {
        Some(request) => send_save(ctx, request, then),
        None => focus_first_invalid(ctx),
    }
}

pub fn save_as_new(ctx: Ctx) {
    if let Some(request) = ctx.editor.try_update(|editor| editor.begin_save_as_new()).flatten() {
        send_save(ctx, request, None);
    }
}

fn focus_first_invalid(ctx: Ctx) {
    if let Some(field) = ctx.editor.with_untracked(|editor| editor.first_invalid_field()) {
        dom::focus_later(&format!("#field-{}", field.api_key()));
    }
}

fn send_save(ctx: Ctx, request: SaveRequest, then: Option<Pending>) {
    let client = ctx.client();
    spawn_local(async move {
        let result = match &request {
            SaveRequest::Create(body) => client.create_item(body).await,
            SaveRequest::Patch(id, patch) => client.patch_item(id, patch).await,
        };
        let result: Result<TodoItem, ApiError> = result.map(|(item, meta)| {
            ctx.store.update(|store| store.record_backend(&meta));
            item
        });
        let kind = result.as_ref().err().map(|error| error.kind);
        let outcome = ctx
            .editor
            .try_update(|editor| editor.finish_save(result))
            .unwrap_or(SaveOutcome::Ignored);
        match outcome {
            SaveOutcome::Created(id) => {

                if let Some(state) = nav::notebook_state(ctx) {
                    nav::go(ctx, &state.with_item(Some(ItemRef::Id(id))).url(), true);
                }
                after_save(ctx, then);
            }
            SaveOutcome::Updated => after_save(ctx, then),
            SaveOutcome::Failed if kind == Some(ErrorKind::Validation) => focus_first_invalid(ctx),
            SaveOutcome::Failed => dom::focus_later("#editor-error"),
            SaveOutcome::Ignored => {}
        }
    });
}

fn after_save(ctx: Ctx, then: Option<Pending>) {
    ctx.announce("Todo item saved.");
    refresh(ctx);
    match then {
        Some(pending) => proceed(ctx, pending),

        None if dom::is_narrow() => {
            if let Some(state) = nav::notebook_state(ctx) {
                nav::go(ctx, &state.with_item(None).url(), false);
            }
        }
        None => {}
    }
}

pub fn discard(ctx: Ctx) {
    if ctx.editor.with_untracked(|editor| editor.is_new()) {
        if let Some(state) = nav::notebook_state(ctx) {
            nav::go(ctx, &state.with_item(None).url(), false);
        }
    } else {
        ctx.editor.update(|editor| editor.discard());
        ctx.announce("Changes discarded.");
    }
}

pub fn close_editor(ctx: Ctx) {
    if let Some(state) = nav::notebook_state(ctx) {
        nav::navigate(ctx, &state.with_item(None).url(), false);
    }
}

pub fn delete(ctx: Ctx) {
    let Some(id) = ctx.editor.try_update(|editor| editor.begin_delete()).flatten() else {
        return;
    };
    let client = ctx.client();
    spawn_local(async move {
        let result = client.delete_item(&id).await.map(|((), meta)| {
            ctx.store.update(|store| store.record_backend(&meta));
        });
        let gone = ctx
            .editor
            .try_update(|editor| editor.finish_delete(result))
            .unwrap_or(false);
        if !gone {
            dom::focus_later("#delete-error");
            return;
        }
        let index = ctx.store.with_untracked(|store| store.index_of(&id)).unwrap_or(0);
        ctx.editor_origin.set_value(None);
        ctx.focus_after_load
            .set_value(Some(FocusAfterLoad::Row { index, checkbox: false }));
        if let Some(state) = nav::notebook_state(ctx) {
            nav::go(ctx, &state.with_item(None).url(), false);
        }
        ctx.announce("Todo item deleted.");
        refresh(ctx);
    });
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Choice {
    Save,
    Discard,
    Stay,
}

pub fn resolve(ctx: Ctx, choice: Choice) {
    let Some(pending) = ctx.pending.get_untracked() else {
        return;
    };
    ctx.pending.set(None);
    match choice {
        Choice::Stay => {}
        Choice::Discard => {
            ctx.editor.update(|editor| editor.discard());
            proceed(ctx, pending);
        }
        Choice::Save => save(ctx, Some(pending)),
    }
}

fn proceed(ctx: Ctx, pending: Pending) {
    match pending {
        Pending::Navigate { url, replace, from_pop } => nav::proceed(ctx, &url, replace, from_pop),
        Pending::Toggle(id) => start_toggle(ctx, id),
    }
}
