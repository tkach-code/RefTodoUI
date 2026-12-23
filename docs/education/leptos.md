# How the Rust and Leptos todo app works

Leptos demo

## Part 1 — Why Rust in the browser (0:00–0:50)

**On screen:** the app's Welcome Page.

For the next ten minutes I want to show you a todo app. Yes, again. This time it is written in Rust, with a framework called Leptos, and compiled to WebAssembly. There is no JavaScript of ours in it at all.

We build the same app in several technologies. The plain JavaScript version is the reference; it defines the behaviour. This one has to match it exactly: same screens, same URLs, same keyboard support, same error messages.

So why is it interesting? Because it is the opposite extreme. The plain JavaScript app had no framework and no compiler. This one has both, and a strict one. By the end I hope you will see what a compiler can check for you, what it cannot, and what you pay for it.

## Part 2 — The big picture (0:50–2:00)

**On screen:** the architecture diagram below.

```mermaid
flowchart LR
  app["<b>Browser: the app</b><br/>Rust compiled to WebAssembly<br/>Built by Trunk<br/>Leptos signals and components<br/>186 KB of wasm, gzipped<br/>config.js names the BFF"]
  bff["<b>BFF (Express)</b><br/>Holds the API key<br/>Adds request ids<br/>Computes the views<br/>Paging and counts"]
  kong["<b>Kong</b><br/>API gateway<br/>One entry point<br/>Spreads the load"]
  subgraph backends["Four backends"]
    go[Go]
    rust[Rust]
    dotnet[.NET]
    node[Node]
  end
  app --> bff --> kong
  kong --> go
  kong --> rust
  kong --> dotnet
  kong --> node
```

The system around the app is the same as for every other version. The app calls one URL, the BFF, the backend-for-frontend. The BFF holds the API key and computes the views: Today, Upcoming, paging and counts. Behind it, Kong spreads requests across four backends, and the footer shows which one answered.

What changes is the left box. A tool called Trunk compiles our Rust into one WebAssembly module, plus a small JavaScript file that loads it. nginx serves those files from a Docker container. Leptos renders the page in the browser; there is no server-side rendering.

Two details are worth stealing. First, the BFF address is not baked into the build. When the container starts, nginx writes a tiny `config.js`, and the Rust code reads `window.__CONFIG__` from it. One image runs anywhere. Second, Trunk starts the app with an inline script. Our Dockerfile moves it into a file, so the Content Security Policy can forbid inline scripts entirely.

## Part 3 — Layers, and models with no I/O (2:00–4:00)

**On screen:** the folder tree.

```text
src/
  domain/      pure rules: validate_draft, draft_to_patch, due_label, dates
  api/         BffClient (the only HTTP), ApiError with six kinds
  models/      TodoStore, EditorModel: state machines, no I/O
  routes.rs    the route table, URL to Route and back
  ui/          Leptos components, actions, our own router
```

Now the code. The layers are the same as in every version: domain, API client, store, UI. But we split them along one very sharp line.

Everything outside the `ui` folder, and outside one file in `api`, is plain Rust. No browser, no Leptos, no WebAssembly. Cargo, Rust's build tool, lets you say "this dependency exists only when compiling for WebAssembly". So Leptos and the browser bindings are simply not there when you run the tests. The compiler itself enforces the boundary: if a model tried to touch the DOM, the tests would not even compile.

The domain is pure functions, like `validate_draft`. Rust strings count bytes, so we count characters on purpose: an emoji is one character, as the API expects.

The API client, `BffClient`, is the only code that sends HTTP. Every failure becomes an `ApiError` with one of six kinds: validation, not found, rate limited, unauthorized, unavailable, or bug. In Rust that is an enum, and `match` must handle every kind, or the code does not compile.

The models are the most interesting part. `TodoStore` and `EditorModel` never do I/O themselves. They are state machines. You ask the store "I want to load this page", and it answers with a token: "send this request". When the response arrives, you hand it back with the token. The store decides whether it still applies. The model owns all the rules; it just never touches the network.

The UI holds each model in a Leptos signal, which is a reactive box. Components read signals, and Leptos updates exactly the DOM nodes that depend on them. No virtual DOM, no re-rendering whole components. And `ui/actions.rs` is the glue: ask the model, call the client, hand the result back.

## Part 4 — One click, end to end (4:00–5:45)

**On screen:** the five steps below, revealed one at a time; optionally tick a box in the live app.

Let me make that concrete with one click: ticking a checkbox to complete a todo item.

1. The row component gets the browser's change event. First it puts the checkbox back the way it was. The browser flipped it itself, but the store decides what the box shows, not the browser. Then it calls the `toggle` action.
2. The action first checks the editor. If this same item is open with unsaved changes, it asks "Save your changes?" before anything else. Otherwise it calls `store.begin_toggle`. The store records the new value as pending and answers "send true". Or it answers "nothing", if a change is already in flight. So a double click can never send two requests.
3. Because the store is a signal, the row reacts at once: it is ticked and struck through. That is optimistic UI. While pending, the checkbox gets `aria-disabled`, not `disabled`, so it keeps keyboard focus.
4. `spawn_local` runs the request in the background: a PATCH with the content type `application/merge-patch+json` and one field, `isCompleted: true`. Only what changed.
5. On success, `finish_toggle` swaps in the item the server returned, a live region announces "Completed", and the list reloads, because the server decides the order. If the row moved, focus goes to the row now in its place. On failure, the pending value is dropped, the box snaps back, and a notice stays on the list with the request id.

Notice that steps 2 and 5, all the decisions, happened in plain Rust with no browser. That is exactly what the unit tests check.

## Part 5 — The hard parts (5:45–8:00)

**On screen:** the excerpt from `models/todo_store.rs`, while you talk about stale responses.

```rust
pub fn load(&mut self, query: ViewQuery) -> LoadRequest {
    self.query = Some(query);
    self.latest += 1;
    self.status = Some(ListStatus::Loading);
    LoadRequest { token: self.latest, query }
}

pub fn finish_load(&mut self, token: u64, result: Result<(ViewPage, Meta), ApiError>) -> bool {
    if token != self.latest {
        return false; // a newer load won
    }
    // … store the page or the error …
```

Here are five problems we had to solve, and what Rust and Leptos changed about them.

One: stale responses. Click Next three times quickly, and the answers can return out of order. Every load gets a token, and an answer whose token is no longer the latest is ignored. Because the model has no I/O, the test for this is a few lines: start two loads, answer the second, then answer the first, and check the first answer is ignored.

Two: routing. Leptos has a router, and we did not use it. The unsaved-changes question must be able to hold any navigation, Back and Forward included, and that router has no way to hold one. So `nav.rs` is our own router, about 200 lines on the History API. When Back fires, the URL has already changed. With a dirty draft, we push the page's URL back, ask Save, Discard or Stay in a native `<dialog>`, and step back again only if you choose to leave.

Three: reactive tracking. In Leptos, reading a signal inside an effect subscribes to it. Usually that is what you want. In event handlers and actions it is not, so they read with `with_untracked`. Get that wrong, and an effect quietly re-runs, or even loops. The compiler cannot catch this one; you have to know the rule.

Four: shared state. Rust does not let two places freely mutate the same object. Leptos's answer is that signals are small copyable handles. We put all of them in one `Ctx` struct, provided as context, and every component and action just copies it. That looks like a global, but it is created once in `App`, which makes it the composition root.

Five: size. The WebAssembly module is 186 KB gzipped. The plain JavaScript app is 28. We optimise for size, use link-time optimisation and run `wasm-opt`, and it is still over our 100 KB budget. That is Rust's standard library, Leptos and the JSON library. The README lists it as a known deviation. It loads once and is cached forever, but on a slow phone you will notice.

## Part 6 — How it is tested (8:00–9:15)

**On screen:** the output of `cargo test` (62 passing) and `npm run test:e2e` (14 passing).

How do we know it works? Three layers.

First, 62 unit tests with `cargo test`. They run natively, with no browser and no WebAssembly, and finish in milliseconds. They cover the domain rules, error mapping, the route table both ways, and both models: stale responses, optimistic completion with rollback, edits made while a save is in flight. One example: dates. We pass the clock and the time zone offset in as arguments, so "23:30 in New York is still today, not tomorrow in UTC" is a plain test.

Second, 14 end-to-end tests with Playwright, our only JavaScript dependency, and a dev-only one. They build the release version, start a small stub BFF, and run the full flow with the mouse, then with the keyboard only. They also cover each error path: a 422, a 404, a 429, and a BFF that is down.

Third, the same tests can run against the production Docker image: point them at it with one environment variable, `E2E_BASE_URL`.

## Part 7 — Takeaways (9:15–10:00)

**On screen:** the three takeaways, then the path `apps/leptos`.

Three things to take away.

One: keep your models free of I/O. Let them answer "what should I send?" and "here is the result". This works in any language and any framework, and it made most of our logic testable without a browser.

Two: a strict compiler moves bugs earlier. A forgotten error kind, a missing field, UI code leaking into a model: none of them compile. But it does not check the browser parts, like focus, reactive tracking, or the dialog. Those still need end-to-end tests.

Three: the cost is real. A 186 KB download, slower builds, and fewer people on the team who can read it. For a todo app, plain JavaScript is the better trade. Rust in the browser pays off when you already have Rust logic to share, or heavy computation to run.

The code is in `apps/leptos`, with a README that maps every layer to its folder. Thank you. Questions?

## Backup: likely questions

Short answers for the Q&A; none of this is in the 10 minutes.

| Question | Short answer |
| --- | --- |
| Why client-side rendering, not server-side? | The plan requires static files behind nginx and nothing running on the server. Leptos supports SSR, but it would need a Rust server process. |
| Why not `leptos_router`? | It cannot hold a navigation for the unsaved-changes question, and every URL must be rewritten to one canonical form. `ui/nav.rs` does both in about 200 lines. |
| The whole store is one signal. Doesn't every change re-render everything? | No. Components derive small `Memo`s from it, and a memo only notifies when its own value changes. The list is a keyed `<For>`, keyed by id and `updatedAt`, so a reload re-renders only the rows that changed. |
| How do you stop XSS? | Leptos inserts text as text; we never set inner HTML. The CSP allows scripts only from our own origin, with no inline script, and network calls only to the BFF. |
| What happens on a panic? | `console_error_panic_hook` prints it to the console with a readable message. The release build uses `panic = "abort"` to keep the module smaller. The code avoids `unwrap` on anything that comes from the network. |
| Why no date library like `chrono`? | We only need calendar dates (`YYYY-MM-DD`) and "today in the local zone". A small `CalendarDate` type does that, and it keeps the module smaller. |
| Why is the draft in a model, not the UI? | The plan put editor state in the UI layer. We moved it into `EditorModel` so its rules (dirty, validation, save, 422 errors) are tested without a browser. The README lists this as a deliberate deviation. |
| What would you change? | Look at splitting the module, or loading the editor code later, to get closer to the size budget. And `actions.rs` could become smaller with one helper for the "ask model, send, hand back" pattern. |
