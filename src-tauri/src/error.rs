//! The backend's error type (docs/architecture.md D9).

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    /// Something expected on disk or in the environment isn't there.
    #[error("{0}")]
    NotFound(String),
}

/// Lets `?` hand an `AppError` to commands that still return `Result<T, String>`.
impl From<AppError> for String {
    fn from(e: AppError) -> String {
        e.to_string()
    }
}
