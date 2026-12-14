//! The backend's error type (docs/architecture.md D5, D9). Every command returns
//! it, and the frontend gets it as `{ kind, message }`.

use std::fmt::Display;

use serde::Serialize;

#[derive(Debug, thiserror::Error, Serialize, specta::Type)]
#[serde(tag = "kind", content = "message", rename_all = "camelCase")]
pub enum AppError {
    /// Something expected on disk or in the environment isn't there.
    #[error("{0}")]
    NotFound(String),
    /// A file or a request doesn't have the shape we need.
    #[error("{0}")]
    Invalid(String),
    /// Reading or writing a file failed.
    #[error("{0}")]
    Io(String),
    /// The database couldn't be opened or queried.
    #[error("{0}")]
    Db(String),
    /// Anything else that went wrong, already worded for the user.
    #[error("{0}")]
    Failed(String),
}

impl AppError {
    /// An I/O error, prefixed with what we were doing.
    pub fn io(doing: impl Display, e: std::io::Error) -> Self {
        Self::Io(format!("{doing}: {e}"))
    }
}

/// Domain code that still words its errors as strings: they reach the frontend
/// as `failed`.
impl From<String> for AppError {
    fn from(message: String) -> Self {
        Self::Failed(message)
    }
}

impl From<&str> for AppError {
    fn from(message: &str) -> Self {
        Self::Failed(message.to_string())
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        Self::Db(e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::Invalid(e.to_string())
    }
}

/// A lock whose holder panicked.
impl<T> From<std::sync::PoisonError<T>> for AppError {
    fn from(e: std::sync::PoisonError<T>) -> Self {
        Self::Failed(e.to_string())
    }
}

/// Lets `?` hand an `AppError` to domain code that still returns `Result<T, String>`.
impl From<AppError> for String {
    fn from(e: AppError) -> String {
        e.to_string()
    }
}
