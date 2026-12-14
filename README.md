# TKD Royalty Analytics — Metadata-Integrated Web Application

Frontend React + Vite application integrated with the 21-column TKD Royalty Metadata CSV format (`Metadata-Format.csv`), supporting full parsing, row-level validation, transaction duplicate detection, decimal-safe aggregations, cross-filtering, pagination, IndexedDB persistence, and multi-format exports.

## Requirements
- Node.js 18+ (Node.js 20 LTS or 24 LTS recommended)
- npm

## Run locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (default: `http://localhost:5173`).

## Production build
```bash
npm run build
npm run preview
```

## Testing & verification
```bash
npm test
npm run lint
npm run build
```

## Supported 21-Column Source Format
The importer and exporter preserve these exact 21 columns in order:
1. `Country`
2. `Label`
3. `User`
4. `User ID`
5. `Product Type`
6. `upc`
7. `ISRC`
8. `Song`
9. `Artists (Singers)`
10. `Composer`
11. `Album`
12. `Producer`
13. `Stream`
14. `Royalty`
15. `Language`
16. `Genre`
17. `Mood`
18. `Release Date`
19. `Royalty Month`
20. `DSP (Platform)`
21. `DSP ID`

## Key Capabilities
- **CSV & Excel Import Workflow**: Parses all records (tested against all 8,460 rows of `Metadata-Format.csv`), validates column headers and data types, flags scientific-notation `upc` values without altering source strings, detects duplicates using the full 21-field transaction key, displays a full preview before confirmation, and exports rejected rows with error descriptions. Legacy 8-column Excel workbooks are also adapted cleanly.
- **Decimal-Safe Calculations**: Fixed-point `BigInt` arithmetic prevents floating-point drift across micro-royalties (`0.00000009` etc.) without inventing an unconfirmed currency symbol.
- **Dynamic Filters & Tables**: Cross-filters by `Country`, `Label`, `User ID`, `Product Type`, `Song`, `Artist`, `ISRC`, and free-text search; includes sorting, pagination, 21-column toggle, and a full 21-field row inspector modal.
- **Data-Driven Analytics**: Country, Label, User ID (`Account`), Product Type, Track (`Song` + `ISRC`), Artist, Composer, Album, and Stream count comparison charts and tables. Blank source fields (`Language`, `Genre`, `Mood`, `Release Date`, `Royalty Month`, `DSP (Platform)`, `DSP ID`) are disclosed as N/A without fabricating monthly/DSP charts.
- **Exports**:
  - `.xlsx`: `Summary`, `Country Breakdown`, `Label Breakdown`, `Product Type Breakdown`, `Track Breakdown`, and 21-column `Transactions`
  - `.csv`: 21-column metadata CSV
  - `.pdf`: Summary metrics, active filters, and breakdowns
- **Active Demo Working Dataset (`8,460` rows)**:
  - Restores and runs directly with all `8,460` records from `public/Metadata-Format.csv` (`fixtures/Metadata-Format.csv` retained as source backup).
  - Clearly labeled `DEMO WORKING DATASET (Metadata-Format.csv — Non-Production)` across UI banners and `.xlsx`/`.pdf`/`.csv` exports.
- **Multi-User Development Backend (`server/`)**:
  - `server/royaltyApp.js` + `server/store.js` + `server/auth.js` enforce real server-side authentication (`scrypt` salted hashes + HMAC-signed HTTP-only cookies), `ADMIN` vs `USER` RBAC, per-User-ID dataset scoping, conflict-checked mappings, access request intake, and audit logs.
  - Seeded non-production test accounts:
    - `admin@tkd.dev` / `AdminDemo#2026` — **ADMIN** (all `8,460` demo records, User Management, CSV/Excel import/replacement, Demo restoration)
    - `user1@tkd.dev` / `UserDemo#2026` — **USER** (`DEV_TEST_ACCOUNT` mapped to demo User ID `HR Music` — `867` records)
    - `user2@tkd.dev` / `UserDemo#2026` — **USER** (`DEV_TEST_ACCOUNT` mapped to demo User ID `True Knock Digital` — `2,112` records)
    - `pending@tkd.dev` / `UserDemo#2026` — **USER** (unmapped pending state — `0` records)
- **Production Replacement Without Rebuilding**:
  - Admin can upload any 21-column CSV/Excel under `"Production Dataset (Replace Demo)"` in `Reports & Exports` without rebuilding the app. Appending across `demo` and `production` classifications is blocked to keep data isolated.

## Deploying on Vercel (With or Without Database)
- **`api/index.js` + `vercel.json`**: Routes all `/api/*` endpoints to the Node RBAC & 21-column analytics backend (`server/royaltyApp.js`) with `fixtures/Metadata-Format.csv` bundled directly into the Serverless Function.
- **Immediate Zero-DB Demo Mode (`vercel-ephemeral`)**: Even without configuring any database env vars, Vercel serves the sign-in portal, all 4 seeded Admin/User accounts, and all `8,460` demo records using `/tmp` storage and a deterministic demo session secret. (New users or uploaded CSVs reset on cold starts unless a database is connected.)
- **Permanent Database Mode (`postgres`)**: Add `POSTGRES_URL` or `DATABASE_URL` (e.g. Neon, Supabase, Vercel Postgres) plus `SESSION_SECRET` in Vercel Project Settings -> Environment Variables. On first boot, the backend automatically initializes PostgreSQL tables (`tkd_kv`, `tkd_users`, `tkd_records`, `tkd_import_history`, `tkd_access_requests`, `tkd_audit_logs`) and persists all changes permanently.

## Current Production Integration Boundaries
- Demo `User ID` values and dev test accounts do **not** represent real TKD customer accounts.
- External KHRONIQ Admin SMS OTP & live VPS customer database authentication remain separate production integrations when connecting the VPS backend.
- `Royalty` currency and `Stream` business definitions display raw source numbers/counts without invented currency assumptions.
- `upc` values exported in scientific notation by upstream spreadsheets (e.g. `8.91E+12`) are flagged and preserved verbatim.
