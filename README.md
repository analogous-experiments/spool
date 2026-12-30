# Spool

*by [Slinky](https://slinky.so)*

![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)

Spool is an open-source TUI for SEC filings paired with historical precedents. It is powered by [Slinky](https://slinky.so), the precedent search engine for finance.

![Spool terminal demo](./assets/spool-demo.gif)

## What Spool Does

- **Filters recent public-tech SEC filings:** Surfaces substantive 8-K and periodic disclosures while stripping routine noise (Form 4s, comp-committee boilerplate, OTC PR wrappers).
- **Matches every filing to historical precedents:** Groups each filing by the corporate move behind it (such as M&A, capital markets, restructuring, or regulatory actions) and labels cohort scope honestly (`FULL COHORT` vs `MATCHED SAMPLE`) alongside outside-industry vs direct-peer counts.
- **Displays `wire_v2` Tension Cards with `wire_v1` fallback:** Filing and precedent dossiers lead with structured `BIND / LEVER / TRADEOFF / TRAJECTORY` Tension Card rows (omitting any `null` or empty slot cleanly) and fall back seamlessly to `wire_v1` structural predicate pills when tension fields are absent.
- **Drills into every precedent case:** Press `Enter` on any filing to read its full disclosure and cohort, then select any of the top 4 precedents (`j`/`k` or `1`–`4`) and press `Enter` again to inspect **why it matched**, its chronological SEC filing timeline (with direct EDGAR links), and its unpooled `Pre → During → Post` financial table.
- **Pipes straight into scripts, Slack, or AI research:** Open filings on SEC EDGAR (`o` or clickable terminal links), copy a shareable Markdown precedent card (`s`), pipe JSON/Markdown via CLI flags, or copy a pre-filled Slinky MCP prompt (`c`) for Claude, ChatGPT, or Cursor to inspect the full cohort beyond Spool's top 4 precedents.

## Install & Run

Requires Node.js >= 20. No account is required to browse the feed.

```bash
npx @slinky-so/spool
```

Or install globally:

```bash
npm install -g @slinky-so/spool
spool
```

From source:

```bash
git clone https://github.com/analogous-experiments/spool.git
cd spool
npm install && npm run build && npm link
spool
```

## Scriptable Output

```bash
spool --json       # pipe into jq or custom scripts
spool --markdown   # export a clean Markdown table
```

## Keybindings

| Key | Action |
| --- | --- |
| `j` / `k` (or `↓` / `↑`) | Move through filings, select precedents in a dossier, or scroll full case text |
| `Enter` | Open filing dossier → drill into the selected historical precedent |
| `Esc` / `Backspace` / `h` | Step back a screen / clear active search |
| `[` / `]` | Step to previous / next filing (or previous / next precedent case) |
| `1`–`4` | Select a precedent (in filing dossier) or open a milestone SEC filing (in case dossier) |
| `/` | Search loaded filings by ticker, company, or keyword |
| `f` | Filter by filing type (`0` clears filter) |
| `o` | Open active filing or precedent on SEC EDGAR |
| `s` | Copy a shareable Markdown precedent card |
| `c` | Copy a pre-filled Slinky MCP prompt (or `get_case_details` prompt inside a precedent) |
| `l` | Account / Sign in (optional) |
| `r` | Refresh |
| `q` | Quit |

## Sign In (Optional)

Spool loads the filings feed immediately without signing in. You can optionally connect your Slinky account (`l` inside Spool, or via CLI) for account-linked features as they roll out:

```bash
spool login    # pass --no-open or SPOOL_NO_BROWSER=1 to print link only
spool status
spool logout
```

Credentials are stored locally at `~/.spool/credentials.json` (`0600`).

## Scope & Going Deeper

Spool's live wire covers recent public-tech SEC filings paired with top ranked historical precedents. For custom ticker lookups, watchlists, all-sector cohorts, and deep multi-case research inside Claude, ChatGPT, Excel, or Cursor, connect Slinky MCP at `https://mcp.slinky.so/mcp` ([slinky.so](https://slinky.so)).

## License

[MIT](./LICENSE)
