//! The backend's error type (docs/architecture.md D9).

use std::fmt::Display;

#[derive(Debug, thiserror::Error)]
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
}

impl AppError {
    /// An I/O error, prefixed with what we were doing.
    pub fn io(doing: impl Display, e: std::io::Error) -> Self {
        Self::Io(format!("{doing}: {e}"))
    }
}

/// Lets `?` hand an `AppError` to commands that still return `Result<T, String>`.
impl From<AppError> for String {
    fn from(e: AppError) -> String {
        e.to_string()
    }
}
