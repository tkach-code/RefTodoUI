# How the Rust and Leptos todo app works

Leptos demo

## Part 1 - Intro

A tool called Trunk compiles our Rust into one WebAssembly module, plus a small JavaScript file that loads it. nginx serves those files from a Docker container. Leptos renders the page in the browser; there is no server-side rendering.

## Part 2 — Layers

src/
  domain/      pure rules
  api/         BffClient
  models/      TodoStore
  routes.rs    the route table
  ui/          Leptos components

The layers are the same as in every version: domain, API client, store, UI.

The domain is pure functions, like `validate_draft`. Rust strings count bytes, so we count characters on purpose: an emoji is one character, as the API expects.

The API client, `BffClient`, is the only code that sends HTTP. Every failure becomes an `ApiError` with one of six kinds: validation, not found, rate limited, unauthorized, unavailable, or bug. In Rust that is an enum, and `match` must handle every kind, or the code does not compile.

The models are the most interesting part. `TodoStore` and `EditorModel` never do I/O themselves. They are state machines. You ask the store "I want to load this page", and it answers with a token: "send this request". When the response arrives, you hand it back with the token. The store decides whether it still applies. The model owns all the rules; it just never touches the network.

The UI holds each model in a Leptos signal, which is a reactive box. Components read signals, and Leptos updates exactly the DOM nodes that depend on them. No virtual DOM, no re-rendering whole components. And `ui/actions.rs` is the glue: ask the model, call the client, hand the result back.
