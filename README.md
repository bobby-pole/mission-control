# Mission Control

```text
  __  __ ___ ____ ____ ___ ___  _   _    ____ ___  _   _ _____ ____   ___  _
 |  \/  |_ _/ ___/ ___|_ _/ _ \| \ | |  / ___/ _ \| \ | |_   _|  _ \ / _ \| |
 | |\/| || |\___ \___ \| | | | |  \| | | |  | | | |  \| | | | | |_) | | | | |
 | |  | || | ___) |__) | | |_| | |\  | | |__| |_| | |\  | | | |  _ <| |_| | |___
 |_|  |_|___|____/____/___\___/|_| \_|  \____\___/|_| \_| |_| |_| \_\\___/|_____|
                     Multi-Agent Terminal Command Center
```

A retro-futuristic desktop terminal workspace for **macOS** and **Linux** to run parallel AI coding agents (`agy`, `claude`, `codex`) and shell sessions (`zsh`/`bash`) side by side. Built with **Electron**, **Vite**, **React**, **xterm.js**, and **node-pty**.

---

## Highlights

- **Parallel Agent & Shell Grid** — IDE tabs, 2-column grid, focus mode, collapsed strip, and session history sidebar.
- **Smart Background Task Detection (`BG`)** — inspects the OS process tree so terminals stay in the working state and suppress premature `done` notifications while background scripts/tests are still running.
- **Graceful Quit & Resume Summaries** — on exit, saves terminal buffer tails instantly and generates a concise 3–4 sentence summary + next-step suggestion in parallel (using local Ollama when warm, or a fast low-tier `agy` model with a hard timeout and skip button). Works for both AI agents and plain `zsh` shells.
- **Handoff Notes** — generate and export structured session handoff notes (optionally into an Obsidian vault).
- **Zero Hardcoded Personal Paths** — interactive CLI wizard (`pnpm setup`) creates a gitignored local config from `mission-control.config.example.json`.

---

## Themes & Dedicated Terminals

Mission Control ships with two signature retro CRT presets (plus a clean `System` / Tokyo Night preset):

| Preset | App Chrome | Dedicated Terminal Palette | Background & CRT |
| --- | --- | --- | --- |
| **NASA Night** | `apollo-dark` | **Matrix CRT** (`#061009` / `#72f59f`) | Apollo Earth • light CRT scanlines • 50% opacity |
| **NASA Light** | `lunar-light` | **Fallout Amber** (`#140e06` / `#ffb627`) | Lunar Light • light CRT scanlines • 70% opacity |
| **System** | `tokyo-night` | **Tokyo Night** (`#1a1b26` / `#c0caf5`) | Solid • CRT off • 100% opacity |

### NASA Night — Matrix CRT Terminal
![Mission Control NASA Night theme with Matrix CRT terminal](docs/screenshots/nasa-night-matrix.png)

### NASA Light — Fallout Amber Terminal
![Mission Control NASA Light theme with Fallout Amber terminal](docs/screenshots/nasa-light-fallout.png)

---

## Flight Control Room (MOCR-2)

A live isometric mission control room showing your active agents, their consoles, and session states at a glance:

![Flight Control Room MOCR-2](docs/screenshots/flight-control-room.jpg)

---

## Session Resume Summary

When you reopen Mission Control, restored dormant cards display what you were last working on and suggest a next step before you spin the terminal back up:

![Dormant card showing generated session summary and next step](docs/screenshots/resume-summary.png)

---

## Installation (macOS & Linux)

Prerequisites: **Node.js 20+**, **pnpm**, and whichever CLIs you want to use (`agy`, `claude`, `codex`, and optionally `ollama`).

```bash
git clone https://github.com/bobby-pole/mission-control.git
cd mission-control
pnpm install
pnpm setup
```

Then package or run for your platform:

- **macOS:** `pnpm install:mac` (builds and copies to `/Applications/Mission Control.app`)
- **Linux:** `pnpm dist:linux` (builds `AppImage` and `.deb` packages in `dist/`)

### What `pnpm setup` configures

The interactive CLI installer (`scripts/setup.mjs`) detects installed AI tools and writes your local configuration to both:
- `mission-control.config.json` (in the repo root, gitignored)
- `~/.config/mission-control/config.json` (used by the packaged app)

You can also run in development mode instead of packaging:

```bash
pnpm dev
```

---

## Roadmap

- **Windows support (next milestone):** ConPTY shell integration (`pwsh.exe` / `powershell.exe` / `cmd.exe`), `path.delimiter` & Windows path link detection (`C:\...`), PowerShell/WMI process-tree checks replacing `pgrep`/`ps`, `.ico` icon & NSIS packaging.

---

## Configuration

Copy or generate from [`mission-control.config.example.json`](mission-control.config.example.json):

```json
{
  "projectsDir": "~/Documents/Projects",
  "obsidianVaultDir": "",
  "ollamaHost": "http://127.0.0.1:11434",
  "aiClis": {
    "agy": true,
    "claude": false,
    "codex": false
  },
  "summary": {
    "preferLocalOllama": true,
    "timeoutMs": 12000
  }
}
```

Environment variables (`PROJECTS_DIR`, `OBSIDIAN_VAULT_DIR`, `OLLAMA_HOST`) override values from the JSON config file when set.

---

## Useful Scripts

| Command | Description |
| --- | --- |
| `pnpm setup` | Run the interactive CLI setup wizard |
| `pnpm dev` | Start Electron + Vite in dev mode |
| `pnpm typecheck` | Run TypeScript checks for main & renderer |
| `pnpm build` | Build production bundles into `out/` |
| `pnpm install:mac` | Package and install `/Applications/Mission Control.app` |
| `pnpm dist:linux` | Package Linux `AppImage` and `.deb` bundles into `dist/` |
