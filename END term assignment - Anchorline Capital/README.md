# Anchorline Capital — AI news-driven paper-trading pilot

Built by **Adarsh Kulkarni** for the Term 2 end-term build (Anchorline Capital, 14–18 Dec 2026 pilot).

An autonomous system that reads company news, SEC filings and economic releases, decides whether a story is credible and tradable, trades a **$100,000 Alpaca *paper* account** inside hard risk rules, writes down *why* for every trade (with the source link), learns which sources deserve trust, emails a daily pre-market report and applies pilot-condition changes that arrive by email.

> **Paper money only.** Orders are sent solely to `https://paper-api.alpaca.markets`. Any other broker URL is refused at start-up (`assertPaperOnly`). There is no live-trading code path.

## What is real, and what needs your keys

Nothing is faked. If an integration is missing the console says so (red banner + `/api/health`) and that feature stays off.

| Capability | Needs | Without it |
|---|---|---|
| Broker, orders, P/L, equity curve | `ALPACA_KEY_ID`, `ALPACA_SECRET_KEY` (paper) | no trading |
| AI news reader & emailed-instruction parser | `ANTHROPIC_API_KEY` **or** `GEMINI_API_KEY` | clearly labelled keyword fallback (`engine: heuristic`), trades far less |
| Daily report + inbound rule changes | `MAIL_USER`, `MAIL_APP_PASSWORD` (Gmail app password; SMTP 465 + IMAP 993) | no email |
| SEC EDGAR | `SEC_USER_AGENT` with a contact address | stricter rate-limiting |
| Database | `DATABASE_URL` (Neon Postgres) | app cannot run |

News sources ingested live: SEC EDGAR 8-K filings (with exhibit text), Alpaca news, PR Newswire, Federal Reserve press releases. (GlobeNewswire blocks cloud servers with a 403, so it is not used.)

## How a trade is decided

1. **Ingest** → dedupe, skip stale items (>20 h).
2. **Analyse** (Claude, structured tool output, injection-aware prompt): event type, direction, magnitude, "already priced in", credibility, and a **verbatim evidence quote that is verified against the source text** — no quote, no trade.
3. **Score** = magnitude × confidence × (1 − priced-in) × freshness × (0.4 + credibility); credibility = 65 % learned source trust + 35 % model read.
4. **Risk gate** (ordered, each rejection stored with a code and reason): halted, window, market hours, entry window, long-only, evidence, confidence, score, source link, exclusions, duplicates, position/day caps, daily loss limit, cash reserve.
5. **Size**: 3 %…max % by conviction, never above the **10 % hard cap**, sized on the limit price, cash floor ≥ 5 % (default 15 %).
6. **Execute**: bracket limit order (stop −4 %, target +8 %); unfilled entries are cancelled after 10 min.
7. **Exit**: stop / target, **time exit before the close of trading day 3**, last-pilot-day flatten, adverse follow-up news, rule change, cap breach, kill-switch.
8. **Learn**: each closed trade updates the originating source's Beta(α,β) trust, measured *relative to SPY* so a rising market doesn't flatter anyone. History is stored and shown.

Hard limits (10 % per stock, 3 trading days, 5 % cash floor) cannot be loosened by email or by the console.

## Three views

* **Console** (Karthik): overview, stocks (clickable cards → price chart with buys/sells), trade ledger (filters, date ranges, drawer + full page with written justification, score breakdown, lifecycle, order log), news intelligence (expandable explanations), source trust, conditions & mail, system & running cost, access links, ⌘K palette.
* **Brief** (Mr Anand): one plain-language page — are we up, versus the market, cash safe, rules holding.
* **Family**: one representative family's share (illustrative allocation — clearly labelled; not real client data).

## Email

* **Out:** a pre-market report every day (08:30 ET = 19:00 IST) — also on quiet days, with the reason nothing was traded.
* **In:** IMAP polled every tick. Only `AUTHORIZED_SENDER` (`squad_1@pg27.mesaschool.co`) with passing SPF/DKIM/DMARC is obeyed. An LLM (offline heuristic fallback) turns free text into validated changes, applies them within the hard envelope, and replies with what was applied or refused. `STOP` / `PAUSE` / `RESUME` work too.

## Run it

```bash
cp .env.example .env.local   # fill in values (never commit)
npm install
npm run db:migrate           # creates tables + seeds defaults in the Neon DB named by DATABASE_URL
npm run dev
npm test                     # unit tests (sizing, scoring, gate, calendar, email parser)
```

Offline broker mock for local development only (refuses to run in production): `npx tsx scripts/dev/mock-alpaca.ts` and `npx tsx scripts/dev/tick.ts tick`.

## Deploy & automation

* Vercel project root: `END term assignment - Anchorline Capital`. Environment variables: see `.env.example`.
* **Sign-in:** no passcodes — `/login` opens a view directly. Karthik's write actions (kill-switch, rule edits, manual runs) ask for a control code (`KARTHIK_PASSCODE`).
* **Scheduler:** `.github/workflows/scheduler.yml` calls `POST /api/cron/tick` every 5 min. With the optional repo secret `CRON_SECRET` it is authenticated; without it the endpoint accepts a keyless heartbeat throttled to one run per 4 minutes. A daily Vercel cron is kept as a fallback (Hobby plan limit). `runTick` is lease-locked, so overlapping calls are harmless.
* **Watchdog:** `.github/workflows/watchdog.yml` fails (→ email) if `/api/health` is not `ok`.
* Scheduled workflows only run from the repository's **default branch**.

## Layout

```
db/schema.sql            Postgres schema        src/lib/engine/   scoring, gate, sizing, entries, exits, sync, learn, tick
src/lib/ingest/          SEC, Alpaca, RSS       src/lib/analyst/  LLM + fallback analyst
src/lib/mail/            SMTP, IMAP, commands   src/app/          landing, console, brief, family, API routes
tests/                   vitest                 scripts/          migrate + dev-only mock broker
```
