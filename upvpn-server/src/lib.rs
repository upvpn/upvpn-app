//! Client of the UpVPN server's REST API, over TLS 1.3.

pub mod endpoint;
pub mod rest;

pub use rest::{RestError, ServerApi, ServerApiNoAuth, StaticToken, TokenProvider};
