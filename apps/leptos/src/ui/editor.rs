use leptos::prelude::*;

use super::list::ErrorText;
use super::{Ctx, actions, dom};
use crate::api::{ApiError, ErrorKind};
use crate::domain::{Field, Priority, short_id};
use crate::models::{DeleteState, EditorLoad};
use crate::routes::NotebookState;

#[derive(Clone, PartialEq)]
enum Phase {
    Closed,
    Loading,
    Missing,
    Failed(ApiError),
    Ready,
}

#[component]
pub fn EditorPane(state: Memo<NotebookState>) -> impl IntoView {
    let ctx = Ctx::get();
    let phase = Memo::new(move |_| {
        ctx.editor.with(|editor| match (editor.target(), editor.load_state()) {
            (None, _) => Phase::Closed,
            (_, EditorLoad::Loading) => Phase::Loading,
            (_, EditorLoad::Missing) => Phase::Missing,
            (_, EditorLoad::Failed(error)) => Phase::Failed(error.clone()),
            (_, EditorLoad::Ready) => Phase::Ready,
        })
    });
    let list_url = move || state.get().with_item(None).url();

    move || match phase.get() {
        Phase::Closed => view! { <p class="editor-prompt">"Choose a todo item, or add a new one."</p> }.into_any(),
        Phase::Loading => view! {
            <div class="sheet editor editor--loading" aria-busy="true">
                <p role="status">"Opening the todo item…"</p>
            </div>
        }
        .into_any(),
        Phase::Missing => view! {
            <div class="sheet editor">
                <h2 class="editor__message" id="editor-heading" tabindex="-1">"This todo item doesn't exist."</h2>
                <a class="button" href=list_url>"Back to the notebook"</a>
            </div>
        }
        .into_any(),
        Phase::Failed(error) => view! {
            <div class="sheet editor">
                <div class="notice notice--error" role="alert">
                    <ErrorText error=error/>
                    <button type="button" class="button" on:click=move |_| actions::retry_load(ctx)>"Retry"</button>
                </div>
                <a class="button button--quiet" href=list_url>"Close"</a>
            </div>
        }
        .into_any(),
        Phase::Ready => view! { <EditorForm state=state/> }.into_any(),
    }
}

#[component]
fn EditorForm(state: Memo<NotebookState>) -> impl IntoView {
    let ctx = Ctx::get();
    let editor = ctx.editor;
    let errors = Memo::new(move |_| editor.with(|e| e.visible_errors()));
    let error_for = move |field: Field| {
        errors.with(|errors| {
            errors
                .iter()
                .find(|(f, _)| *f == field)
                .map(|(_, message)| format!("{} {message}.", field.label()))
        })
    };
    let invalid = move |field: Field| error_for(field).is_some().then_some("true");
    let described = move |field: Field| error_for(field).is_some().then(|| format!("error-{}", field.api_key()));
    let field_error = move |field: Field| {
        move || {
            error_for(field)
                .map(|message| view! { <p class="field__error" id=format!("error-{}", field.api_key())>{message}</p> })
        }
    };

    let is_new = move || editor.with(|e| e.is_new());
    let saved_id = move || editor.with(|e| e.saved().map(|saved| saved.id.clone()));
    let completed = move || editor.with(|e| e.draft().is_completed);
    let close_url = move || state.get().with_item(None).url();

    let on_keydown = move |event: web_sys::KeyboardEvent| {
        if (event.ctrl_key() || event.meta_key()) && event.key().eq_ignore_ascii_case("s") {
            event.prevent_default();
            actions::save(ctx, None);
        } else if event.key() == "Escape" && !event.default_prevented() {
            event.prevent_default();
            if editor.with_untracked(|e| *e.delete_state() != DeleteState::Closed) {
                editor.update(|e| e.cancel_delete());
                dom::focus_later("#delete-button");
            } else {
                actions::close_editor(ctx);
            }
        }
    };

    view! {
        <article class="sheet editor" on:keydown=on_keydown>
            <header class="editor__header">
                <h2 class="editor__kicker" id="editor-heading" tabindex="-1">
                    {move || match saved_id() {
                        None => view! { "NEW TODO ITEM" }.into_any(),
                        Some(id) => view! {
                            "TODO ITEM / "
                            <span aria-hidden="true" title=id.clone()>{short_id(&id)}</span>
                            <span class="visually-hidden">{id.clone()}</span>
                        }
                        .into_any(),
                    }}
                </h2>
                <p class=move || if completed() { "stamp stamp--done" } else { "stamp" }>
                    <span class="visually-hidden">"Status: "</span>
                    {move || if completed() { "DONE" } else { "OPEN" }}
                    <span class="stamp__ja" lang="ja" aria-hidden="true">
                        {move || if completed() { " / 完了" } else { " / 未完" }}
                    </span>
                </p>
                <a class="editor__close" href=close_url>"Close"</a>
            </header>

            <SaveErrorNotice/>

            <form
                class="editor__form"
                novalidate=""
                on:submit=move |event| {
                    event.prevent_default();
                    actions::save(ctx, None);
                }
            >
                <div class="field">
                    <label class="field__label" for="field-title">
                        "Title" <span class="field__ja" lang="ja" aria-hidden="true">" / 題名"</span>
                    </label>
                    <input
                        id="field-title"
                        class="field__input"
                        type="text"
                        autocomplete="off"
                        required=""
                        aria-invalid=move || invalid(Field::Title)
                        aria-describedby=move || described(Field::Title)
                        prop:value=move || editor.with(|e| e.draft().title.clone())
                        on:input=move |event| {
                            let value = event_target_value(&event);
                            editor.update(|e| e.edit(Field::Title, |d| d.title = value));
                        }
                    />
                    {field_error(Field::Title)}
                </div>

                <div class="field">
                    <label class="field__label" for="field-description">
                        "Description" <span class="field__ja" lang="ja" aria-hidden="true">" / メモ"</span>
                    </label>
                    <textarea
                        id="field-description"
                        class="field__input field__input--multiline"
                        rows="4"
                        aria-invalid=move || invalid(Field::Description)
                        aria-describedby=move || described(Field::Description)
                        prop:value=move || editor.with(|e| e.draft().description.clone())
                        on:input=move |event| {
                            let value = event_target_value(&event);
                            editor.update(|e| e.edit(Field::Description, |d| d.description = value));
                        }
                    ></textarea>
                    {field_error(Field::Description)}
                </div>

                <fieldset class="field priority-choice" aria-describedby=move || described(Field::Priority)>
                    <legend class="field__label">
                        "Priority" <span class="field__ja" lang="ja" aria-hidden="true">" / 優先度"</span>
                    </legend>
                    <div class="priority-choice__options">
                        {Priority::ALL
                            .into_iter()
                            .map(|priority| {
                                let id = if priority == Priority::Low {
                                    "field-priority".to_owned()
                                } else {
                                    format!("field-priority-{}", priority.as_str())
                                };
                                view! {
                                    <label class=format!("choice choice--{}", priority.as_str())>
                                        <input
                                            type="radio"
                                            name="priority"
                                            id=id
                                            value=priority.as_str()
                                            prop:checked=move || editor.with(|e| e.draft().priority == priority)
                                            on:change=move |_| editor.update(|e| e.edit(Field::Priority, |d| d.priority = priority))
                                        />
                                        <span>
                                            {priority.label()}
                                            <span class="field__ja" lang="ja" aria-hidden="true">{format!(" / {}", priority.label_ja())}</span>
                                        </span>
                                    </label>
                                }
                            })
                            .collect_view()}
                    </div>
                    {field_error(Field::Priority)}
                </fieldset>

                <div class="field">
                    <label class="field__label" for="field-dueDate">
                        "Due date" <span class="field__ja" lang="ja" aria-hidden="true">" / 期限"</span>
                    </label>
                    <div class="due-field">
                        <input
                            id="field-dueDate"
                            class="field__input"
                            type="date"
                            aria-invalid=move || invalid(Field::DueDate)
                            aria-describedby=move || described(Field::DueDate)
                            prop:value=move || editor.with(|e| e.draft().due_date.clone())
                            on:input=move |event| {
                                let value = event_target_value(&event);
                                editor.update(|e| e.edit(Field::DueDate, |d| d.due_date = value));
                            }
                        />
                        <button
                            type="button"
                            class="button button--quiet"
                            disabled=move || editor.with(|e| e.draft().due_date.is_empty())
                            on:click=move |_| {
                                editor.update(|e| e.edit(Field::DueDate, |d| d.due_date.clear()));
                                dom::focus_later("#field-dueDate");
                            }
                        >
                            "Clear"
                            <span class="visually-hidden">" the due date"</span>
                        </button>
                    </div>
                    {field_error(Field::DueDate)}
                </div>

                <div class="field field--check">
                    <label class="check">
                        <input
                            type="checkbox"
                            id="field-isCompleted"
                            prop:checked=completed
                            on:change=move |event| {
                                let checked = event_target_checked(&event);
                                editor.update(|e| e.edit(Field::IsCompleted, |d| d.is_completed = checked));
                            }
                        />
                        "Mark as completed"
                    </label>
                    {field_error(Field::IsCompleted)}
                </div>

                <DeleteConfirmation/>

                <footer class="editor__footer">
                    <Show when=move || !is_new()>
                        <button
                            type="button"
                            id="delete-button"
                            class="button button--danger"
                            disabled=move || editor.with(|e| e.is_saving() || *e.delete_state() != DeleteState::Closed)
                            on:click=move |_| {
                                editor.update(|e| e.ask_delete());
                                dom::focus_later("#delete-keep");
                            }
                        >
                            "Delete"
                        </button>
                    </Show>
                    <span class="editor__spacer"></span>
                    <button
                        type="button"
                        class="button"
                        disabled=move || editor.with(|e| !e.is_new() && !e.is_dirty())
                        on:click=move |_| actions::discard(ctx)
                    >
                        "Discard changes"
                    </button>
                    <button type="submit" class="button button--primary" disabled=move || !editor.with(|e| e.can_save())>
                        {move || if editor.with(|e| e.is_saving()) { "Saving…" } else { "Save" }}
                    </button>
                </footer>
            </form>
        </article>
    }
}

#[component]
fn SaveErrorNotice() -> impl IntoView {
    let ctx = Ctx::get();
    let error = Memo::new(move |_| ctx.editor.with(|e| e.save_error().cloned()));
    let unknown = Memo::new(move |_| ctx.editor.with(|e| e.unknown_field_errors()));
    move || {
        error.get().map(|error| {
            let kind = error.kind;
            view! {
                <div class="notice notice--error" id="editor-error" tabindex="-1" role="alert">
                    <ErrorText error=error/>
                    {move || {
                        let unknown = unknown.get();
                        (!unknown.is_empty()).then(|| view! {
                            <ul class="notice__list">
                                {unknown.into_iter().map(|(key, message)| view! { <li>{key} ": " {message}</li> }).collect_view()}
                            </ul>
                        })
                    }}
                    {match kind {
                        ErrorKind::NotFound => Some(view! {
                            <button type="button" class="button" on:click=move |_| actions::save_as_new(ctx)>"Save as new"</button>
                        }.into_any()),
                        ErrorKind::Unavailable => Some(view! {
                            <button type="button" class="button" on:click=move |_| actions::save(ctx, None)>"Retry"</button>
                        }.into_any()),
                        _ => None,
                    }}
                </div>
            }
        })
    }
}

#[component]
fn DeleteConfirmation() -> impl IntoView {
    let ctx = Ctx::get();
    let delete_state = Memo::new(move |_| ctx.editor.with(|e| e.delete_state().clone()));
    move || {
        let state = delete_state.get();
        if state == DeleteState::Closed {
            return None;
        }
        let deleting = state == DeleteState::Deleting;
        let failure = match state {
            DeleteState::Failed(error) => Some(error),
            _ => None,
        };
        Some(view! {
            <div class="confirm" role="group" aria-labelledby="delete-question">
                <p class="confirm__question" id="delete-question">"Delete this todo item?"</p>
                {failure.map(|error| view! {
                    <div class="confirm__error" id="delete-error" tabindex="-1" role="alert">
                        <ErrorText error=error/>
                    </div>
                })}
                <div class="confirm__actions">
                    <button
                        type="button"
                        class="button button--danger-solid"
                        disabled=deleting
                        on:click=move |_| actions::delete(ctx)
                    >
                        {if deleting { "Deleting…" } else { "Delete" }}
                    </button>
                    <button
                        type="button"
                        id="delete-keep"
                        class="button"
                        disabled=deleting
                        on:click=move |_| {
                            ctx.editor.update(|e| e.cancel_delete());
                            dom::focus_later("#delete-button");
                        }
                    >
                        "Keep"
                    </button>
                </div>
            </div>
        })
    }
}
