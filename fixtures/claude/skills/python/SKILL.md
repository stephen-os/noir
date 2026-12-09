---
name: python
description: House Python style for writing and documenting code — formatting, typing, naming, module structure, errors, logging, tooling, and docstrings. Use whenever writing or modifying Python in this codebase's style.
disable-model-invocation: true
---

# Python Style Guide

House rules for writing and documenting Python. Match an existing file's local
convention first; apply these where none is set. Target modern CPython (3.11+).

## Formatting

- **Format with `ruff format`** (Black-compatible): 4-space indent, 88-column
  soft limit, double quotes. Never hand-format what the formatter owns.
- **Lint with `ruff`**; treat its errors as build failures, not suggestions.
- One statement per line; no semicolons. End every file with a trailing newline.
- Prefer f-strings over `%` and `.format()`. No f-string without a placeholder.

## Typing

Type everything that crosses a function boundary — it is the first line of testing.

- **Annotate all public function signatures** (params + return). Local variables
  only when inference is unclear.
- Run **`mypy`/`pyright` in a strict-ish mode**; a passing type check gates merge.
- Prefer precise types: `Sequence`/`Mapping` over `list`/`dict` for read-only
  params; `X | None` over bare `Optional`. Use builtin generics (`list[int]`),
  not `typing.List`.
- Model closed sets with `enum.Enum`/`StrEnum`; structured records with
  `@dataclass(slots=True)` or `pydantic` — not loose dicts.
- Avoid `Any`. When unavoidable, isolate it at the boundary and cast back fast.

## Naming

| Kind | Convention | Example |
|------|-----------|---------|
| Modules / packages | short lowercase, `snake_case` | `order_service` |
| Classes / exceptions | PascalCase | `OrderService`, `RetryError` |
| Functions / methods / vars | snake_case | `fetch_order()` |
| Constants | SCREAMING_SNAKE | `MAX_RETRIES` |
| Type variables | short PascalCase | `T`, `KeyT` |
| Internal (non-public) | single leading underscore | `_cache` |

- One leading underscore means "package-private"; reserve dunders for the data
  model. Never use two leading underscores for privacy (name-mangling is not it).

## Structure & Imports

- **Absolute imports**, grouped stdlib → third-party → local, one per line
  (`ruff`/`isort` orders them). No wildcard `from x import *`.
- Keep modules cohesive and small; a module is a namespace, not a junk drawer.
- Guard scripts with `if __name__ == "__main__":` and a thin `main()`.
- Prefer pure functions; push side effects (I/O, global state) to the edges.

## Errors & Exceptions

- **Raise specific exceptions**, never bare `Exception`. Define a small domain
  exception hierarchy when callers need to distinguish failures.
- **Catch narrowly** and only what you can handle. Never `except:` /
  `except Exception: pass` — re-raise or log with context.
- Preserve chains with `raise NewError(...) from err`.
- Use `contextlib`/`with` for cleanup; don't hand-roll try/finally for resources.
- Validate inputs at the boundary; assert only for internal invariants that
  *cannot* fail if the code is correct — never for user input or I/O.

## Logging

- Use the **`logging` module** with a module-level `logger = logging.getLogger(__name__)`.
  Never `print()` for diagnostics.
- Log with **lazy `%`-args**, not f-strings: `logger.info("loaded %d rows", n)`.
- Pick the right level (debug/info/warning/error) and let the app configure
  handlers; libraries must not configure the root logger.

## Tooling & Dependencies

- **Pin an interpreter and lockfile.** Prefer `uv` (or Poetry) with a committed
  lock; a bare `requirements.txt` must still be pinned.
- Never install into system Python; use a project venv.
- Tests with **`pytest`**: plain `assert`, fixtures over setup methods,
  parametrize edge cases.

## Documentation

Minimal and high-signal — good names and types beat comments.

- **Docstring non-trivial public functions/classes/modules**: a one-line summary,
  then args/returns/raises only where not obvious from the signature. Skip
  docstrings on self-documenting one-liners.
- **Explain *why*, not *what*** — intent, constraints, non-obvious trade-offs.
- Use `# TODO(name):` / `# NOTE(name):` for follow-ups and rationale.
- No commented-out code, no file-header banners, no fix-or-history narration.
