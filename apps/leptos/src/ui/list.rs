use leptos::prelude::*;
use wasm_bindgen::JsCast;

use super::{Ctx, actions, dom, icons};
use crate::api::{ApiError, ViewPage, error_message};
use crate::domain::dates::MONTHS;
use crate::domain::{DueLabel, Show, TodoItem, View, due_label};
use crate::models::ListStatus;
use crate::routes::{ItemRef, NotebookState};

#[component]
pub fn ErrorText(error: ApiError) -> impl IntoView {
    view! {
        <p class="error__message">{error_message(&error)}</p>
        <p class="request-id">"Request id: " {error.request_id}</p>
    }
}

#[component]
pub fn ListPane(state: Memo<NotebookState>) -> impl IntoView {
    let ctx = Ctx::get();
    let page = Memo::new(move |_| ctx.store.with(|store| store.page().cloned()));
    let failure = Memo::new(move |_| match ctx.store.with(|store| store.status()) {
        ListStatus::Failed(error) => Some(error),
        _ => None,
    });

    let heading = move || match state.get().view {
        View::All => "My notebook",
        view => view.label(),
    };
    let month = move || {
        let today = ctx.today.get();
        format!("{} / {}", MONTHS[today.month as usize - 1].to_uppercase(), today.year)
    };
    let count = move || {
        page.get()
            .map(|page| format!("{} of {} complete", page.counts.completed, page.counts.total))
    };

    view! {
        <header class="list__header">
            <p class="list__month">{month}</p>
            <h1 class="list__title" id="list-title" tabindex="-1" data-page-heading="">{heading}</h1>
            <p class="list__count">{count}</p>
        </header>
        <Show when=move || state.get().view == View::All>
            <Subfilter state=state/>
        </Show>
        <CompletionFailureNotice/>
        {move || match (page.get(), failure.get()) {
            (_, Some(error)) => {
                view! {
                    <div class="notice notice--error" role="alert">
                        <ErrorText error=error/>
                        <button type="button" class="button" on:click=move |_| actions::refresh(ctx)>"Retry"</button>
                    </div>
                }
                    .into_any()
            }
            (Some(page), None) => view! { <Rows page=page state=state/> }.into_any(),
            (None, None) => view! { <Placeholder/> }.into_any(),
        }}
    }
}

#[component]
fn Subfilter(state: Memo<NotebookState>) -> impl IntoView {
    view! {
        <nav class="subfilter" aria-label="Show">
            {Show::ALL
                .into_iter()
                .map(|show| {
                    let href = move || {
                        let state = state.get();
                        state.with_list(state.view, show, 1).url()
                    };
                    let current = move || (state.get().show == show).then_some("page");
                    view! { <a href=href aria-current=current>{show.label()}</a> }
                })
                .collect_view()}
        </nav>
    }
}

#[component]
fn CompletionFailureNotice() -> impl IntoView {
    let ctx = Ctx::get();
    move || {
        ctx.store
            .with(|store| store.completion_failure().cloned())
            .map(|failure| {
                view! {
                    <div class="notice notice--error" role="alert">
                        <p class="error__message">
                            "Could not change \"" {failure.title} "\". " {error_message(&failure.error)}
                        </p>
                        <p class="request-id">"Request id: " {failure.error.request_id}</p>
                        <button
                            type="button"
                            class="button button--quiet"
                            on:click=move |_| ctx.store.update(|store| store.dismiss_completion_failure())
                        >
                            "Dismiss"
                        </button>
                    </div>
                }
            })
    }
}

#[component]
fn Placeholder() -> impl IntoView {
    view! {
        <div class="placeholder" aria-busy="true">
            <p class="visually-hidden" role="status">"Loading todo items…"</p>
            <div class="placeholder__row"></div>
            <div class="placeholder__row"></div>
            <div class="placeholder__row"></div>
        </div>
    }
}

#[component]
fn Rows(page: ViewPage, state: Memo<NotebookState>) -> impl IntoView {
    let new_url = move || state.get().with_item(Some(ItemRef::New)).url();
    if page.items.is_empty() {
        return view! { <EmptyState page=page state=state/> }.into_any();
    }
    let rows: Vec<(usize, TodoItem)> = page.items.iter().cloned().enumerate().collect();
    view! {
        <ul class="rows">
            <For each=move || rows.clone() key=|(index, item)| (*index, item.id.clone(), item.updated_at.clone()) let((index, item))>
                <Row item=item index=index state=state/>
            </For>
        </ul>
        <a class="add-link" href=new_url data-new-link="">"+ Add a todo item…"</a>
        <Pagination page=page state=state/>
    }
    .into_any()
}

#[component]
fn EmptyState(page: ViewPage, state: Memo<NotebookState>) -> impl IntoView {
    let current = state.get_untracked();
    let fresh = current.view == View::All && current.show == Show::All && page.counts.total == 0;
    let all_done = current.view == View::All
        && current.show == Show::Todo
        && page.counts.total > 0
        && page.counts.completed == page.counts.total;
    let new_url = current.with_item(Some(ItemRef::New)).url();
    let all_url = current.with_list(View::All, Show::All, 1).url();
    let content = if fresh {
        view! {
            <icons::Sprig/>
            <p class="empty__title">"A fresh page."</p>
            <a class="button" href=new_url data-new-link="">"Add your first todo item"</a>
        }
        .into_any()
    } else if all_done {
        view! {
            <icons::Sprig/>
            <p class="empty__title">"All done. Enjoy a little quiet."</p>
        }
        .into_any()
    } else {
        view! {
            <p class="empty__title">"Nothing here yet."</p>
            <a class="button" href=all_url>"Back to All"</a>
        }
        .into_any()
    };
    view! { <div class="empty" tabindex="-1" data-empty-state="">{content}</div> }
}

#[component]
fn Row(item: TodoItem, index: usize, state: Memo<NotebookState>) -> impl IntoView {
    let ctx = Ctx::get();
    let id = item.id.clone();
    let completed = {
        let item = item.clone();
        move || ctx.store.with(|store| store.is_completed(&item))
    };
    let pending = {
        let id = id.clone();
        move || ctx.store.with(|store| store.is_pending(&id))
    };
    let selected = {
        let id = id.clone();
        move || state.get().item == Some(ItemRef::Id(id.clone()))
    };
    let href = {
        let id = id.clone();
        move || state.get().with_item(Some(ItemRef::Id(id.clone()))).url()
    };
    let on_change = {
        let id = id.clone();
        let completed = completed.clone();
        let pending = pending.clone();
        move |event: leptos::ev::Event| {

            if let Some(input) = event
                .target()
                .and_then(|t| t.dyn_into::<web_sys::HtmlInputElement>().ok())
            {
                input.set_checked(completed());
            }
            if !pending() {
                actions::toggle(ctx, id.clone());
            }
        }
    };
    let today = ctx.today.get_untracked();
    let due = due_label(&item, today);
    let date_text = item.due_date.as_deref().map(|due| dom::format_due_date(due, today));
    let title_id = format!("row-title-{index}");
    let priority = item.priority;
    let row_class = {
        let completed = completed.clone();
        let selected = selected.clone();
        move || {
            let mut class = format!("row row--{}", priority.as_str());
            if completed() {
                class.push_str(" row--completed");
            }
            if selected() {
                class.push_str(" row--selected");
            }
            class
        }
    };

    view! {
        <li class=row_class data-index=index>
            <input
                type="checkbox"
                class="row__check"
                data-check-id=id.clone()
                aria-labelledby=title_id.clone()
                prop:checked=completed.clone()
                aria-disabled=move || pending().then_some("true")
                on:change=on_change
            />
            <a class="row__open" href=href.clone() data-open-id=id.clone() aria-current={
                let selected = selected.clone();
                move || selected().then_some("true")
            }>
                <span class="row__title" id=title_id>{item.title.clone()}</span>
                {item.description.clone().filter(|d| !d.is_empty()).map(|d| view! { <span class="row__description">{d}</span> })}
                <span class="row__meta">
                    <span class="priority">
                        <span class="priority__dot" aria-hidden="true"></span>
                        {item.priority.label()}
                    </span>
                    <span class="row__sep" aria-hidden="true">"·"</span>
                    <span class=if due == DueLabel::Overdue { "due due--overdue" } else { "due" }>
                        <icons::Calendar/>
                        {match due {
                            DueLabel::Overdue => Some("Overdue · "),
                            DueLabel::Today => Some("Today · "),
                            DueLabel::None => None,
                        }}
                        {date_text.unwrap_or_else(|| "No date".to_owned())}
                    </span>
                </span>
            </a>
            <a class="row__edit" href=href aria-label=format!("Edit {}", item.title) tabindex="-1">
                <icons::Pencil/>
            </a>
            {move || selected().then(|| view! { <span class="visually-hidden">" (open in the editor)"</span> })}
        </li>
    }
}

#[component]
fn Pagination(page: ViewPage, state: Memo<NotebookState>) -> impl IntoView {
    let current = page.page;
    let total = page.total_pages.max(1);
    let link = move |target: u32| {
        let state = state.get_untracked();
        state.with_list(state.view, state.show, target).url()
    };
    view! {
        <nav class="pagination" aria-label="Pages">
            {if current > 1 {
                view! { <a class="pagination__step" href=link(current - 1)>"‹ Previous"</a> }.into_any()
            } else {
                view! { <span class="pagination__step" aria-disabled="true">"‹ Previous"</span> }.into_any()
            }}
            <span class="pagination__sep" aria-hidden="true">"·"</span>
            <span class="pagination__current" aria-current="page">{format!("Page {current} of {total}")}</span>
            <span class="pagination__sep" aria-hidden="true">"·"</span>
            {if current < total {
                view! { <a class="pagination__step" href=link(current + 1)>"Next ›"</a> }.into_any()
            } else {
                view! { <span class="pagination__step" aria-disabled="true">"Next ›"</span> }.into_any()
            }}
        </nav>
    }
}
