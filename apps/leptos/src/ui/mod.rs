mod actions;
mod dom;
mod editor;
mod icons;
mod list;
mod nav;
mod notebook;
mod pages;

use leptos::prelude::*;

use crate::api::client::BffClient;
use crate::domain::CalendarDate;
use crate::domain::dates::local_today;
use crate::models::{EditorModel, TodoStore};
use crate::routes::Route;

pub use nav::Pending;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FocusAfterLoad {

    Row {
        index: usize,
        checkbox: bool,
    },
    ListHeading,
}

#[derive(Clone, Copy)]
pub struct Ctx {
    pub route: RwSignal<Route>,
    pub store: RwSignal<TodoStore>,
    pub editor: RwSignal<EditorModel>,

    pub today: RwSignal<CalendarDate>,

    pub pending: RwSignal<Option<Pending>>,

    pub announcement: RwSignal<String>,
    pub client: StoredValue<BffClient>,
    pub focus_after_load: StoredValue<Option<FocusAfterLoad>>,

    pub editor_origin: StoredValue<Option<String>>,
    pub allow_next_pop: StoredValue<bool>,
}

impl Ctx {
    pub fn get() -> Self {
        expect_context::<Ctx>()
    }

    pub fn client(&self) -> BffClient {
        self.client.get_value()
    }

    pub fn announce(&self, message: impl Into<String>) {
        let message = message.into();
        let announcement = self.announcement;
        announcement.set(String::new());
        set_timeout(move || announcement.set(message), std::time::Duration::from_millis(60));
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Screen {
    Welcome,
    Notebook,
    NotFound,
}

pub fn start() {
    match crate::config::bff_url() {
        Ok(url) => mount_to_body(move || view! { <App bff_url=url.clone()/> }),
        Err(message) => mount_to_body(move || view! { <pages::ConfigError message=message.clone()/> }),
    }
}

#[component]
fn App(bff_url: String) -> impl IntoView {
    let ctx = Ctx {
        route: RwSignal::new(nav::current_route()),
        store: RwSignal::new(TodoStore::new()),
        editor: RwSignal::new(EditorModel::new()),
        today: RwSignal::new(local_today()),
        pending: RwSignal::new(None),
        announcement: RwSignal::new(String::new()),
        client: StoredValue::new(BffClient::new(&bff_url)),
        focus_after_load: StoredValue::new(None),
        editor_origin: StoredValue::new(None),
        allow_next_pop: StoredValue::new(false),
    };
    provide_context(ctx);
    nav::install(ctx);

    let screen = Memo::new(move |_| match ctx.route.get() {
        Route::Welcome => Screen::Welcome,
        Route::Notebook(_) => Screen::Notebook,
        Route::NotFound => Screen::NotFound,
    });
    Effect::new(move |previous: Option<()>| {
        screen.track();
        if previous.is_some() {
            dom::focus_later("h1[data-page-heading]");
        }
    });

    view! {
        {move || match screen.get() {
            Screen::Welcome => view! { <pages::Welcome/> }.into_any(),
            Screen::Notebook => view! { <notebook::Notebook/> }.into_any(),
            Screen::NotFound => view! { <pages::NotFound/> }.into_any(),
        }}
        <div class="visually-hidden" role="status" aria-live="polite">{move || ctx.announcement.get()}</div>
    }
}
