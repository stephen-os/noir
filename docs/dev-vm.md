# Developing noir in an isolated VM

noir reads and **writes** the live `~/.claude` — it merges hook entries into
`~/.claude/settings.json`, writes `~/.noir/*`, tails `~/.claude/projects/*.jsonl`,
and stores its SQLite DB (`agents.db`) under `%APPDATA%\com.noir.app`. Running
dev/test builds on your real machine therefore risks mutating the Claude config
you use every day, and lets any agent noir spawns touch your real system.

This doc sets up a **Windows 11 VM** as the development environment so none of
that can reach the host. Everything noir touches resolves from the *VM user's*
profile, which is a separate OS install on a separate virtual disk.

> **Why a VM and not a container / env vars?** noir resolves every path through
> `dirs::home_dir()`, which on Windows calls the `SHGetKnownFolderPath` Known
> Folder API — it ignores `USERPROFILE`/`HOME`, so env-var redirection can't move
> noir's reads/writes. And it's a WebView2 GUI app, so it can't run in Docker.
> The only way to run the *unmodified* binary against an isolated `~/.claude` is a
> separate OS user — cleanest as a VM, which also contains the whole system.

## What's in this kit

| File | Purpose |
|------|---------|
| `scripts/vm-provision.ps1` | Installs the toolchain (Git, Node LTS, Rust MSVC + VS C++ Build Tools, WebView2, `claude` CLI). |
| `scripts/seed-claude-fixture.ps1` | Seeds a throwaway `~/.claude` + `~/.noir` and a demo project with history. |
| `fixtures/claude/` | The static fixture content the seed script copies in. |

Both scripts **refuse to run unless they detect a VMware VM** (via
`Win32_ComputerSystem`). That guard is what stops the seed script from ever
overwriting your real `~/.claude` on the host.

## Host prerequisites

- **VMware Workstation Pro 26H1** (free for personal use).
- A **Windows 11 ISO** — <https://www.microsoft.com/software-download/windows11>,
  the "Download Windows 11 Disk Image (ISO)" section.

## 1. Create the VM

1. VMware → **Create a New Virtual Machine** → **Typical**.
2. Choose **"I will install the operating system later"** (decline Easy Install —
   you want to control the out-of-box setup for the local-account step below).
3. Guest OS: **Microsoft Windows → Windows 11 x64**. VMware adds a virtual TPM and
   Secure Boot automatically; when prompted to **encrypt** the VM, pick **"Only
   the files needed to support a TPM"** and set a password you'll remember.
4. Resources: **4 CPUs**, **8 GB RAM** (more if the host allows — Rust builds are
   heavy), **80 GB disk** (single file or split, thin/expanding is fine).
5. Edit VM settings → **CD/DVD** → point it at the downloaded Windows 11 ISO →
   ensure **Connect at power on** is checked. Power on.

## 2. Install Windows 11 (local, throwaway account)

- Skip the product key prompts — choose **"I don't have a product key"**.
  Unactivated Windows runs fine for a dev VM (watermark only).
- Pick any edition (Pro or Home — doesn't matter here).
- To avoid being forced into a Microsoft account, at the first OOBE screen press
  **Shift+F10** to open a command prompt, run:

  ```
  start ms-cxh:localonly
  ```

  …which opens the local-account creation flow directly. (On older builds the
  equivalent is `oobe\bypassnro`, which reboots OOBE into an offline path.)
  Create a simple local user — this is the VM's throwaway identity.

## 3. Install VMware Tools

VM menu → **Install VMware Tools** → run the installer inside the guest → reboot.
This enables clipboard sharing, proper display scaling, and (optional) shared
folders.

## 4. Get the code (clone inside the VM)

Open an **Administrator** PowerShell in the VM:

```powershell
winget install --id Git.Git --exact --silent --accept-package-agreements --accept-source-agreements
git clone https://github.com/stephen-os/noir.git
cd noir
```

> Prefer not to use GitHub in the VM? Enable a one-time VMware **shared folder**,
> copy the repo in, then move it to a VM-local path (e.g. `C:\dev\noir`) before
> building — don't build directly on the shared folder; Rust/`node_modules` over
> shared folders is slow and flaky.

## 5. Provision the toolchain

Still in the elevated PowerShell, from the repo root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\vm-provision.ps1
```

This installs Node LTS, the Rust MSVC toolchain + the VS C++ Build Tools (the
big one), WebView2, and the `claude` CLI. **Close and reopen PowerShell**
afterwards so the updated PATH takes effect.

## 6. Seed a throwaway ~/.claude and log in

```powershell
.\scripts\seed-claude-fixture.ps1
claude            # log in once, inside the VM — this auth lives only in the VM
```

The seed gives you a demo project (with history + token usage), a sample
slash-command, a skill, and valid `settings.json` / `CLAUDE.md`, so noir's
Workspaces, Threads, Usage, and CLAUDE.md views all show realistic data. Re-run
with `-Force` to reset the fixtures.

## 7. Build & run

```powershell
npm install
npm run build        # required before tauri dev (no frontend hot-reload)
npm run tauri dev
```

## 8. Snapshots = your dev vs. test separation

Once provisioned, seeded, and `claude` is logged in, take a VMware **snapshot**
named e.g. `baseline-clean`. Then:

- **Dev**: work off the live VM; let it accumulate state.
- **Test / throwaway**: before a run that you want pristine (or that might let an
  agent make a mess), **revert to `baseline-clean`**. You're back to a known-good
  `~/.claude` + `agents.db` in seconds, every time.

Take a fresh snapshot after any deliberate toolchain or fixture change you want
to keep.

## Isolation notes

- `agents.db` lives at `%APPDATA%\com.noir.app\agents.db` — the VM user's, so it's
  isolated from your host's installed noir automatically.
- Toggling hooks in noir writes `~/.noir/hooks/*` and merges into the VM's
  `~/.claude/settings.json` — all inside the VM.
- **Never** map your real host `~/.claude` into a VMware shared folder. Keep shared
  folders for ferrying out artifacts/screenshots/logs only.
