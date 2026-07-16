# NightWatch Live

Read-only live token intelligence from [NightWatch](https://nightwatch-v1-frontend.onrender.com),
pulled straight into your own Obsidian vault. Type a ticker, get a maintained
knowledge-graph note — grade, exchange listings, transfer status, event
timeline — as plain markdown you own, next to your own research.

> **This plugin is read-only and informational.** It fetches published notes; it
> never sends your vault anywhere. NightWatch trading content is **PAPER /
> simulated**. Nothing here is financial advice.

---

## What it does

- **NightWatch: Fetch token note** — prompts for a ticker (or uses the current
  editor selection), fetches `GET /kg/{TICKER}.md`, and writes it to
  `NightWatch/{TICKER}.md` in your vault.
- **NightWatch: Refresh all** — re-fetches every note under your target folder,
  politely: sequential, 2-second spacing, automatic back-off when the server
  says `429`.
- **Your prose is safe.** Fetched content lives inside
  `<!-- nw:auto:begin -->` … `<!-- nw:auto:end -->` markers. On refresh the
  plugin rewrites **only** what's between the markers. Anything you write above
  or below survives forever — the same machine-region / human-region convention
  the Thusus Vault uses. If a file has no markers (or damaged ones), the plugin
  **appends** a fresh block rather than risk touching your text.

### Free vs Pro

| Tier | How | Data |
|---|---|---|
| **Free** | no key | Ring-0 fields, delayed / rate-limited |
| **Pro** | paste a key in settings (sent as `X-NW-User-Key`) | fresh (~10s) + deeper fields |

Set the API base, Pro key, target folder, and an optional auto-refresh interval
(off / every 30 min / manual only) in **Settings → NightWatch Live**.

---

## Install

This plugin is **not** in the Obsidian community plugin directory yet (a later,
separately-approved step). Install it one of two ways:

### A) BRAT (recommended for updates)

1. Install the community plugin **BRAT** (Beta Reviewer's Auto-update Tool).
2. BRAT → *Add Beta plugin* → enter `jamboree777/nightwatch-live`.
3. Enable **NightWatch Live** in *Settings → Community plugins*.

BRAT will keep it updated as new releases are tagged.

### B) Manual

1. Download `main.js`, `manifest.json` (and `styles.css` if present) from a
   [release](https://github.com/jamboree777/nightwatch-live/releases), or build
   locally (see below).
2. Copy them into your vault at:
   `<YourVault>/.obsidian/plugins/nightwatch-live/`
3. Reload Obsidian and enable **NightWatch Live** in *Settings → Community plugins*.

---

## Build from source

```bash
npm install
npm run build      # tsc typecheck + esbuild production bundle -> main.js
npm test           # unit tests (marker-merge + URL/header/429 logic)
npm run dev        # watch mode
```

Requires Node 18+.

---

## Data & honesty notes

- **Informational only.** Grades, transfer flags, and event notes describe what
  NightWatch observed; they are not trading signals and not financial advice.
- **PAPER fund.** Any journal / trade content referenced by NightWatch is
  paper-traded / simulated and labelled as such.
- **Freshness.** Free-tier data may be delayed and rate-limited. A `429` means
  you've hit the free rate limit — wait, or add a Pro key.
- **Content license.** Fetched note content is published by NightWatch / Thusus
  under **CC BY-NC-SA 4.0** — keep attribution, non-commercial, share-alike. The
  plugin *code* in this repo is MIT (see `LICENSE`).
- **API terms:** <https://nightwatch-v1-api.onrender.com> · a forked/clipped note
  goes stale; the live note is always at `/kg/{TICKER}.md`.

---

## Screenshots

_Placeholder — add once running in a live vault:_

- `docs/screenshot-fetch.png` — Fetch command + ticker prompt
- `docs/screenshot-note.png` — a rendered `NightWatch/BTC.md` with user prose above the auto block
- `docs/screenshot-settings.png` — settings tab (API base / Pro key / folder / auto-refresh)

---

## Privacy

The plugin makes outbound `GET` requests to your configured API base only. It
sends the ticker in the URL and, if set, your Pro key as a header. It does not
read, upload, or transmit any other vault content.
