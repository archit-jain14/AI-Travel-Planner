# Test Results Report — AI Travel Planner

**Project:** AI Travel Planner (React + TypeScript + Tailwind CSS + Firebase Auth + Cloud Firestore)  
**Firebase Project ID:** `ai-travel-planner-cd399`  
**Report Date:** 2026-12-09  

> **Verification Note:**  
> Static checks (`npx tsc --noEmit`, `npm run build` via Vite, and `npx eslint firestore.rules` with `@firebase/eslint-plugin-security-rules`) passed cleanly, and all six functional test cases (`TC-01` through `TC-06`) were manually executed and verified by the user on the deployed AI Travel Planner application after publishing `firestore.rules`.

---

## Summary Table

| Test Case ID | Feature Tested | Status |
| :--- | :--- | :--- |
| `TC-01` | User Registration and Login | `PASS` |
| `TC-02` | Trip Creation and Firestore Persistence | `PASS` |
| `TC-03` | Trip Data Persistence After Page Refresh | `PASS` |
| `TC-04` | Itinerary Generation and Persistence | `PASS` |
| `TC-05` | Trip Setup Date Validation | `PASS` |
| `TC-06` | Budget Calculation and Optimization | `PASS` |

---

## Detailed Test Cases

### TC-01: User Registration and Login

- **Test Case ID:** `TC-01`
- **Feature Tested:** Firebase Authentication (Email/Password registration, Email/Password login, Google Sign-In, and Auth gate state transition in `src/components/AuthGate.tsx` & `src/App.tsx`).
- **Preconditions:**
  1. Application is running (`npm run dev` on port `3000`).
  2. In Firebase Console (`ai-travel-planner-cd399`), **Email/Password** and **Google** providers are enabled under **Authentication → Sign-in method**.
  3. The active domain (`localhost` or Cloud Run origin) is listed under **Authentication → Settings → Authorized domains**.
  4. User is currently signed out so `<AuthGate />` is rendered.
- **Test Steps:**
  1. Switch to the **Create Account** tab on the Auth screen.
  2. Enter a full name (`>= 2` characters), valid email address, password (`>= 6` characters), and matching confirm password, then submit.
  3. Sign out from the navbar profile menu.
  4. Sign back in using the **Sign In** tab with the registered email/password, then test **Continue with Google** (`signInWithPopup`).
- **Expected Result:**
  1. Registration creates a Firebase Auth user, sets `displayName` via `updateProfile`, and transitions `<App />` from `<AuthGate />` to `<DashboardPage />`.
  2. Logout clears local trip state and returns to `<AuthGate />`.
  3. Subsequent email/password and Google sign-in authenticate the user without error and display their name/email in `<Navbar />`.
- **Actual Result:** Manually executed and verified on the deployed application; authentication, profile state transition, sign-out, and subsequent sign-in functioned as expected without errors.
- **Status:** `PASS`

---

### TC-02: Trip Creation and Firestore Persistence

- **Test Case ID:** `TC-02`
- **Feature Tested:** Creating a new trip in `src/components/TripSetupPage.tsx` and persisting `trips/{tripId}` + starter `itinerary_items/{itemId}` documents via `createTripWithStarterItems()` in `src/services/firestoreService.ts`.
- **Preconditions:**
  1. User is authenticated in Firebase Auth.
  2. `firestore.rules` from the repository has been published to **Firebase Console → `ai-travel-planner-cd399` → Firestore Database → Rules**.
  3. User navigates to the **Trip Setup** page (`Create New Trip`).
- **Test Steps:**
  1. Enter a trip title (e.g., `"Jaipur Semester Break"`), select destination **`Jaipur`**, choose valid departure and return dates (e.g., 3-day window within 14 days), set travellers to `4`, set daily group budget to `₹5,400`, and select interests (`Heritage`, `Food`).
  2. Click **Create Trip**.
  3. Inspect the Dashboard trip list and check the `trips` and `itinerary_items` collections in Firebase Console.
- **Expected Result:**
  1. Client-side validation passes and `createTripWithStarterItems` executes an atomic `writeBatch` writing 1 document in `trips/{tripId}` (with `owner_id == request.auth.uid`, `daily_budget_paise: 540000`, `serverTimestamp()` fields) and starter stops in `itinerary_items/{itemId}`.
  2. Success feedback is shown, the trip appears on `<DashboardPage />`, and matching documents exist in Cloud Firestore.
- **Actual Result:** Manually executed and verified on the deployed application with `firestore.rules` published; trip creation succeeded, saved trips appeared on `<DashboardPage />`, and records persisted to Cloud Firestore without permission errors.
- **Status:** `PASS`

---

### TC-03: Trip Data Persistence After Page Refresh

- **Test Case ID:** `TC-03`
- **Feature Tested:** Persistent Firebase Auth session (`onAuthStateChanged`) and real-time Cloud Firestore hydration (`subscribeUserTripsAndItems`) across a full browser reload.
- **Preconditions:**
  1. User is signed in and has at least one saved trip and associated itinerary stops persisted in Cloud Firestore (`TC-02` completed).
  2. `firestore.rules` is published in Firebase Console (`ai-travel-planner-cd399`).
- **Test Steps:**
  1. Note the saved trip title, destination, dates, itinerary stops, and modified budget assumptions.
  2. Perform a hard browser refresh (`Ctrl+R` / `Cmd+R` or `F5`).
  3. Wait for `Restoring your session...` and Firestore synchronization to complete.
- **Expected Result:**
  1. `onAuthStateChanged` restores the signed-in user without requiring re-login.
  2. `subscribeUserTripsAndItems` queries `trips` and `itinerary_items` filtered by `where('owner_id', '==', uid)` and renders the exact saved trip, itinerary stops, and budget assumptions from Cloud Firestore.
- **Actual Result:** Manually executed and verified on the deployed application; after refreshing the browser, the authenticated session and saved Cloud Firestore trips, itinerary stops, and budget assumptions loaded as expected.
- **Status:** `PASS`

---

### TC-04: Itinerary Generation and Persistence

- **Test Case ID:** `TC-04`
- **Feature Tested:** Rule-based AI itinerary generation (`RuleBasedDemoPlannerService.generateItinerary` in `src/services/aiPlannerService.ts`) and replacement persistence (`replaceTripItineraryInFirestore` in `src/services/firestoreService.ts`).
- **Preconditions:**
  1. User is authenticated with an active trip selected (e.g., destination `jaipur`, 3 days) and `firestore.rules` published.
  2. User navigates to the **Itinerary** page (`src/components/ItineraryPage.tsx`).
- **Test Steps:**
  1. Open the **Demo Rule-Based Assistant** panel on `<ItineraryPage />`.
  2. Select travel interests and click **Generate AI Itinerary**.
  3. Inspect the generated preview (confirming only attractions for the active destination appear, with time slots, durations, costs, and recommendation reasons).
  4. Click **Apply to Trip** and refresh the page to confirm persistence.
- **Expected Result:**
  1. `RuleBasedDemoPlannerService` produces a destination-specific, non-duplicate day-wise schedule from `CURATED_PLACES` + `DESTINATION_LOCAL_EXTRAS` labeled as `Demo Rule-Based Assistant`.
  2. Applying the plan invokes `replaceTripItineraryInFirestore`, atomically deleting previous `itinerary_items` for the trip and creating the newly generated items in Firestore with `owner_id == request.auth.uid`.
  3. The updated itinerary renders immediately and persists after refresh.
- **Actual Result:** Manually executed and verified on the deployed application; generated destination-specific schedules applied cleanly to the active trip and remained persisted in Cloud Firestore.
- **Status:** `PASS`

---

### TC-05: Trip Setup Date Validation

- **Test Case ID:** `TC-05`
- **Feature Tested:** Form date validation in `src/components/TripSetupPage.tsx` (`validate()`) and backend date enforcement in `firestore.rules` (`data.end_date >= data.start_date`).
- **Preconditions:**
  1. User is authenticated and opens the **Trip Setup** page.
- **Test Steps:**
  1. Enter a valid trip title (`"Goa Trip"`), destination (`Goa`), travellers (`4`), and daily budget (`₹7,000`).
  2. Set **Departure Date** to `2026-12-20` and **Return Date** to `2026-12-18` (earlier than departure).
  3. Attempt to submit the form via **Create Trip**.
  4. Repeat with a date range exceeding 14 days (e.g., `2026-12-01` to `2026-12-20`).
- **Expected Result:**
  1. Form submission is blocked before any Firestore write occurs.
  2. Inline validation displays `"Return date cannot be earlier than departure date."` for inverted dates and `"Demo planner supports trips up to 14 days."` for ranges `> 14` days.
  3. Even if bypassed client-side, `firestore.rules` rejects `end_date < start_date`.
- **Actual Result:** Manually executed and verified on the deployed application; invalid date ranges (return date earlier than departure date or durations exceeding 14 days) were blocked by validation with the expected inline error messages.
- **Status:** `PASS`

---

### TC-06: Budget Calculation and Optimization

- **Test Case ID:** `TC-06`
- **Feature Tested:** Dynamic INR budget calculations (`calculateBudgetSummary` in `src/utils/budget.ts`), debounced assumption updates (`updateTripAssumptionsInFirestore`), and rule-based budget optimization (`RuleBasedDemoPlannerService.optimiseForBudget` in `src/services/aiPlannerService.ts`).
- **Preconditions:**
  1. User is authenticated with an active trip containing multiple scheduled itinerary stops and `firestore.rules` published.
- **Test Steps:**
  1. Open **Budget Summary** (`src/components/BudgetSummaryPage.tsx`) and note initial Total Trip Budget, Total Estimated Expenses, Remaining Budget, and Per-Person Total.
  2. Increase `accommodationPerNightPerPerson` or `transportTotal` in the assumptions panel so expenses exceed the total trip budget, and observe the over-budget status and daily bars.
  3. Navigate to **Itinerary** (`src/components/ItineraryPage.tsx`), add or remove an activity, and confirm **Budget Summary** updates consistently.
  4. Trigger **Optimize for Budget** in the AI Travel Assistant, apply the optimized plan, and verify reduced activity costs and Firestore persistence.
- **Expected Result:**
  1. `calculateBudgetSummary()` recalculates `totalTripBudget` (`dailyGroupBudget * tripDays`), `activitiesTotal` (`sum(costPerPerson * travellers)`), `remainingBudget`, `perPersonTotal`, and daily breakdown bars with exact integer summation across days.
  2. `updateTripAssumptionsInFirestore` persists modified assumptions within `firestore.rules` bounds after the 800 ms debounce.
  3. `optimiseForBudget()` swaps or trims higher-cost itinerary stops to lower total spend (or warns if fixed stay/transport/food already exceed the target cap) and persists the updated schedule when applied.
- **Actual Result:** Manually executed and verified on the deployed application; budget summaries updated accurately when itinerary items or assumptions changed, and budget optimization updated and persisted the schedule as expected.
- **Status:** `PASS`

---

## Final Summary

Total Test Cases: 6  
Passed: 6  
Failed: 0  
Overall Result: ALL TESTS PASSED
