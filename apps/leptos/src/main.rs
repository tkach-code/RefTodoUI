#[cfg(target_arch = "wasm32")]
fn main() {
    console_error_panic_hook::set_once();
    todo_leptos::ui::start();
}

#[cfg(not(target_arch = "wasm32"))]
fn main() {
    eprintln!("todo-leptos runs in the browser: use `trunk serve` or `trunk build --release`.");
}
