pub mod error;
pub mod types;

#[cfg(target_arch = "wasm32")]
pub mod client;

pub use error::{ApiError, ErrorKind, error_message};
pub use types::{Counts, Meta, PAGE_SIZE, ViewPage, ViewQuery};
