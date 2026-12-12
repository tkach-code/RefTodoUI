pub mod api;
pub mod config;
pub mod domain;
pub mod models;
pub mod routes;

#[cfg(target_arch = "wasm32")]
pub mod ui;
