# AI Travel Planner

A full-stack web application for planning budget-friendly group trips with **worldwide photo-based destination discovery**, **day-wise itinerary management**, **INR budget tracking**, **expense splitting**, **weather forecasts**, and a **server-side Gemini AI planner with automatic rule-based fallback**.

Built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Express**, **Firebase Authentication**, **Cloud Firestore**, and **free public APIs** (Wikipedia/Wikimedia Commons and Open-Meteo).

---

## Table of Contents

- [Project Overview & Objectives](#project-overview--objectives)
- [Key Features](#key-features)
- [AI vs. Rule-Based Fallback Behavior](#ai-vs-rule-based-fallback-behavior)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Project Folder Structure](#project-folder-structure)
- [Local Installation & Run Instructions](#local-installation--run-instructions)
- [Environment Variables](#environment-variables)
- [Firebase Setup Requirements](#firebase-setup-requirements)
- [API & Backend Configuration](#api--backend-configuration)
- [Testing & Verification](#testing--verification)
- [Known Limitations](#known-limitations)
- [Acknowledgements & Data Attribution](#acknowledgements--data-attribution)

---

## Project Overview & Objectives

Planning a student or group trip often splits work across notes apps, image searches, spreadsheets, and manual cost splitting.

**AI Travel Planner** brings these workflows into one responsive workspace backed by user-isolated cloud storage:

1. **Authenticated Personal Workspace** — Secure sign-in via Firebase Authentication (Email/Password and Google Sign-In) with private, owner-scoped Firestore data.
2. **Worldwide Destination Discovery** — Photo-backed search for cities, regions, and countries using Wikipedia and Wikimedia Commons, alongside a curated student-budget catalog of 5 Indian hubs.
3. **Structured Trip & Itinerary Planning** — Validated trip creation (dates, group size, daily budget, interests) and editable day-wise schedules with reordering, notes, and undo on delete.
4. **Transparent INR Budgeting & Expense Splitting** — Real-time category/daily budget tracking plus exact paise-level equal expense splitting and settlement suggestions.
5. **Dual-Engine Planning Assistance** — Live Gemini AI itinerary generation, optimization, day replanning, and chat via an authenticated Express backend, with graceful fallback to a deterministic rule-based engine when Gemini is unavailable or unconfigured.
6. **Zero-Cost Public Data Integrations** — Free weather forecasts (Open-Meteo) and destination photos/summaries (Wikipedia/Wikimedia Commons) with caching and graceful degradation.

---

## Key Features

### Worldwide Photo-Based Destination Explorer (`ExplorePlacesPage.tsx`)

- **Worldwide Search Tab:** Search cities, regions, or countries globally (quick suggestions include Varanasi, Jaipur, Delhi, Manali, Goa, Rishikesh, Paris, Tokyo, London, Bali, and Dubai) powered by `/api/explore/search` (Wikipedia & Wikimedia Commons).
- **Rich Attraction Cards:** Displays photos with safe HTTPS host validation and graceful styled fallbacks (`PlaceArtwork`), location label, inferred category, concise description, suggested visit window, and Wikipedia source links.
- **Honest Metadata:** External Wikipedia attractions never fabricate ticket prices or visit durations; they display `"Entry info varies"` and `"Flexible duration"` so users can adjust estimates before saving.
- **Curated India Hubs Tab:** Preserves all **5 curated Indian hubs** (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`) with **30 primary curated places** (plus **10 destination-local extras** used by the planner — 40 total), filterable by hub, keyword, and category.
- **Accessible Without an Active Trip:** Users can explore destinations immediately after sign-in, even before creating their first trip.

### Add Destinations to Any Trip & Day

- Clicking **Add to Trip** opens an accessible modal (`role="dialog"`, Escape to close) to choose any existing trip and target itinerary day (`1`–`tripDays`).
- Prevents duplicate entries against the selected trip (checking normalized `placeId` and `name`).
- Lets users confirm or adjust visit duration (`0.5`–`16` hrs) and per-person INR entry cost before persisting to Firestore (`createItineraryItemInFirestore`).
- If no trips exist yet, displays an empty state with a **Create Trip** call-to-action button.

### Trip Creation & Management (`DashboardPage.tsx`, `TripSetupPage.tsx`, `TripCard.tsx`)

- **Dashboard:** Time-of-day greeting, trip KPIs (total, upcoming, completed, total estimated spend, average per traveller), saved trip spotlight, trip filters, delete confirmation, quick starter-trip creation, and a session-only activity feed.
- **Trip Setup (Create & Edit):** Validates trip title (`2`–`120` chars), destination hub (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`), dates (`end_date >= start_date`, max `14` days), group size (`1`–`20`), daily group budget (`₹500`–`₹10,00,000`), and travel interests (`adventure`, `heritage`, `food`, `nature`, `shopping`, `culture`), with live budget preview.

### Day-Wise Itinerary Planning (`ItineraryPage.tsx`)

- Day filter tabs (`All Days` or individual days) with day dates, stop counts, planned hours, and daily activity spend.
- Add curated or custom stops, edit stop details inline, move stops up/down within a day, and delete stops with an **Undo** option.
- Integrated **AI Travel Assistant** panel for generating plans, optimizing for budget, modifying a single day (`lighten` or `replan`), and conversational trip commands with preview-before-apply.

### Budget Summary (`BudgetSummaryPage.tsx`)

- Computes total trip budget, estimated expenses, remaining/overspend balance, utilization percentage, per-person total, and per-person daily cost via `calculateBudgetSummary()` (`src/utils/budget.ts`).
- Editable assumptions for **transport**, **accommodation (per night per person)**, **food (per day per person)**, and **miscellaneous** expenses with reset-to-defaults and **800 ms debounced** Firestore persistence.
- Interactive category donut chart and daily expenditure vs. budget cap bars adapted to Light and Dark themes.

### Expense Splitter (`ExpenseSplitterPanel.tsx`, `src/utils/expenseSplitter.ts`)

- Manage trip participants (up to 20 travellers) and log actual shared expenses with title, INR amount, date, category (`food`, `transport`, `accommodation`, `activities`, `shopping`, `misc`), payer, and participating travellers.
- **Exact Integer-Paise Rounding:** Splits expenses equally using integer paise math so individual shares always sum exactly to the original amount.
- Shows each traveller's total paid, fair share, net balance (owed vs. owes), category totals, and simplified settlement transfers.
- Full create, edit, and delete support with validation and empty-state guidance.
- *Persistence note:* Stored client-side per user and per trip in browser `localStorage` (`ai_travel_planner_expenses_v1:<userId>:<tripId>`), keeping existing Firestore schemas untouched.

### PDF Export & Trip Sharing (`PrintableTripReport.tsx`, `src/utils/tripSharing.ts`)

- **Print-to-PDF Export:** Renders a dedicated white-background, print-only report (`@media print` via `window.print()`) containing trip overview, budget breakdown, day-wise itinerary, local expense split summary, and valid weather snapshot (if available).
- **Read-Only Trip Sharing:** Uses the native **Web Share API** with an **Async Clipboard API** fallback to share a concise text summary. Strictly allowlists public-safe trip fields (never includes UIDs, emails, document IDs, tokens, or local expenses).

### Weather Forecast (`TripWeatherPanel.tsx`, `src/services/weatherService.ts`)

- Fetches free current conditions and 14-day daily forecasts from **Open-Meteo** (`https://api.open-meteo.com/v1/forecast`) using verified destination coordinates in `src/data/placeCoordinates.ts`.
- Displays temperature (`°C`), feels-like, humidity, wind speed, condition icons, min/max temps, rain probability, and rain advisories.
- Matches forecast dates directly against trip dates (with an explicit notice when trip dates fall outside the 14-day window).
- Includes **30-minute caching** (memory + `sessionStorage`), **concurrent request deduplication**, manual refresh cooldown, timeout handling, and graceful unavailable fallbacks so planning is never blocked.

### Light & Dark Themes with Teal Accent

- First visit respects the user's system preference (`prefers-color-scheme`) via an inline script in `index.html` (preventing flash of wrong theme) and persists manual toggles in `localStorage` (`ai-travel-planner-theme`).
- Theme palette defined in `src/index.css` and mirrored in `src/styles/themeTokens.ts`:

| Token Role | Light Theme | Dark Theme |
| :--- | :--- | :--- |
| Background (Canvas) | `#F4F8F7` | `#142321` |
| Card Surface | `#FFFFFF` | `#203330` |
| Primary Text | `#183331` | `#E7F3F0` |
| Secondary Text | `#64748B` | `#A7BBB5` |
| Primary Accent | `#0D9488` | `#36B8AA` |
| Soft Accent Tint | `#DCEFEB` | `#294641` |

### Firebase Authentication & Cloud Firestore Persistence

- **Authentication:** Email/Password registration/sign-in (`updateProfile` display name) and Google Sign-In (`signInWithPopup`) with persistent session restoration (`onAuthStateChanged`).
- **Firestore Sync:** Real-time `onSnapshot` subscriptions for user-owned `trips` and `itinerary_items`, atomic `writeBatch` writes, optional read-only `places` catalog loading (with fallback to bundled `CURATED_PLACES`), and strict owner-based `firestore.rules`.

---

## AI vs. Rule-Based Fallback Behavior

This project uses a **hybrid dual-engine design** (`src/services/aiPlannerService.ts` + `server/geminiPlanner.ts`):

### Live Gemini AI Backend (`GeminiBackendPlannerService` -> `/api/ai/*`)

- Uses the official `@google/genai` SDK on the Express server (`server/geminiPlanner.ts`), defaulting to model **`gemini-3.5-flash-lite`** (overrideable via `GEMINI_MODEL`).
- Runs **only** when `GEMINI_API_KEY` is configured on the server and the user passes Firebase ID token verification.
- Supports structured JSON itinerary generation (`/api/ai/generate`), budget optimization (`/api/ai/optimize`), day lightening/replanning (`/api/ai/modify-day`), and conversational commands (`/api/ai/chat`), validated and sanitized server-side by `server/aiValidation.ts`.
- Returns `engineSource: 'gemini-backend'` along with the model identifier.

### Deterministic Rule-Based Fallback (`RuleBasedDemoPlannerService`)

- Built directly into `src/services/aiPlannerService.ts` using local destination pools (`CURATED_PLACES` + `DESTINATION_LOCAL_EXTRAS`), interest/zone/budget scoring, iterative cost trimming, and regex/keyword chat parsing.
- **Automatically activates** if `GEMINI_API_KEY` is missing/unconfigured, the request times out, or Gemini returns a transient upstream error (`429`, `5xx`).
- Does **not** fall back on authentication/authorization failures (`401`/`403`) or malformed request payloads (`400`/`413`/`415`).
- Returns `engineSource: 'demo-rule-based'` and `fallbackReason` so the UI transparently indicates when the rule-based engine was used instead of live Gemini.

---

## Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React `19.0.1`, React DOM `19.0.1` | Modular SPA components and state hooks |
| **Language** | TypeScript `7.0.2` (`tsc --noEmit`) | Static typing across client and server |
| **Build & Dev** | Vite `8.3.0`, `@vitejs/plugin-react` `6.1.1`, `tsx` `4.21.0` | Bundling and full-stack dev server |
| **Styling** | Tailwind CSS `4.3.3` (`@tailwindcss/vite`), CSS custom properties | Dual-theme responsive UI and print styles |
| **Icons & Motion** | `lucide-react` `0.546.0`, `motion` `12.23.24` | UI iconography and subtle interactions |
| **Backend Server** | Express `4.21.2`, `dotenv` `17.2.3` | Protected API routes, caching, rate limiting, SPA hosting |
| **Auth & Database** | `firebase` `13.4.0`, `firebase-admin` `14.7.0` | Client Auth/Firestore + server ID token verification |
| **Generative AI** | `@google/genai` `2.4.0` | Server-side Gemini itinerary/chat integration |
| **Public Data APIs** | Wikipedia / Wikimedia Commons API, Open-Meteo Forecast API | Free destination photos/summaries and weather data |
| **Rules Linting** | ESLint `10.16.0`, `@firebase/eslint-plugin-security-rules` `0.0.2` | Static audit of `firestore.rules` |

---

## Architecture

- **Development Mode (`npm run dev`):** `tsx server.ts` starts the Express server on port `3000` (configurable via `PORT`) with Vite middleware mounted (`vite.middlewares`) so frontend and `/api/*` routes share one origin.
- **Production Mode (`npm run build` + `npm start`):** Vite builds the frontend into `dist/` (and `vite.config.ts` copies `src/assets/` to `dist/src/assets/`). `server.ts` serves static assets from `dist/` and handles SPA fallback alongside `/api/*`.
- **Authentication Flow:** The React client authenticates users with Firebase Auth and sends `Authorization: Bearer <idToken>` on requests to `/api/ai/*` and `/api/explore/*`. Express verifies the token statelessly via `firebase-admin/auth` (`initializeApp({ projectId })` — no service account JSON key required).
- **Direct Client-to-Firebase Data Flow:** Trips and itinerary items are queried and written directly from the browser to Cloud Firestore using real-time `onSnapshot` listeners and `firestore.rules` enforcement.

---

## Project Folder Structure

```text
/
├── .env.example                       # Environment variable template (no real secrets)
├── eslint.config.js                   # ESLint config for firestore.rules security checks
├── firebase-blueprint.json            # Firestore collection & schema reference
├── firestore.rules                    # Owner-scoped, schema-validated Firestore Security Rules
├── index.html                         # HTML entry point, theme boot script, Google Fonts
├── metadata.json                      # App metadata and capability declaration
├── package.json                       # Dependencies and scripts
├── server.ts                          # Express entry point (auth, CORS, rate limits, APIs, Vite/static)
├── tsconfig.json                      # TypeScript configuration
├── vite.config.ts                     # Vite plugins + src/assets copy plugin
├── README.md                          # Project documentation
├── server/
│   ├── aiValidation.ts                # Request/response validation & sanitization for AI endpoints
│   ├── destinationExplorerProxy.ts    # Wikipedia/Wikimedia Commons proxy with cache & host allowlist
│   ├── geminiPlanner.ts               # @google/genai server planner (default: gemini-3.5-flash-lite)
│   └── travelCatalog.ts               # Server-side catalog & deterministic budget helper math
└── src/
    ├── App.tsx                        # Root controller (Auth, Firestore sync, routing, theme, CRUD)
    ├── main.tsx                       # React entry point wrapped in ErrorBoundary
    ├── index.css                      # Tailwind v4 import, Light/Dark CSS variables, @media print rules
    ├── assets/images/                 # Local destination and attraction photography assets
    ├── components/
    │   ├── AuthGate.tsx               # Email/Password & Google Sign-In UI
    │   ├── BudgetSummaryPage.tsx      # INR breakdowns, charts, debounced assumption controls
    │   ├── DashboardPage.tsx          # Overview KPIs, trip spotlight, trip list, activity feed
    │   ├── ErrorBoundary.tsx          # Top-level React error fallback UI
    │   ├── ExpenseSplitterPanel.tsx   # Equal split manager, balances, settlements (localStorage)
    │   ├── ExplorePlacesPage.tsx      # Worldwide Explorer + Curated India Hubs + Add-to-Trip modal
    │   ├── ItineraryPage.tsx          # Day-wise timeline, editor, AI Travel Assistant
    │   ├── Navbar.tsx                 # Desktop sidebar, top bar, mobile drawer, theme toggle
    │   ├── PlaceArtwork.tsx           # Safe photo renderer with gradient/icon fallback
    │   ├── PrintableTripReport.tsx    # Print-only PDF export layout
    │   ├── TripCard.tsx               # Saved trip summary card
    │   ├── TripSetupPage.tsx          # Validated create/edit trip form
    │   └── TripWeatherPanel.tsx       # Open-Meteo current & trip-date forecast panel
    ├── data/
    │   ├── placeCoordinates.ts        # Verified coordinates for the 5 curated hubs (used by weather)
    │   └── sampleData.ts              # 5 hubs, 30 curated places + 10 extras, starter itinerary builder
    ├── lib/
    │   ├── firebase.ts                # Firebase client initialization (Auth, Google provider, Firestore)
    │   └── firestoreError.ts          # Error mapping & readable Auth/Firestore messages
    ├── services/
    │   ├── aiPlannerService.ts        # GeminiBackendPlannerService + RuleBasedDemoPlannerService fallback
    │   ├── destinationExplorerService.ts # Authenticated explorer client with cache & fallback
    │   ├── firestoreService.ts        # Firestore listeners, queries, and atomic batch CRUD helpers
    │   └── weatherService.ts          # Open-Meteo API client, 30-min cache, request deduplication
    ├── styles/
    │   └── themeTokens.ts             # Light/Dark hex token mirror for programmatic SVG charts
    ├── types/
    │   └── trip.ts                    # Shared TypeScript interfaces and union types
    └── utils/
        ├── budget.ts                  # INR formatting, date helpers, calculateBudgetSummary()
        ├── expenseSplitter.ts         # Integer-paise split math, balances, localStorage helpers
        └── tripSharing.ts             # Allowlisted read-only Web Share / Clipboard formatter
```

---

## Local Installation & Run Instructions

### Prerequisites

- **Node.js** `22+` (recommended for `npm start` running `node server.ts` directly)
- **npm** (or Bun, as `bun.lock` is present in the repository)
- Access to a Firebase project with **Authentication** and **Cloud Firestore** enabled

### Install & Run

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy environment template and configure server-side variables
cp .env.example .env

# 3. Start full-stack development server (Express + Vite on http://localhost:3000)
npm run dev
```

### Available `package.json` Scripts

| Command | Script | Description |
| :--- | :--- | :--- |
| `npm run dev` | `tsx server.ts` | Starts Express + Vite dev server on port `3000` |
| `npm run lint` | `tsc --noEmit` | Runs TypeScript type checking |
| `npm run build` | `vite build` | Builds production frontend bundle into `dist/` |
| `npm start` | `node server.ts` | Starts production server serving `dist/` and `/api/*` |
| `npm run preview` | `vite preview` | Previews static `dist/` build without Express `/api/*` routes |
| `npm run clean` | `rm -rf dist server.js` | Removes build output artifacts |

To audit Firestore security rules locally:

```bash
npx eslint firestore.rules
```

---

## Environment Variables

Based on `.env.example` and direct `process.env.*` usage in `server.ts`, `server/geminiPlanner.ts`, and `vite.config.ts`:

```env
# GEMINI_API_KEY: Required for live Gemini AI API calls (server-side only).
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# APP_URL: Hosted URL allowed for API CORS requests.
APP_URL="MY_APP_URL"

# NOMINATIM_CONTACT: Legacy unused placeholder retained in .env.example.
NOMINATIM_CONTACT=""
```

| Variable | Required | Where Used | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional (required for live Gemini AI) | `server/geminiPlanner.ts` | Server-side API key for `@google/genai`. If omitted or left as placeholder, AI endpoints return `503` and the client falls back to `RuleBasedDemoPlannerService`. Never expose to the browser. |
| `GEMINI_MODEL` | Optional | `server/geminiPlanner.ts` | Overrides the default Gemini model (`gemini-3.5-flash-lite`). |
| `APP_URL` | Optional | `server.ts` | Allowed CORS origin for API requests when deployed behind a custom URL. |
| `PORT` | Optional | `server.ts` | HTTP server port (defaults to `3000`). |
| `NODE_ENV` | Optional | `server.ts` | Set to `production` to serve static files from `dist/` instead of Vite dev middleware. |
| `FIREBASE_PROJECT_ID` | Optional | `server.ts` | Firebase Admin project ID for ID token verification (defaults to `ai-travel-planner-cd399`). |
| `DISABLE_HMR` | Optional | `vite.config.ts` | When `'true'`, disables Vite HMR and file watching. |
| `NOMINATIM_CONTACT` | Unused legacy entry | `.env.example` only | Legacy placeholder retained in `.env.example`; no longer referenced by application code after map/Nominatim removal. |

> **Security note:** Never commit real API keys, service account credentials, or `.env` files to version control.

---

## Firebase Setup Requirements

The frontend connects to Firebase project **`ai-travel-planner-cd399`** (configured in `src/lib/firebase.ts`).

Firebase Web config values are public client identifiers; real access control is enforced by Firebase Authentication and Firestore Security Rules.

### 1. Enable Authentication Providers

In **Firebase Console → `ai-travel-planner-cd399` → Build → Authentication → Sign-in method**:

- Enable **Email/Password**
- Enable **Google**
- Under **Authentication → Settings → Authorized domains**, ensure `localhost` and your hosting domain are listed.

### 2. Firestore Collections & Security Rules

Cloud Firestore (`(default)` database) uses three top-level collections:

- `trips/{tripId}` — User-owned trip configuration, dates, travellers, daily budget in integer paise (`daily_budget_paise`), interests, and budget `assumptions`.
- `itinerary_items/{itemId}` — User-owned scheduled stops linked via `trip_id` and `owner_id` (validating `day` `1`–`14`, `sequence` `1`–`100`, `duration_hours` `0.5`–`16`, `cost_per_person` integer `>= 0`).
- `places/{placeId}` — Optional read-only curated catalog (readable by signed-in users, client writes blocked). The app falls back to bundled `CURATED_PLACES` if empty.

> **Important:** Because `ai-travel-planner-cd399` is an external Firebase project, publish `firestore.rules` in **Firebase Console → Build → Firestore Database → Rules** before expecting cloud reads/writes to succeed.

Key rule guarantees in `firestore.rules`:

- Default deny-all fallback (`allow read, write: if false;`).
- Owner isolation (`owner_id == request.auth.uid`) on all `trips` and `itinerary_items` operations.
- Parent trip ownership verification (`existsAfter`/`getAfter` on create, `exists`/`get` on update) for `itinerary_items`.
- Strict field allowlists, data-type/range checks, immutable IDs/owners/timestamps, and server timestamp checks (`request.time`).

---

## API & Backend Configuration

All `/api/*` endpoints are served by `server.ts` with standard security and protection controls:

- Response headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and `Cache-Control: no-store` on API routes.
- Same-origin CORS checks and `64 KB` JSON body limits.
- Bounded per-instance in-memory rate limiting (`trust proxy = 1`).

| Endpoint | Method | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | Public (IP rate-limited) | Health status, Gemini configured flag, active model name, explore provider, rate-limit mode (no secrets exposed). |
| `/api/ai/status` | `GET` | Firebase Bearer Token | Authenticated AI status and model check. |
| `/api/ai/generate` | `POST` | Firebase Bearer Token | Generates a day-wise itinerary using Gemini (`gemini-3.5-flash-lite` by default). |
| `/api/ai/optimize` | `POST` | Firebase Bearer Token | Optimizes an existing itinerary against a target budget cap. |
| `/api/ai/modify-day` | `POST` | Firebase Bearer Token | Lightens or replans a specific itinerary day. |
| `/api/ai/chat` | `POST` | Firebase Bearer Token | Processes conversational itinerary commands and optional proposed actions. |
| `/api/explore/status` | `GET` | Firebase Bearer Token | Authenticated destination explorer status check. |
| `/api/explore/search` | `POST` | Firebase Bearer Token | Searches worldwide destinations & landmarks via Wikipedia/Wikimedia Commons with 6-hour caching and HTTPS host allowlisting. |

### Outbound Security Controls on `/api/explore/search`

- Strictly allowlists `en.wikipedia.org` for API fetches (7.5 s timeout, descriptive `User-Agent`).
- Strictly allowlists `https:` image URLs from `upload.wikimedia.org`, `thumb.wikimedia.org`, and `en.wikipedia.org`.
- Skips SVG icons, rendered SVG logos, flags, locator maps, disambiguation pages, and non-attraction/tragic-event articles.
- Never accepts arbitrary URLs from client requests.

---

## Testing & Verification

No automated test runner (e.g., Vitest, Jest, Playwright) is currently configured in `package.json`.

Available automated checks:

```bash
# TypeScript static type check
npm run lint

# Production bundle build check
npm run build

# Static security audit of Firestore rules
npx eslint firestore.rules
```

### Manual Verification Checklist

Requires a running browser and live Firebase session:

- Sign in/out with Email/Password and Google Sign-In.
- Create, edit, and delete a trip in Firestore and verify updates persist after reload.
- Search both worldwide destinations (e.g., Varanasi, Paris, Tokyo) and curated India hubs; add an attraction to an existing trip and confirm duplicate prevention works.
- Add/edit/reorder/delete itinerary stops (including Undo) and test AI assistant fallback/live states.
- Adjust Budget Summary assumptions and verify Expense Splitter totals/settlements balance to zero.
- Test Light/Dark theme switching (including first-visit system preference), Share Trip, Print-to-PDF layout, and Weather refresh/unavailable fallback.

---

## Known Limitations

1. **Trip Destination Hub Constraint in Firestore Rules:** `firestore.rules` restricts `destination` on `trips` and `itinerary_items` to the 5 curated hubs (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`). When adding a worldwide attraction from Destination Explorer to an existing trip, the item is stored under the target trip's `destinationId` while preserving the attraction's real name, location, and Wikipedia attribution in `notes`.
2. **Local-Only Expense Splitter Storage:** Shared expense records are stored in browser `localStorage` per user and trip rather than synced to Cloud Firestore, so they do not roam across devices or browsers.
3. **Single-Owner Data Model:** Trips are private to a single `owner_id` (no real-time multi-user collaborative editing yet).
4. **Session-Only Activity Feed:** The Dashboard's activity feed exists only in React state for the current session.
5. **External Public API Limits:** Worldwide destination search depends on Wikipedia/Wikimedia Commons availability, and weather forecasts depend on Open-Meteo's free non-commercial forecast API (14-day window only, for the 5 curated hub coordinates).
6. **Per-Instance In-Memory Rate Limiting & Caching:** Rate limits and the 6-hour explorer cache live in Node.js process memory rather than a distributed store like Redis.
7. **No Interactive Map or `.ics` Calendar Export:** Interactive maps/routing and `.ics` calendar exports are intentionally not part of the current implementation.
8. **Legacy `.env.example` Entry:** `NOMINATIM_CONTACT` remains in `.env.example` even though Nominatim is no longer used.
9. **No Automated Test Script:** Unit/E2E test suites have not yet been added to `package.json`.

---

## Acknowledgements & Data Attribution

- **Destination Photos & Summaries:** Powered by free public [Wikipedia](https://en.wikipedia.org/) and [Wikimedia Commons](https://commons.wikimedia.org/) APIs (credited directly inside the Destination Explorer UI and source links; images remain subject to their respective Wikimedia licenses).
- **Weather Forecasts:** Powered by [Open-Meteo](https://open-meteo.com/) free forecast API (credited directly inside the Weather panel).
- **AI Planning:** Powered by the [Google GenAI SDK (`@google/genai`)](https://www.npmjs.com/package/@google/genai) with graceful local rule-based fallback.
- **Authentication & Persistence:** Powered by [Firebase Authentication](https://firebase.google.com/products/auth) and [Cloud Firestore](https://firebase.google.com/products/firestore).
- **Typography & Icons:** [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans), [DM Sans](https://fonts.google.com/specimen/DM+Sans), [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono), and [Lucide Icons](https://lucide.dev/).
