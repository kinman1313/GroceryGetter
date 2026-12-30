# GroceryGetter · The Inflation Buster

Tell it your macros, household size, diet and weekly budget. It reads every weekly grocery circular within 5 miles, normalizes every price to cents per ounce, builds a 7-day meal plan strictly from items that are heavily discounted this week, and hands you an aisle-by-aisle shopping list your whole household checks off together.

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Drizzle + SQLite/Turso · Claude (optional) · Stripe (optional)

## What's inside

| Area | What it does |
| --- | --- |
| **Circular ingestion** | Pulls the live weekly ads for a ZIP from the Flipp circular network (the same JSON the retailer web flyers load), the Kroger Products API (Kroger, Ralphs, Fred Meyer, King Soopers…), and admin-uploaded PDF/image flyers (pdf-parse + tesseract OCR) for independents. Stores are discovered with OpenStreetMap; ZIPs are geocoded with Zippopotam/Nominatim. |
| **Price normalization** | 131-product canonical catalog with synonyms (English + Spanish) and exclusion terms. Parses "2 for $5", BOGO, "buy 2 get 1", "$1.99/lb", "% off", multipacks, size ranges, loyalty-card / digital-coupon / limit conditions. Produces price per oz / fl oz / count and discount vs. each product's typical price. Tested on a 4,400-item real circular corpus. |
| **Planner** | Deterministic solver: enumerates store subsets (travel cost modelled), fills every meal slot with recipes scored on cost, share of ingredients on deal, macro fit, variety, pantry overlap, then local-searches on true package-rounded list cost. Weeknight meals respect the household's cook-time limit (slow cookers count only hands-on time); weekend dinners may run up to 3 hours, and one is steered toward a steak, roast or braise while the week stays in budget (switchable in Settings). 7 days × 1–4 meals × household size. Only items ≥20% below typical count as deals. Optional Claude pass (structured output) proposes swaps and writes the explanation; swaps are re-costed and rejected if they bust the budget. |
| **Shopping list** | Aggregates ingredients across the week, rounds to real packages / quarter pounds, pairs BOGO, separates long-lived pantry staples from this week's spend, groups by store → aisle. Live-synced across the household (versioned polling), manual items, "deal from the ad" items, check-offs with who checked. |
| **Pantry memory** | Items you own are skipped; staples bought on a trip are remembered automatically. |
| **Households** | Invite codes, shared plan/list/pantry, join/leave, trip history. |
| **Community verification** | Thumbs up / sold out / deal dead votes; three negative reports retire a deal for everyone. |
| **Monetization** | Free: deals, list, pantry, household. Pro ($5/mo via Stripe Checkout + webhooks, with a sandbox mode when Stripe isn't configured): meal plan, macros, aisle list. Every new account gets 4 weeks of Pro free, no card needed (`PRO_TRIAL_DAYS` in `src/lib/auth/access.ts`); subscribing mid-trial keeps the days left (Stripe `trial_end`), and the admin console counts trials separately from paid Pro. Cart handoff with affiliate tracking: Instacart Developer Platform (shoppable list) with search-link fallback, Walmart affiliate link, Kroger OAuth add-to-cart. CPG sponsorships: a brand is injected into plans only at price parity, with impression counting and CPM accounting in the admin console. |
| **Viral loop** | "Receipt Flex": every finished trip gets a public share page and a 1200×630 PNG card (satori + resvg) with the exact savings and menu. |
| **Admin** | KPIs, funnel, ingestion runs per ZIP, run ingestion now, flyer upload, sponsorship CRUD. |
| **Ops** | Vercel cron: Tuesday night full ingest for every active ZIP (so Wednesday's ads are ready), daily refresh, housekeeping. Lazy ingest the first time any ZIP is used. |

## Quick start

```bash
npm install          # also copies .env.example → .env
npm run setup        # migrate SQLite + seed catalog/recipes + fetch demo circulars for 60614
npm run dev          # http://localhost:3000
```

Sign up, enter a ZIP, and the app fetches that ZIP's live circulars on the spot (10–20 s the first time). With no network the demo circulars keep everything working.

To become an admin (and get Pro for free), put your email in `ADMIN_EMAILS` before signing up. Without Stripe keys, "Upgrade to Pro" is an instant sandbox toggle locally and on preview deployments; on the production deployment Pro stays closed until Stripe is configured. Accounts listed in `ADMIN_EMAILS` always get admin + Pro.

### CLI tools

```bash
npm run ingest -- 60614 --sources=flipp,kroger,demo --radius=5   # pull circulars for a ZIP
npm run plan -- 60614 --budget=75 --people=4 --meals=3 --no-ai      # print a plan + list in the terminal
npm run db:sql -- "select chain_name, count(*) from deals group by 1"
npm run benchmarks -- --source=bls --dry-run                       # fetch government benchmarks without storing
```

### Verify

```bash
npm run typecheck && npm run lint && npm test   # 71 unit tests (normalization corpus, planner, list builder, flyer parser)
npm run build && npm run test:e2e               # Playwright smoke (needs `npm i -D playwright && npx playwright install chromium`): signup → onboarding → deals → upgrade → plan → list → trip → share → admin, 22 steps, offline
```

## Configuration

All settings live in `.env` (see `.env.example`). Everything is optional except in production, where `AUTH_SECRET` must be set.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL`, `TURSO_AUTH_TOKEN` | `file:./data/grocerygetter.db` locally; `libsql://…turso.io` + token in production. The Turso Marketplace integration's `TURSO_DATABASE_URL` (with or without a custom prefix) is picked up automatically. |
| `AUTH_SECRET` | 32+ random chars; signs the session cookie |
| `NEXT_PUBLIC_APP_URL` | Public base URL for share links, Stripe and OAuth redirects |
| `CRON_SECRET` | Bearer token Vercel sends to `/api/cron/*` |
| `ADMIN_EMAILS` | Comma-separated emails that get the admin role (and Pro) on signup |
| `DEAL_SOURCE_MODE` | `both` (default: live, demo fallback), `live`, or `demo`. Ignored on the live site: sample (demo) ads are never created or shown on Vercel production or against a remote Turso database |
| `ALLOW_DEMO_DEALS` | Outside Vercel production only: `1` forces sample ads on, `0` off (default: on for a local SQLite file, off for a remote database) |
| `KROGER_CLIENT_ID/SECRET` | Kroger Developer app: shelf prices for Kroger banners + customer cart handoff |
| `BENCHMARKS_BLS`, `BLS_API_KEY` | Collect BLS CPI average retail prices (monthly, by census region). Off unless both are set |
| `BENCHMARKS_USDA`, `USDA_MARS_API_KEY`, `USDA_RETAIL_REPORTS` | Collect USDA AMS weekly retail feature (advertised) prices. Off unless both are set; default reports 3324, 3228, 2757 |
| `BENCHMARK_TYPICAL_PRICES` | `1` = use the BLS regional average as the typical price (see Government benchmarks). Off by default |
| `BENCHMARK_SALE_PRICES` | `1` = show the USDA average advertised price beside matching deals. Off by default |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Enables the AI refinement pass (`claude-opus-5-5` by default); the deterministic planner runs without it |
| `BILLING_SANDBOX` | Free instant "sandbox" upgrades. On by default locally and on Vercel previews, **off on Vercel production** (Pro shows "coming soon" until Stripe is set). `1` forces on, `0` forces off |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_PRO_MONTHLY` | Real billing. Webhook endpoint: `/api/billing/webhook` (`checkout.session.completed`, `customer.subscription.*`) |
| `STRIPE_PRICE_ID_PRO_YEARLY` | Optional yearly Pro price ($49.99/yr). When set, pricing and Settings offer it alongside monthly |
| `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_GOVERNING_LAW_STATE` | Contact address shown on /privacy and /terms (default support@yourgrocerygetter.com); governing-law state for the Terms (sentence omitted when unset) |
| `INSTACART_API_KEY`, `INSTACART_ENV`, `INSTACART_AFFILIATE_ACTIVE` | Instacart Developer Platform shopping list links. Attribution comes from Instacart once the production key is approved and the Impact account is linked; never append affiliate params yourself |
| `WALMART_AFFILIATE_ID` or `WALMART_TRACKING_URL` | Walmart affiliate (Impact) publisher ID, or a text-link URL copied from Impact; wraps the Walmart handoff |
| `WALMART_CONSUMER_ID`, `WALMART_PRIVATE_KEY`, `WALMART_KEY_VERSION` | Walmart Affiliate API (walmart.io): Walmart.com prices and rollbacks near stores within the radius, used to price plans for Walmart shoppers and to fill the Walmart add-to-cart link. Prices expire after 24 hours and are never kept as price history or emailed (Walmart affiliate terms) |

## Deploying to Vercel + Turso

1. In the Vercel project's Storage tab, connect a Turso database (or set `DATABASE_URL=libsql://…` and `TURSO_AUTH_TOKEN` yourself). Tables and the catalog are created automatically on first request; `npm run db:migrate` with the same variables does it ahead of time.
2. Import the repo in Vercel; set the variables above (`AUTH_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, DB vars, any integrations).
3. `vercel.json` already declares the crons: `/api/cron/ingest` Wednesdays 04:00 UTC (Tuesday night US), a daily refresh, and housekeeping. Crons re-ingest every ZIP that has an active profile.
4. Point your Stripe webhook at `https://<app>/api/billing/webhook`, and Kroger's redirect URI at `https://<app>/api/integrations/kroger/callback`.

## Architecture

```
src/
  data/           canonical catalog (132 products, nutrition, baseline prices, synonyms) and 194 recipes
  lib/normalize/  units.ts (size parsing) · price.ts (deal grammar) · match.ts (product matching) · index.ts (unit price + discount)
  lib/ingest/     flipp.ts · kroger.ts · pdf.ts (PDF/OCR) · demo.ts · geocode.ts · stores.ts (OSM) · pipeline.ts (orchestration, freshness, locks)
  lib/planner/    pricing.ts (price index, store ranking) · solver.ts (plan search) · list.ts (list builder) · ai.ts (Claude swaps) · index.ts (load/generate/persist)
  lib/services/   users, households, profile, deals, pantry, lists, trips, plan, billing, cart, kroger, sponsorships, admin, events
  lib/auth/       JWT session cookie (jose) + bcrypt passwords
  app/api/        REST routes (auth, profile, deals, plan, list, pantry, household, billing, cart, integrations, cron, admin, share)
  app/            landing, pricing, auth, onboarding wizard, /app/* (overview, deals, plan, list, pantry, household, settings), /share/[slug], /admin
  proxy.ts        route guards (auth, onboarding, admin)
scripts/          migrate, seed, ingest, plan, sql, e2e-smoke
tests/            normalization (real corpus), planner, list builder, flyer parser
```

**Data flow.** `ensureFreshDeals(zip)` → `runIngestion` fetches circulars → `normalizeDeal` per item → upsert into `deals` (unique per source/item/zip; keeps votes) → `nearbyContext` (geocode + stores in radius + which chains have ads) → `queryDeals` / `solvePlan` → `persistPlan` writes plan, slots and the versioned shopping list → clients poll `/api/list?since=version`.

**Freshness.** Deals are refreshed when older than 20 h, by cron on Tuesday night, or on demand (admin / Refresh button). When live circulars arrive for a ZIP that was running on demo data, demo deals and stores are retired for that ZIP.

**Honesty rules baked in.** A unit price is published only when the package size is known or safely inferable; items whose implied price is implausible are kept at shelf price with no discount claim. A sponsor appears only when its own product is already the cheapest option. **Safety rules:** every recipe with raw meat, poultry or fish ends with a verify-the-temperature step and never stops below the USDA minimum (145°F + 3 min rest for beef/pork/lamb cuts, 160°F ground, 165°F poultry; `src/data/food-safety.ts`, enforced by `tests/food-safety.test.ts`); a raw ad name that says "pork" can never be matched to a beef product (`src/lib/normalize/species.ts`), and the shopping list is reconciled against the menu on every plan; the plan headlines the amount due at the register against your cap; a store known only by ZIP is never counted as 0 miles. Savings on share cards are computed from the user's own list.

**Regular prices, and where they come from.** Savings are measured against, in order: the regular price the store printed in this week's ad; the regular price learned from that store's own past prices (`src/lib/prices/history.ts`: the median of regular prices it printed in earlier ads, else the highest price it charged in at least 3 of the last 26 weeks, for the same product in a similar package size, in the same ZIP3 region); or our typical U.S. price. Only the last is an estimate, and receipts mark it with "~".

**Government benchmarks (optional, off by default).** `src/lib/benchmarks` collects two public price series into `benchmark_prices`, a table kept apart from `price_observations` because these are regional averages, not prices a store charged:

- **BLS** CPI average retail prices: 30 catalog products mapped one-to-one to BLS items in an exactly convertible unit (`src/lib/benchmarks/bls.ts`), monthly, for the U.S. average and the four census regions. With `BENCHMARK_TYPICAL_PRICES=1` the shopper's region (else the U.S. average) replaces our catalog's typical price, the last fallback above: a store's printed price and its own history always come first. It also prices non-sale ingredients in plans. A benchmark is used only within 0.5×–2× of the catalog price, so a unit mix-up cannot swing savings. BLS averages come from prices collected in stores, which can include sale prices, so they can sit below shelf prices; savings measured against them err on the conservative side.
- **USDA** AMS weekly retail feature reports: the national average *advertised* price per product, store-weighted (`src/lib/benchmarks/usda.ts`). With `BENCHMARK_SALE_PRICES=1` it is shown beside matching deals ("ads avg"). It is never used as a regular price.

Both are pulled by the daily housekeeping cron only when switched on and due (BLS weekly check, USDA every 6 days); `npm run benchmarks` pulls on demand, `--dry-run` stores nothing, and `--inspect` prints a raw USDA row (the MARS field names are read by trying common spellings; add any that are missing to `FIELD` in `usda.ts`). Turning a `BENCHMARK_*` switch off restores the catalog price on the next plan and the next ingest of each ZIP. Counts and switch states are in the admin console under Price history.

**Price history is kept permanently.** Deals are purged two weeks after their ad ends, but every real price (never sample ads, never non-food) is also written to `price_observations`, one row per ad item per ZIP per circular week, with the raw ad text so it can be re-matched later. Prices that shoppers vote down are flagged and ignored. Admins can see its size in the console and download it all as CSV from `/api/admin/price-history`.

## License

Proprietary. Inter font © The Inter Project Authors, SIL OFL 1.1 (see `src/assets/fonts/LICENSE-Inter.txt`).
