use leptos::prelude::*;

#[component]
pub fn Plus() -> impl IntoView {
    view! {
        <svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
    }
}

#[component]
pub fn Pencil() -> impl IntoView {
    view! {
        <svg class="icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M13.5 3.5l3 3L7 16H4v-3z"/><path d="M11.5 5.5l3 3"/>
        </svg>
    }
}

#[component]
pub fn Calendar() -> impl IntoView {
    view! {
        <svg class="icon icon--small" viewBox="0 0 20 20" aria-hidden="true">
            <rect x="3.5" y="4.5" width="13" height="12" rx="1"/><path d="M3.5 8.5h13M7 3v3M13 3v3"/>
        </svg>
    }
}

#[component]
pub fn Sprig() -> impl IntoView {
    view! {
        <svg class="sprig" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M32 58C32 40 30 24 22 8"/>
            <path d="M31 40c-8-2-13-7-14-14 7 1 12 6 14 14zM29 28c6-3 10-8 10-15-6 2-10 7-10 15zM30 48c7-1 12-5 14-11-7 0-12 4-14 11z"/>
        </svg>
    }
}
