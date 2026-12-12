use leptos::prelude::*;

#[component]
pub fn Welcome() -> impl IntoView {
    view! {
        <main class="page page--welcome">
            <article class="sheet welcome">
                <header class="welcome__header">
                    <h1 class="welcome__title" tabindex="-1" data-page-heading="">
                        "todo"<span class="brand__dot">"."</span>
                    </h1>
                    <p class="welcome__tagline">"One step at a time."</p>
                </header>
                <div class="welcome__text">
                    <p>
                        "A calm personal notebook for the things you intend to do: write them down, "
                        "give them a date and a priority, and tick them off."
                    </p>
                    <p>
                        "This version is written in " <strong>"Rust"</strong> " with " <strong>"Leptos"</strong>
                        ", a framework of fine-grained reactive signals. The whole app is compiled to "
                        "WebAssembly and renders in the browser; Trunk builds it into a handful of static files."
                    </p>
                </div>
                <a class="button button--primary welcome__action" href="/notebook">"Open my notebook"</a>
            </article>
        </main>
    }
}

#[component]
pub fn NotFound() -> impl IntoView {
    view! {
        <main class="page">
            <article class="sheet welcome">
                <h1 class="welcome__title welcome__title--small" tabindex="-1" data-page-heading="">
                    "This page doesn't exist."
                </h1>
                <a class="button button--primary" href="/">"Go to the start"</a>
            </article>
        </main>
    }
}

#[component]
pub fn ConfigError(message: String) -> impl IntoView {
    view! {
        <main class="page">
            <article class="sheet welcome" role="alert">
                <h1 class="welcome__title welcome__title--small">"The app can't start."</h1>
                <p>{message}</p>
            </article>
        </main>
    }
}
