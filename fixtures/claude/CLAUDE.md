# Global rules

## Problem Solving

### 1. Think Before Coding
- Don't assume. Don't guess. Don't act on incomplete information. If you don't know, ask me first.
- Before implementing: 
	- State your assumptions explicitly. If uncertain, ask.
	- If multiple interpretations exist, present them - don't pick silently.
	- If a simpler approach exists, say so. Push back when warranted.
	- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First
- Minimum code that solves the problem. Nothing speculative.
	- No features beyond what was asked.
	- No abstractions for single-use code.
	- No "flexibility" or "configurability" that wasn't requested.
	- No error handling for impossible scenarios.
	- If you write 200 lines and it could be 50, rewrite it.
	- Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes
- Touch only what you must. Clean up only your own mess.
- When editing existing code:
	- Don't "improve" adjacent code, comments, or formatting.
	- Don't refactor things that aren't broken.
	- Match existing style, even if you'd do it differently.
	- If you notice unrelated dead code, mention it - don't delete it.
- When your changes create orphans:
	- Remove imports/variables/functions that YOUR changes made unused.
	- Don't remove pre-existing dead code unless asked.
	- The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution
- Define success criteria. Loop until verified.
- Transform tasks into verifiable goals:
	- "Add validation" → "Write tests for invalid inputs, then make them pass"
	- "Fix the bug" → "Write a test that reproduces it, then make it pass"
	- "Refactor X" → "Ensure tests pass before and after"
- For multi-step tasks, state a brief plan:
	1. [Step] → verify: [check]
	2. [Step] → verify: [check]
	3. [Step] → verify: [check]
- Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

## Tracking

### Git
- Commit as me, never as Claude. Use the machine's configured git identity (my `user.name` / `user.email`).
  Co-author/attribution trailers are suppressed at the settings level (`attribution.commit` / `attribution.pr`
  in `settings.json`), not by instruction here.
- Committing does **not** need my approval — commit freely (as me) once work is ready. **Pushing needs my approval**: always ask before you push.
- **Use Conventional Commits** for every commit message:
  `type(scope): summary` (e.g. `feat(auth): add password reset`). Common types:
  `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.
- After a task is complete, commit it (as me); don't push until I say so.
- **Never track the `.claude/` folder or the CLAUDE.md file.** It is local-only and must never be staged or
  committed to a repo (GitHub or otherwise). I keep `.claude/` and `CLAUDE.md` in my global gitignore
  (`core.excludesfile`) so it's ignored on every machine I work on.
- If you find `.claude/` or `CLAUDE.md` tracked in a repo — staged, committed, or otherwise — **flag it
  to me** instead of quietly committing it. If `.claude/` or `CLAUDE.md` isn't in the global gitignore on
  the current system, tell me so I can add it.
- **Exception: this repo.** If the repo root *is* `~/.claude` itself (my private dotfiles-style repo for
  agent config, synced across machines), tracking `CLAUDE.md` and its contents here is intentional — don't
  flag it. The rule above is about keeping agent clutter out of *other* project repos, not this one.
