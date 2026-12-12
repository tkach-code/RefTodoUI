use leptos::html;
use leptos::prelude::*;

use super::actions::{self, Choice};
use super::editor::EditorPane;
use super::list::ListPane;
use super::{Ctx, FocusAfterLoad, icons};
use crate::api::ViewQuery;
use crate::domain::View;
use crate::routes::{ItemRef, NotebookState, Route};

#[component]
pub fn Notebook() -> impl IntoView {
    let ctx = Ctx::get();
    let state = Memo::new(move |_| match ctx.route.get() {
        Route::Notebook(state) => state,
        _ => NotebookState::default(),
    });

    let query = Memo::new(move |_| {
        let state = state.get();
        ViewQuery {
            view: state.view,
            show: state.show,
            page: state.page,
            today: ctx.today.get(),
        }
    });
    Effect::new(move |previous: Option<ViewQuery>| {
        let query = query.get();
        match previous {

            None => actions::load(ctx, query),
            Some(previous) if previous != query => {
                let list_moved = (previous.view, previous.show, previous.page) != (query.view, query.show, query.page);
                if list_moved && ctx.focus_after_load.get_value().is_none() {
                    ctx.focus_after_load.set_value(Some(FocusAfterLoad::ListHeading));
                }
                actions::load(ctx, query);
            }
            Some(_) => {}
        }
        query
    });

    Effect::new(move |_| {
        if let Some(last) = ctx.store.with(|store| store.page_to_redirect_to()) {
            let state = state.get_untracked();
            super::nav::go(ctx, &state.with_list(state.view, state.show, last).url(), true);
        }
    });

    let item = Memo::new(move |_| state.get().item);
    Effect::new(move |_| actions::sync_editor(ctx, item.get()));

    let new_url = move || state.get().with_item(Some(ItemRef::New)).url();
    let editing = move || item.get().is_some();

    view! {
        <div class=move || if editing() { "notebook notebook--editing" } else { "notebook" }>
            <header class="notebook__header">
                <a class="brand" href="/">
                    "todo"<span class="brand__dot">"."</span>
                    <span class="visually-hidden">" — back to the start"</span>
                </a>
                <p class="notebook__tagline">"A little better every day."</p>
                <a class="button button--primary notebook__new" href=new_url data-new-link="">
                    <icons::Plus/>
                    "New todo item"
                </a>
            </header>
            <nav class="notebook__nav" aria-label="Views">
                <ul>
                    {View::ALL
                        .into_iter()
                        .map(|view| {
                            let href = move || {
                                let state = state.get();
                                state.with_list(view, state.show, 1).url()
                            };
                            let current = move || (state.get().view == view).then_some("page");
                            view! {
                                <li>
                                    <a href=href aria-current=current>{view.label()}</a>
                                </li>
                            }
                        })
                        .collect_view()}
                </ul>
            </nav>
            <main class="notebook__main">
                <section class="notebook__list" aria-labelledby="list-title">
                    <ListPane state=state/>
                </section>
                <section class="notebook__editor" aria-label="Todo item editor">
                    <EditorPane state=state/>
                </section>
            </main>
            <footer class="notebook__footer">
                {move || {
                    ctx.store
                        .with(|store| store.backend().map(str::to_owned))
                        .map(|backend| view! { <p>"served by: " {backend}</p> })
                }}
            </footer>
            <UnsavedDialog/>
        </div>
    }
}

#[component]
fn UnsavedDialog() -> impl IntoView {
    let ctx = Ctx::get();
    let dialog = NodeRef::<html::Dialog>::new();
    Effect::new(move |_| {
        let open = ctx.pending.with(Option::is_some);
        if let Some(dialog) = dialog.get() {
            if open && !dialog.open() {
                let _ = dialog.show_modal();
            } else if !open && dialog.open() {
                dialog.close();
            }
        }
    });
    let choose = move |choice: Choice| move |_| actions::resolve(ctx, choice);

    view! {
        <dialog
            class="dialog"
            node_ref=dialog
            aria-labelledby="unsaved-title"
            aria-describedby="unsaved-text"
            on:cancel=move |_: web_sys::Event| actions::resolve(ctx, Choice::Stay)
        >
            <h2 class="dialog__title" id="unsaved-title">"Save your changes?"</h2>
            <p id="unsaved-text">"This todo item has changes that are not saved yet."</p>
            <div class="dialog__actions">
                <button type="button" class="button" on:click=choose(Choice::Stay)>"Stay"</button>
                <button type="button" class="button" on:click=choose(Choice::Discard)>"Discard"</button>
                <button type="button" class="button button--primary" on:click=choose(Choice::Save)>"Save"</button>
            </div>
        </dialog>
    }
}
