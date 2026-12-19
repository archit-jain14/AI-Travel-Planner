# AI Travel Planner

**Student-Friendly Group Travel & Budget Planner for Indian Destinations**  
*Built with React, TypeScript, Tailwind CSS, Firebase Authentication, and Cloud Firestore*

---

## 1. Project Title and Overview

**AI Travel Planner** is a responsive full-featured web application designed for college student groups and budget-conscious travellers planning multi-day trips across popular Indian destinations (**Jaipur**, **Rishikesh**, **Goa**, **Manali**, and **Udaipur**).

The application allows authenticated users to create and manage group trips, configure travel dates and daily group budgets in Indian Rupees (INR), explore curated student-budget attractions, build and reorder day-wise itineraries, generate and optimize schedules using a built-in rule-based planner assistant, and track real-time budget utilization across transport, accommodation, food, activities, and miscellaneous expenses. All user trip configurations and itinerary items are persisted in **Cloud Firestore** under authenticated user ownership.

---

## 2. Problem Statement

Planning a group trip on a student budget typically involves fragmented tools: notes apps for place ideas, spreadsheets for splitting accommodation and transport estimates, and manual calculations to avoid overspending per day. Existing commercial travel portals focus heavily on hotel/flight bookings rather than collaborative day-wise pacing, student entry discounts, transparent per-person INR breakdowns, or quick "what-if" budget optimization.

**AI Travel Planner** addresses this gap by combining trip setup validation, curated destination discovery, interactive day-wise scheduling, rule-based itinerary optimization, and live INR cost tracking inside a single persistent web workspace.

---

## 3. Project Objectives

1. **Authenticated Personal Trip Workspace:** Provide secure user registration and login using Firebase Authentication (Email/Password and Google Sign-In) so each user's saved trips remain private and accessible across sessions.
2. **Validated Group Trip Configuration:** Enforce structured trip inputs including destination selection, departure/return date validation (up to 14 days), group size (1–20 travellers), daily group budget (INR), and travel interests.
3. **Curated Student-Budget Discovery:** Present destination-specific places with estimated per-person entry/activity costs, student discount notes, recommended time slots, and duplicate-prevention when adding stops to an itinerary.
4. **Interactive Day-Wise Scheduling & Rule-Based Optimization:** Enable adding, editing, reordering, deleting (with undo), and generating/optimizing day-wise schedules while clearly disclosing demo/rule-based AI behavior.
5. **Real-Time INR Budget Transparency:** Compute category breakdowns, daily expenditure caps, per-person totals, and over-budget alerts dynamically whenever itinerary items or stay/food/transport assumptions change.
6. **Strict Database Security:** Enforce owner-based Firestore Security Rules (`owner_id == request.auth.uid`) and schema validation across all read and write operations.

---

## 4. Key Features

- **Firebase Authentication Gate:** Email/Password registration and login (`updateProfile` display name support), Google Sign-In (`signInWithPopup`), persistent session restoration (`onAuthStateChanged`), and sign-out.
- **Cloud Firestore Real-Time Sync:** Live `onSnapshot` listeners for user-owned `trips` and `itinerary_items`, backed by batched atomic writes (`writeBatch`) and debounced budget assumption saves.
- **Smart Trip Dashboard:** Time-of-day greeting, trip KPI cards (total trips, upcoming trips, completed trips, total estimated spend, average cost per traveller), saved trip management (View, Edit, Delete with confirmation), quick starter-trip creation, and a session activity feed.
- **Curated Destination Explorer:** 30 primary curated places across 5 Indian destinations (plus 10 destination-local extras used by the planner), searchable and filterable by destination and category (`Heritage`, `Adventure`, `Food & Markets`, `Nature & Views`, `Culture`), with cost/duration sorting and per-day addition.
- **Interactive Itinerary & Rule-Based Assistant:** Day-grouped timeline with inline item editing, move up/down reordering, custom activity creation, undo removal, one-click itinerary generation, budget optimization, day lightening/replanning, and natural-language command parsing.
- **Live Budget Summary & Visualizations:** Editable transport, hostel/stay, food, and miscellaneous assumptions alongside interactive category distribution, daily spend vs. daily budget cap bars, and per-person vs. group totals.
- **Dark & Light Theme Support:** Persistent theme toggle in the navbar (`localStorage` key `ai-travel-planner-theme`) adapting all pages, charts, forms, and modals.

---

## 5. Application Pages and Their Functionality

All primary pages are rendered inside the authenticated workspace in `src/App.tsx` and navigated via `src/components/Navbar.tsx`:

1. **Authentication Gate (`src/components/AuthGate.tsx`)**
   - Displayed before login/registration.
   - Supports Email/Password sign-in, new account creation (with full name, email, password, and password confirmation), and Google Sign-In via popup.
   - Maps Firebase Auth error codes to readable user-facing feedback (`mapAuthErrorMessage` in `src/lib/firestoreError.ts`).

2. **Dashboard (`src/components/DashboardPage.tsx`)**
   - Displays personalized greeting, active trip context, and quick shortcuts to all planner pages.
   - Dynamically computes travel statistics across all saved user trips (total trips, upcoming, completed, total expenditure, average per traveller).
   - Lists saved trip cards with **View**, **Edit**, and **Delete** (with confirmation dialog) actions, plus **Load Starter Trips** when empty and a session **Trip Activity** feed.

3. **Trip Setup (`src/components/TripSetupPage.tsx`)**
   - Create or edit a trip with trip title, destination selector (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`), departure and return date pickers, traveller stepper (1–20), daily group budget in INR (`₹500`–`₹10,00,000`), and travel interest chips.
   - Performs client-side validation (rejects missing titles `< 2` chars, return dates earlier than departure dates, durations `> 14` days, invalid traveller counts, and out-of-range budgets).
   - Shows live estimated total trip budget, per-person total, and per-person daily budget before saving to Firestore.

4. **Explore Places (`src/components/ExplorePlacesPage.tsx`)**
   - Reads curated places from Firestore `places` collection (when populated) or falls back cleanly to bundled `CURATED_PLACES` (`src/data/sampleData.ts`).
   - Provides keyword search, destination filter, category chips, sorting (`Recommended`, `Lowest Cost`, `Shortest Visit`), target day selector, and duplicate-entry checks before adding to Firestore `itinerary_items`.

5. **Itinerary (`src/components/ItineraryPage.tsx`)**
   - Groups itinerary stops by day with time slots, durations, categories, student notes, recommendation reasons, and per-person/group costs.
   - Supports inline editing, up/down sequence reordering, deletion with Undo, adding curated or custom places, and an **AI Travel Assistant** panel for generating, optimizing, lightening, or chatting with the rule-based planner.

6. **Budget Summary (`src/components/BudgetSummaryPage.tsx`)**
   - Calculates and displays total trip budget, total estimated expenses, remaining balance/overspend alert, budget utilization percentage, and per-person totals via `calculateBudgetSummary()` (`src/utils/budget.ts`).
   - Allows live tuning and resetting of `transportTotal`, `accommodationPerNightPerPerson`, `foodPerDayPerPerson`, and `miscTotal` (persisted to Firestore after an 800 ms debounce), updating category breakdown and daily expenditure charts immediately.

---

## 6. Technology Stack

| Layer | Technology / Package | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | React `19.0.1` + React DOM `19.0.1` | Component-based SPA UI and state management |
| **Language** | TypeScript `7.0.2` (`tsc --noEmit`) | Static type safety across components, services, and data models |
| **Build Tool** | Vite `8.3.0` (`@vitejs/plugin-react` `6.1.1`) | Fast dev server (port `3000`) and production bundling |
| **Styling** | Tailwind CSS `4.3.3` (`@tailwindcss/vite`) | Utility-first responsive layout, dark/light theme classes |
| **Icons & Motion** | `lucide-react` `0.546.0`, `motion` `12.23.24` | UI iconography |
| **Backend Services (BaaS)** | Firebase JS SDK `13.4.0` (`firebase/auth`, `firebase/firestore`) | User authentication, real-time NoSQL persistence, security rules |
| **Rules Linting** | ESLint `10.16.0` + `@firebase/eslint-plugin-security-rules` `0.0.2` | Static security audit of `firestore.rules` |
| **Template Packages Installed** | `@google/genai` `2.4.0`, `express` `4.21.2`, `dotenv` `17.2.3`, `tsx` `4.21.0` | Present in `package.json` template; **not** imported or executed by the current client-only SPA |

---

## 7. Frontend Architecture

```text
/
├── .env.example                 # Template env variable reference (GEMINI_API_KEY, APP_URL)
├── eslint.config.js             # ESLint config for @firebase/eslint-plugin-security-rules
├── firebase-blueprint.json      # JSON Schema & collection blueprint for Trip, Place, ItineraryItem
├── firestore.rules              # Production Firestore Security Rules (owner-scoped + schema validated)
├── index.html                   # HTML entry point with theme initialization script & Google Fonts
├── metadata.json                # Application metadata
├── package.json                 # Dependencies and npm scripts
├── tsconfig.json                # TypeScript compiler options
├── vite.config.ts               # Vite config + dist/src/assets copy plugin
├── README.md                    # Project documentation
├── TEST_RESULTS.md              # Structured test execution report
└── src/
    ├── App.tsx                  # Root controller: Auth listener, Firestore subscriptions, page routing, CRUD handlers
    ├── main.tsx                 # React root wrapped with ErrorBoundary
    ├── index.css                # Tailwind v4 import and typography/theme setup
    ├── assets/images/           # Destination and attraction photography assets
    ├── components/
    │   ├── AuthGate.tsx         # Login / Register / Google Sign-In gate
    │   ├── BudgetSummaryPage.tsx# INR cost breakdowns, daily spend bars, assumption controls
    │   ├── DashboardPage.tsx    # Welcome hero, dynamic stats, trip cards, session activity log
    │   ├── ErrorBoundary.tsx    # Top-level React crash/error fallback UI
    │   ├── ExplorePlacesPage.tsx# Search, destination/category filters, Add-to-Day flow
    │   ├── ItineraryPage.tsx    # Day-wise schedule editor + AI Travel Assistant panel
    │   ├── Navbar.tsx           # Responsive header, active trip badge, quick presets, theme toggle, sign out
    │   ├── PlaceArtwork.tsx     # Destination/place photo renderer with fallback SVG motifs
    │   └── TripSetupPage.tsx    # Validated Create/Edit trip form and live budget preview
    ├── data/
    │   └── sampleData.ts        # 5 destination configs, 30 curated places + 10 extras, starter itinerary builder
    ├── lib/
    │   ├── firebase.ts          # Firebase app, Auth, Google provider, Firestore init & connection test
    │   └── firestoreError.ts    # OperationType enum, structured error logger, readable Auth/Firestore messages
    ├── services/
    │   ├── aiPlannerService.ts  # RuleBasedDemoPlannerService (demo rule-based itinerary & chat engine)
    │   └── firestoreService.ts  # Firestore queries, real-time listeners, and atomic batch CRUD helpers
    ├── types/
    │   └── trip.ts              # Shared TypeScript interfaces & union types
    └── utils/
        └── budget.ts            # INR formatting, date math, and calculateBudgetSummary() engine
```

### Runtime Data Flow
1. `src/main.tsx` mounts `<App />` inside `<ErrorBoundary />`.
2. `src/App.tsx` subscribes to `onAuthStateChanged(auth, ...)`. Unauthenticated users are shown `<AuthGate />`.
3. Once signed in, `App.tsx` fetches a valid ID token (`await user.getIdToken()`), loads curated places via `fetchCuratedPlaces(uid)`, and attaches `subscribeUserTripsAndItems(uid, ...)` for live updates to `trips` and `itinerary_items`.
4. User actions (trip creation, editing, deletion, adding/editing/reordering/removing stops, applying AI plans, updating budget assumptions) call functions in `src/services/firestoreService.ts` and update local React state immediately after Firestore confirms writes (or debounce assumption updates over 800 ms).

---

## 8. Firebase Authentication Setup

Firebase Authentication is initialized in `src/lib/firebase.ts` using `getAuth(firebaseApp)` and `new GoogleAuthProvider()` (with `prompt: 'select_account'`).

### Implemented Auth Capabilities (`src/components/AuthGate.tsx` & `src/App.tsx`)
- **Email & Password Registration:** `createUserWithEmailAndPassword(auth, email, password)` followed by `updateProfile(cred.user, { displayName })` when a name is provided.
- **Email & Password Sign-In:** `signInWithEmailAndPassword(auth, email, password)`.
- **Google Sign-In:** `signInWithPopup(auth, googleProvider)`.
- **Persistent Session & Logout:** `onAuthStateChanged(auth, ...)` restores sessions across browser reloads and clears user trip state on `signOut(auth)`.

### Required Firebase Console Auth Configuration
1. Open **Firebase Console** → Project **`ai-travel-planner-cd399`** → **Build → Authentication → Sign-in method**.
2. Enable **Email/Password** and **Google** providers.
3. Under **Authentication → Settings → Authorized domains**, add `localhost` (for local dev) and your deployed/preview hostnames (e.g., `*.run.app` or custom hosting domain) so Google Sign-In popups succeed.

---

## 9. Firestore Database Structure

Cloud Firestore uses the `(default)` database in project **`ai-travel-planner-cd399`** with three top-level collections (also documented in `firebase-blueprint.json`):

```text
(default) Firestore Database
├── trips/{tripId}                  # User-owned trip configuration & INR budget assumptions
├── itinerary_items/{itemId}        # Day-wise scheduled places/activities linked to a trip & owner
└── places/{placeId}                # Optional read-only curated destination catalog
```

### Ownership & Relational Linkage
- Every document in `trips` and `itinerary_items` stores **`owner_id`** equal to the authenticated user's Firebase Auth `uid`.
- Every document in `itinerary_items` also stores **`trip_id`** referencing its parent `/trips/{tripId}` document.
- Queries used by the application:
  - `trips`: `where('owner_id', '==', uid)` with `limit(50)` (`onSnapshot`)
  - `itinerary_items`: `where('owner_id', '==', uid)` with `limit(400)` (`onSnapshot`)
  - `itinerary_items` (on trip delete): `where('owner_id', '==', uid)` + `where('trip_id', '==', tripId)` with `limit(200)` (`getDocs`)
  - `places`: `query(collection(db, 'places'), limit(100))` (`getDocs`; falls back to local `CURATED_PLACES` if empty or inaccessible)

---

## 10. Database Collections and Their Fields

### Collection: `trips/{tripId}`

| Field Name | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `string` | Matches document ID `{tripId}`; `^[a-zA-Z0-9_\-]+$`, max 128 chars |
| `owner_id` | `string` | Authenticated user's Firebase Auth UID (`request.auth.uid`) |
| `destination` | `string` | One of `'jaipur'`, `'rishikesh'`, `'goa'`, `'manali'`, `'udaipur'` |
| `start_date` | `string` | `YYYY-MM-DD` (10 chars) |
| `end_date` | `string` | `YYYY-MM-DD` (10 chars), `end_date >= start_date` |
| `daily_budget_paise` | `integer` | Daily group budget in integer paise (`INR * 100`), range `50000`–`100000000` |
| `title` | `string` | Trip title, 2–120 chars |
| `travellers` | `integer` | Group size, `1`–`20` |
| `interests` | `array<string>` | Max 6 items from `['adventure', 'heritage', 'food', 'nature', 'shopping', 'culture']` |
| `assumptions` | `map` | `{ transportTotal, accommodationPerNightPerPerson, foodPerDayPerPerson, miscTotal }` (all integers) |
| `created_at` | `timestamp` | Firestore `serverTimestamp()` set on create (immutable) |
| `updated_at` | `timestamp` | Firestore `serverTimestamp()` updated on every write |

### Collection: `itinerary_items/{itemId}`

| Field Name | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `string` | Matches document ID `{itemId}`; `^[a-zA-Z0-9_\-]+$` |
| `owner_id` | `string` | Authenticated user's Firebase Auth UID (`request.auth.uid`) |
| `trip_id` | `string` | Parent trip ID in `trips/{tripId}` |
| `place_id` | `string` | Curated place ID or `''` for custom activities |
| `day` | `integer` | Trip day number (`1`–`14`) |
| `sequence` | `integer` | Ordering index within a day (`1`–`100`) |
| `name` | `string` | Place/activity name (1–140 chars) |
| `destination` | `string` | Lowercase destination ID (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`) |
| `category` | `string` | `'Heritage'`, `'Adventure'`, `'Food & Markets'`, `'Nature & Views'`, or `'Culture'` |
| `time_slot` | `string` | Suggested time string (e.g., `'09:30 AM'`), 1–40 chars |
| `duration_hours` | `number` | `int` or `float`, range `0.5`–`16` |
| `cost_per_person` | `integer` | Estimated cost per person in INR (`0`–`1000000`) |
| `notes` | `string` | Student tip or custom note (max 500 chars) |
| `recommendation_reason` | `string` | Rule-based rationale string or `''` (max 400 chars) |
| `created_at` | `timestamp` | Firestore `serverTimestamp()` set on create (immutable) |
| `updated_at` | `timestamp` | Firestore `serverTimestamp()` updated on every write |

### Collection: `places/{placeId}` (Optional Cloud Catalog)

| Field Name | Type | Notes |
| :--- | :--- | :--- |
| `id` | `string` | Place identifier |
| `destination` | `string` | Destination ID |
| `name` | `string` | Place name |
| `interest` / `interests` | `string` / `array` | Mapped to app `TravelInterest` tags |
| `category` | `string` | Mapped to app `PlaceCategory` |
| `estimated_cost` | `integer` | Cost per person in INR |
| `visit_minutes` | `integer` | Converted to `durationHours` (`visit_minutes / 60`) |
| `best_time`, `short_description`, `image_url`, `student_discount_note`, `zone` | `string` | Optional display metadata (falls back to bundled `CURATED_PLACES`) |

---

## 11. Firestore Security Rules and User Permissions

Security rules are defined in `/firestore.rules` and verified locally using `npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`):

- **Default Deny-All:** `match /{document=**} { allow read, write: if false; }` blocks all unmatched paths.
- **No Unauthenticated Access / No Test Mode:** Every allowed rule checks `request.auth != null`. `allow read, write: if true` is never used.
- **Strict User Isolation on `trips` & `itinerary_items`:**
  - `get` & `delete`: Require `existing().owner_id == request.auth.uid`.
  - `list`: Require `resource.data.owner_id == request.auth.uid` (matching the client's `where('owner_id', '==', uid)` queries).
  - `create`: Require `incoming().owner_id == request.auth.uid`, valid schema (`isValidTrip` / `isValidItineraryItem`), matching document ID, and `created_at == request.time && updated_at == request.time`.
  - `update`: Require `existing().owner_id == request.auth.uid`, immutable `owner_id`, `id`, `trip_id`, and `created_at`, `updated_at == request.time`, and strict `affectedKeys().hasOnly(...)` allowlists.
- **Parent Trip Ownership Verification on `itinerary_items`:**
  - `create` validates `existsAfter(/databases/$(database)/documents/trips/$(incoming().trip_id))` and `getAfter(...).data.owner_id == request.auth.uid` (supporting atomic `writeBatch` trip+starter-item creation).
  - `update` validates `exists(...)` and `get(...).data.owner_id == request.auth.uid` on the parent trip.
- **Read-Only Curated Catalog (`places`):**
  - `get` and `list` allowed only for signed-in users (`isSignedIn()`); `allow write: if false;` blocks all client writes.

> **Important:** Because `ai-travel-planner-cd399` is an external Firebase project, `firestore.rules` must be manually published in **Firebase Console → `ai-travel-planner-cd399` → Firestore Database → Rules → Publish** before Firestore reads/writes will succeed at runtime.

---

## 12. Local Installation and Setup Instructions

### Prerequisites
- **Node.js** v20+ (compatible with Vite 8 and TypeScript)
- **npm** (comes with Node.js)
- A Firebase project configured in `src/lib/firebase.ts` (currently wired to `ai-travel-planner-cd399`) with **Authentication** and **Cloud Firestore** enabled

### Installation Steps
```bash
# 1. Navigate into the project directory
cd <project-folder>

# 2. Install all dependencies
npm install
```

---

## 13. Environment Variables and Firebase Configuration

1. **Firebase Web SDK Configuration (`src/lib/firebase.ts`):**
   - The public client configuration (`apiKey`, `authDomain`, `projectId: "ai-travel-planner-cd399"`, `storageBucket`, `messagingSenderId`, `appId`) is configured directly in `src/lib/firebase.ts`.
   - Firebase Web API keys are public client identifiers; actual data access control is enforced server-side by Firebase Authentication and `firestore.rules`.

2. **Environment Template (`.env.example`):**
   ```env
   GEMINI_API_KEY="MY_GEMINI_API_KEY"
   APP_URL="MY_APP_URL"
   ```
   - `GEMINI_API_KEY` and `APP_URL` are provided in `.env.example` as part of the workspace template for future server-side Gemini API integration. The current frontend application **does not** read `GEMINI_API_KEY` or make external Gemini API calls.

---

## 14. How to Run the Application Locally

```bash
# Start Vite development server on http://localhost:3000
npm run dev

# TypeScript type check (lint script)
npm run lint

# Audit Firestore security rules with ESLint
npx eslint firestore.rules

# Create production bundle in dist/
npm run build

# Preview production bundle locally
npm run preview
```

---

## 15. Deployment Instructions

1. **Publish Firestore Rules:**
   - Open [Firebase Console](https://console.firebase.google.com/) → **`ai-travel-planner-cd399`** → **Build → Firestore Database → Rules**.
   - Paste the contents of `firestore.rules` (also accessible via the **Copy `firestore.rules`** button in the app's permission-error banner if displayed) and click **Publish**.

2. **Verify Firebase Authentication Providers & Domains:**
   - Ensure **Email/Password** and **Google** sign-in providers are enabled under **Authentication → Sign-in method**.
   - Add your production domain (e.g., `your-app.web.app` or Cloud Run URL) under **Authentication → Settings → Authorized domains**.

3. **Build & Host Static Frontend:**
   ```bash
   npm run build
   ```
   - `vite.config.ts` compiles the React app into `dist/` and copies `src/assets/` into `dist/src/assets/` so destination images resolve correctly.
   - Deploy the `dist/` directory to any static host such as **Firebase Hosting**, **Vercel**, **Netlify**, or a static Cloud Run container.

---

## 16. AI Travel Assistant Implementation

**Disclosure — Rule-Based Demo Implementation (No Live Gemini API Integration):**  
In `src/services/aiPlannerService.ts`, the exported `aiPlannerService` is an instance of `RuleBasedDemoPlannerService` implementing `AIPlannerProvider` with:
- `mode: 'demo-rule-based'`
- `engineLabel: 'Demo Rule-Based Assistant'`

The UI explicitly labels this assistant as a **Demo Rule-Based Assistant** so users are not misled into thinking a live LLM is running.

### How the Rule-Based Planner Works
- **Destination Pool:** Pulls attractions strictly for the active destination from `CURATED_PLACES` + `DESTINATION_LOCAL_EXTRAS` (`src/data/sampleData.ts`).
- **Scoring & Scheduling (`generateItinerary`):** Scores candidate places by matching `trip.interests`, optional `focusInterest`, affordability, and zone clustering; distributes stops across days without duplicates; and maps `bestTime` (`Morning`, `Afternoon`, `Evening`) to realistic clock slots (`09:00 AM`, `01:30 PM`, `05:30 PM`, etc.).
- **Budget Optimization (`optimiseForBudget`):** Evaluates total trip expenses against `targetTotalBudgetCap`; iteratively swaps expensive scheduled stops with cheaper destination alternatives or drops highest-cost stops until expenses fit within budget (or emits warnings if fixed stay/transport/food already exceed the cap).
- **Day Modification (`modifyDay`):** Supports `lighten` (keeps <= 2 lowest-cost/easiest stops on a specific day) and `replan` (selects unvisited alternatives for that day).
- **Interactive Command Parser (`processChatCommand`):** Uses deterministic keyword/regex matching (parsing destination names, day counts, `"under Rs. <amount>"` caps, `"optimize"`, `"lighten day <n>"`, `"free"`, and interest keywords) to run the matching rule-based workflow and return a previewable `AIGeneratedPlanResult`.

---

## 17. Current Limitations

1. **No Live Generative AI Backend:** Although `@google/genai` and `.env.example` (`GEMINI_API_KEY`) exist in the repository template, no Gemini API requests are implemented yet; assistant responses come from deterministic client-side rules.
2. **External Rule Deployment Dependency:** Because `ai-travel-planner-cd399` is an external Firebase project, Firestore operations return `permission-denied` until `firestore.rules` is manually published in Firebase Console.
3. **Curated Offline Catalog Scope:** Covers 5 Indian destinations (`jaipur`, `rishikesh`, `goa`, `manali`, `udaipur`) with 30 main + 10 extra curated places rather than live Google Maps/Places search, live train/bus fares, or verified real-time opening hours.
4. **Optional `places` Cloud Collection:** `fetchCuratedPlaces` reads from Firestore `/places` when populated, and silently falls back to bundled `CURATED_PLACES` when `/places` is empty.
5. **Single-Owner Data Model & Session Activity Log:** Each trip belongs to a single `owner_id` (no multi-user shared editing yet), and the Dashboard's **Trip Activity** feed is stored in React state for the current session only.

---

## 18. Future Enhancements

1. **Live Gemini API Integration:** Connect `AIPlannerProvider` to a backend `/api/*` Express route using `@google/genai` and `GEMINI_API_KEY` for dynamic natural-language itinerary planning across any city in India.
2. **Multi-User Group Collaboration & Expense Splitting:** Add `member_ids` / invite links in Firestore rules so every student in a group can view/edit shared trips and settle split expenses.
3. **Live Maps & Transit Routing:** Integrate Google Maps Platform APIs for verified travel distances, route ordering, and real-time place hours.
4. **Export & Offline Support:** Add PDF/printable itinerary export, WhatsApp-friendly trip summary sharing, and PWA offline caching.
5. **Automated Test Suite:** Add Vitest unit tests (`calculateBudgetSummary`, `aiPlannerService`) and Firebase Emulator Suite integration tests for `firestore.rules` alongside Playwright E2E tests.
