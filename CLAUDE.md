# Camp Starfish — CLAUDE.md

A comprehensive reference for working in this repository. Read this before making changes.

---

## 1. What This App Is

**Camp Starfish Scheduling App** is a web application built by **Hack4Impact-UMD** for Camp Starfish administrators and staff. Admins manage people (imported from Campminder CSVs), create sessions, add attendees, and generate, edit, validate and publish per-section schedules across three scheduling section types (BUNDLE, BUNK-JAMBO, NON-BUNK-JAMBO) plus COMMON sections. Staff see the published schedules of the sessions they attend and can export them as PDFs.

The app is **role-gated** by Firebase Auth custom claims set in a blocking Cloud Function: `ADMIN`, `STAFF`, `CAMPER` (campers have no login). ADMINs edit; STAFF have read-only access to sessions they attend.

Repository: `Hack4Impact-UMD/camp-starfish`. Production target: Firebase (`us-central1`), project id `camp-starfish`.

---

## 2. Tech Stack

### Frontend (root `package.json`)
- **Framework**: Next.js `16` (App Router), React `19`, TypeScript `^5.9`
- **UI**: Mantine `^9` (core, dates, dropzone, modals, notifications, schedule, ...) + Tailwind CSS `^4` via `tailwind-preset-mantine`
- **Data**: TanStack Query `^5`, TanStack Form, TanStack Table, Zustand (Add Attendees modal), `micro-memoize`
- **Validation**: Zod `^4`
- **Firebase Client SDK**: `firebase ^12`
- **Other**: `@react-pdf/renderer` (PDF export), `@hello-pangea/dnd` (schedule drag and drop), `csv-parse`, `jszip`, `react-icons/md`
- **Dates**: `moment` is used throughout the domain types; `dayjs` is also a dependency (consolidation pending)

### Backend — Cloud Functions (`functions/package.json`)
- Node.js `22`, `firebase-functions ^7` (v2 triggers), `firebase-admin ^13`, Zod `^4`
- **Build**: `tsc && tsc-alias` (resolves `@/*` aliases, which point into the frontend `src/`, at build time)

### Google Apps Script (`apps-script/`)
- esbuild + `clasp`. The `src/` folder currently only holds the manifest and an empty `globals.d.ts`; the preference-sheet code it used to contain has been removed.

### Workspace
Root `package.json` declares npm workspaces: `functions`, `apps-script`, sharing the root `node_modules`.

---

## 3. Repository Layout

```
camp-starfish/
├── apps-script/           # Google Apps Script (Drive/Sheets integration)
│   └── src/
│       ├── features/preferencesSheets/   # Preference sheet generation
│       ├── utils/properties.ts
│       ├── appsscript.json               # GAS manifest
│       └── globals.d.ts
├── docs/headshots/        # Team headshot PNGs
├── functions/             # Firebase Cloud Functions
│   └── src/
│       ├── config/firebaseAdminConfig.ts
│       ├── data/                         # Admin Firestore + Storage ops
│       ├── features/                     # Function business logic
│       ├── types/
│       ├── index.ts                      # Function exports
│       └── serverUtils.ts
├── public/                # Static assets, font files
├── scripts/
│   ├── generate-emulator-data.ts         # Faker-based seed
│   └── generate-theme-override.ts        # Mantine → Tailwind tokens
├── src/                   # Next.js frontend (see §4)
├── test/emulatorData/     # Saved emulator state (auth, firestore, storage)
├── .firebaserc            # Project: camp-starfish
├── .vscode/
├── eslint.config.ts
├── firebase.json
├── firestore.indexes.json # Currently empty
├── firestore.rules
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── README.md
├── storage.rules          # ⚠️ Currently wide-open (see §11)
├── tsconfig.json
└── tsconfig.tsbuildinfo
```

---

## 4. `src/` — Frontend Detail

### Routes (`src/app/`)
| Route | Purpose | Who |
|---|---|---|
| `/` | Login, or `CounselorHomePage` | everyone / ADMIN, STAFF |
| `/program-areas` | `ProgramAreasPage`: create, edit, delete and restore program areas; create, edit and delete freeplay posts | ADMIN |
| `/people` | People directory: edit, change role, delete, CSV import (`UploadPeopleCsvModal`) | ADMIN |
| `/sessions` | Session list (`SessionsPage`, infinite scroll); ADMINs can create sessions, and edit or delete them in edit mode | ADMIN, STAFF (their sessions) |
| `/sessions/[sessionId]` | Session calendar of sections + directory block; ADMINs can create, edit and delete sections (including COMMON ones) from the calendar | ADMIN, STAFF |
| `/sessions/[sessionId]/directory` | Attendee directory table | ADMIN, STAFF |
| `/sessions/[sessionId]/days-off` | Generate, edit and save days off | ADMIN |
| `/sessions/[sessionId]/[sectionId]` | `SectionPage`: activity grid, generate/save/publish, validation, PDF export | ADMIN edits, STAFF view published copy |
| `/sessions/[sessionId]/[sectionId]/preferences` | `PreferencesPage`: enter/edit activity preference ranks per camper (per bunk for bunk jamboree), CSV template + import, printable blank form (PDF); not for COMMON sections | ADMIN |

### Key folders
- `src/features/auth/` — `AuthProvider`, `useAuth`, `RequireAuth`, `signInWithProviderPopup.ts` (Google/Microsoft popup sign-in).
- `src/data/firestore/` — all Firestore access, one module per collection, built on `firestoreClientOperations.ts`. `types/documents.ts` (Firestore shapes), `types/collections.ts` (collection names), `types/queries.ts`.
- `src/hooks/` — TanStack Query wrappers per resource (`use<Verb><Resource>`); list hooks are infinite queries flattened with `flattenFirestoreInfiniteData`.
- `src/features/scheduling/` — `generation/` (bundle, bunk/non-bunk jamboree, days off, night schedules, freeplay), `validation/` (section and night schedule validation), `editing/` (drag-and-drop moves), `publishing/`, `blockManagement/`, `activityManagement/`, `preferences/` (rank entry, CSV template and import), `exporting/` (PDF).
- `src/features/personManagement/` — CSV parsing, the processing callables, and the edit form and row actions for `/people`.
- `src/features/programAreas/`, `src/features/posts/` — sections, modals and form schemas for `/program-areas`; `requiredProgramAreas.ts` lists the areas bundle generation needs, which can't be deleted.
- `src/components/` — shared UI (ActivityGrid, SectionPage, NightScheduleTable, modals, ...).
- `src/types/` — domain types (`people/`, `sessions/`, `scheduling/`).
- `src/styles/` — Mantine theme and component extensions; `theme.css` is generated (`npm run generate:theme`).

---

## 5. `functions/src/` — Cloud Functions Detail

`index.ts` exports:
- **`checkAllowlist`** (`beforeUserCreated`): only accepts Google and Microsoft sign-ins, looks up the email in `people` (ignoring case), rejects campers, unknown emails and already-linked people, stores the `uid` (and `uidLinkedAt`; until the account exists, for up to a minute, `updatePerson` refuses email and role changes and `deletePerson` refuses to delete), and sets `role` / `campminderId` (/ `isSuperAdmin`) claims.
- **`updatePerson`** (callable, ADMIN): edits a person and changes counselors between STAFF and ADMIN, keeping the claims of their Auth account in sync; a new email deletes the old account, so they sign in again with the new one. Refuses email and role changes for super admins and the caller. Sessions keep the attendee snapshot (including the role they're scheduled with), but a demoted ADMIN moves to `attendeeIds.staff` so they can still open their sessions.
- **`deletePerson`** (callable, ADMIN): deletes the Auth account, removes the person from every session (like `removeAttendee`), then deletes the person doc, so a delete that fails partway can be repeated; refuses super admins and the caller.
- **`processCamperCsv` / `processCounselorCsv`** (callable, ADMIN): Zod-validated; create people that don't exist yet and return the IDs that were skipped.
- **`onPersonCreated` / `onPersonUpdated` / `onPersonDeleted`**: keep the paged `personDirectory` collection in sync (pages are capped by entry count).
- **`createAttendees`** (callable, ADMIN): adds people to a session; creates attendee docs, updates bunk docs, session attendee IDs, activity preferences and the days-off schedule in one transaction.
- **`removeAttendee`** (callable, ADMIN): removes a person from a session; deletes their attendee doc and days off, and takes them out of bunk docs, session attendee IDs and camper activity preferences in one transaction. Schedules aren't rewritten: `SectionPage` warns ADMINs about people no longer in the session and offers REMOVE FROM SCHEDULE (then save and publish again).
- **`updateAttendee`** (callable, ADMIN): changes a camper's bunk, age group and swim level, or a staff member's bunk and lead status (ADMIN attendees have nothing to update); keeps bunk docs, session attendee IDs and activity preferences in sync in one transaction. Schedules aren't rewritten.
- **`deleteSession`** (callable, ADMIN): recursively deletes a session and all its subcollections.

Data access lives in `functions/src/data/firestore/` on top of `firestoreAdminOperations.ts`. `adminDb` uses `ignoreUndefinedProperties`.

---

## 6. `apps-script/src/` — Google Apps Script Detail

The preference-spreadsheet code that used to live here has been removed; `src/` only holds `appsscript.json` (manifest, Moment library, Sheets scope, `executionApi.access: "MYSELF"`) and an empty `globals.d.ts`. The app has no Apps Script bridge: the callable endpoint, its client wrappers and the Google OAuth2 token flow have been removed. Build: `npm run build` (esbuild → `dist/`), deploy: `npm run deploy` (`clasp push --force`).

---

## 7. Styling

The app uses **Mantine UI for components and theming** with **Tailwind CSS for layout/utility styling**, kept in sync via `tailwind-preset-mantine`.

- Define design tokens (colors, fonts, radii, spacing) in `src/styles/globalTheme.ts`.
- Run `npm run generate:theme` to:
  1. Run `tailwind-preset-mantine` to emit `src/styles/theme.css`.
  2. Run `scripts/generate-theme-override.ts` to layer additional overrides.
- Component-level Mantine appearance lives in `src/styles/components/<Component>ThemeExtension.ts(x)` and is wired into the Mantine provider.
- Custom fonts (`Lato`, `NewSpirit`, `Besteam`) are loaded from `public/fonts/` via `src/styles/fonts.ts` and `next/font/local`.

When adding new UI:
1. Prefer existing Mantine components with the project's theme.
2. Use Tailwind utilities for spacing/layout, not for re-styling Mantine internals (use the theme extension files instead).
3. Reference theme tokens via Mantine props (`color="blue.6"`) or Tailwind classes that map to the generated CSS variables.

---

## 8. Authentication & Authorization

- Firebase Auth (Google / Microsoft popups) with custom claims `role`, `campminderId` (person ID) and, for ADMINs, `isSuperAdmin`, set by `checkAllowlist` and updated by `updatePerson`. New claims only reach a signed-in user when their token refreshes (up to an hour). Emails are written lowercase (`EmailSchema`); older documents may have mixed case. Callables that change people use `requireCurrentAdmin`, which checks the caller's live account and not just their token.
- Client guard: `src/features/auth/RequireAuth.tsx`; pages also hide editing controls for non-ADMINs.
- Server guard: `firestore.rules`. ADMINs read/write sessions and everything under them; STAFF can read sessions they attend (`attendeeIds.staff`) and only the **published** schedule copy (`publishedSchedule`), never the working `schedule` or `activityPreferences`. `people` and `personDirectory` are readable by ADMINs only, and only Cloud Functions write them. `programAreas` and `posts` are readable by STAFF and ADMINs, writable by ADMINs only. Rules tests: `npm run test:rules`.
- `storage.rules` denies all access (Storage isn't used).

---

## 9. Data Model (Firestore)

```
people/{personId}                 # Campminder person ID
personDirectory/{page}            # { [personId]: { name, role } }, maintained by Cloud Functions
programAreas/{areaId}
posts/{postId}
sessions/{sessionId}              # name, startDate, endDate, attendeeIds { admins, staff, campers { NAV, OCP } }
  ├─ attendees/{personId}         # CAMPER | STAFF | ADMIN snapshot + bunk, ageGroup, level, ...
  ├─ bunks/{bunkNum}              # leadCounselorId (0 = none), counselorIds, camperIds
  ├─ daysOffSchedule/daysOffSchedule
  ├─ nightSchedules/{YYYY-MM-DD}
  ├─ freeplays/{YYYY-MM-DD}
  └─ sections/{sectionId}         # name, type, startDate, endDate, publishedAt
      ├─ schedule/schedule              # working schedule (ADMIN only)
      ├─ publishedSchedule/publishedSchedule  # copy taken at publish (what STAFF read)
      └─ activityPreferences/activityPreferences
```

Block times are stored as time-only values on 1970-01-01; a block repeats on each day of its section. Activity preferences are keyed by camper ID (bunk number for bunk jamboree), then by program area ID (bundle) or activity name (jamboree). Composite indexes are in `firestore.indexes.json`. Source of truth for shapes: `src/types/` and `src/data/firestore/types/documents.ts`. Days off are stored as `YYYY-MM-DD` strings (older documents have timestamps); use `formatCalendarDay` / `parseCalendarDay`.

### Decisions that may change

**One day off makes a counselor miss the whole section** (decided 2026-12-21, for now). A counselor with any day off between a section's start and end dates isn't scheduled in that section at all. This is a current choice, not a fixed requirement, so expect it to change.

- **Why it works this way**: a block repeats on every day of its section, so a schedule can't leave someone out for only one day.
- **Consequence**: everyone gets one day off per full Sunday-Saturday week, so longer sections lose much of their staff. With 40 staff and 8 admins, about 27 of 48 counselors are left for a 3-day section, 13 for 5 days and 1-2 for 7 days (none if those are a full Sunday-Saturday week). The Days Off page shows how many counselors and admins each section keeps and warns when nobody is left, but doesn't prevent it.
- **To change it**, update all of these together:
  - Generation: `generateBundleSchedule.ts`, `generateBunkJamboreeSchedule.ts`, `generateNonBunkJamboreeSchedule.ts`
  - Validation: `validateSectionSchedule.ts` (`SCHEDULED_ON_DAY_OFF`) and `dayOffsDuringSection` in `validationUtils.ts`
  - Days off: `hasDayOffInSection` (used by `getDayOffCosts`, `getDaysOffWarnings` and `getSectionAvailability`) in `generateDaysOffSchedule.ts`, and the text in `daysOffWarningMessages.ts` and `SectionAvailabilityTable.tsx`
  - Making someone miss only their day off also needs per-day assignments or substitutes in the schedule's data model.
- Night schedules aren't affected: they check the exact date.

**About one staff member per camper** (not confirmed with the camp). Validation warns when an activity's staff and camper counts differ by more than one (`MAX_STAFFING_IMBALANCE` in `validation/constants.ts`), and `generateBundleSchedule.ts` aims for the same ratio. With fewer staff than campers, nearly every activity gets this warning. Ask the camp for their real target before changing it.

---

## 10. Build, Run, Test

### Local dev
```bash
# Install (root + workspaces)
npm install

# Frontend (Next.js, Turbopack)
npm run dev                    # → http://localhost:3000

# Type-check the frontend without emitting
npm run compile

# Lint
npm run lint
```

### Firebase Emulators (with seeded test data)
```bash
firebase emulators:start --import=./test/emulatorData
```
Ports (see `firebase.json`):
- Auth: `9099`
- Functions: `5001`
- Firestore: `8080`
- Hosting: `5000`
- Storage: `9199`
- Emulator UI: `4000`

### Cloud Functions
```bash
cd functions
npm run build           # tsc && tsc-alias
npm run build:watch     # rebuild on change
npm run serve           # build + start emulator (functions only)
npm run deploy          # firebase deploy --only functions
npm run logs
```

### Apps Script
```bash
cd apps-script
npm run build           # esbuild → dist/
npm run deploy          # build + clasp push --force
```

### Theme regeneration
```bash
npm run generate:theme  # after editing src/styles/globalTheme.ts
```

### Seed emulator from scratch
```bash
npx tsx scripts/generate-emulator-data.ts
```
(See `scripts/generate-emulator-data.ts` — uses `@faker-js/faker` to seed users, sessions, sections, schedules.)

### Tests
There is **no unit test framework wired up** (no Jest/Vitest config, no `.test.*` files). Validation is currently manual against the Firebase emulator. `firebase-functions-test ^3.1.0` is installed in `functions/` but no test files exist there yet.

---

## 11. Known Issues, Risks & Missing Pieces

1. **Unwired generators**: `useGenerateNightSchedules` and `useGenerateFreeplaySchedule` exist but no UI calls them, so the app never generates night schedules or freeplays. PDF export works without a freeplay (the freeplay column shows N/A).
2. **Apps Script**: `apps-script/src` contains no script code (only the manifest and an empty `globals.d.ts`), and nothing in the app calls Apps Script. `tsc -p apps-script` fails on node_modules typings (the esbuild build is unaffected).
3. **Day-off rule**: generators and validation treat a counselor with any day off during a section as unavailable for that whole section. This may change; see "Decisions that may change" in §9.
4. **Dual date libraries** (`moment` and `dayjs`).
5. **No unit test framework**; only the Firestore rules tests (`test/rules/`).
6. **Bundle generation isn't optimal**: `generateBundleSchedule.ts` makes one pass with random tie-breaks, so results differ per run and can contain avoidable issues. What can be done:
   - Only put swim and OCP chat in their allowed blocks (`NAV_SWIM_BLOCK_IDS`, `OCP_SWIM_BLOCK_IDS`, `OCP_CHAT_BLOCK_IDS`), or report the misplaced activity once. It currently uses any block that has the activity, which gives one error per camper.
   - Spread campers evenly. Activities are filled to a maximum, so the last one can end up below the minimum of 4.
   - Avoid no-no conflicts it could prevent. A camper is placed with someone on their no-no list when the other activities are full.
   - Generate several schedules and keep the one with the fewest errors.

   Many issues come from the section's setup instead: fewer admins than activities in a block, too many activities for the number of campers, or no alternate period off for program counselors.

---

## 12. Conventions & Guidelines

- **Imports**: use the `@/*` alias for everything under `src/`. ESLint is configured with `import/no-unresolved` as an error.
- **Data access**: never call the Firebase SDK directly from a component. Go through `src/data/*` (raw operations) and `src/hooks/*` (TanStack Query wrappers).
- **Types**: domain types live in `src/types/<domain>/`. Document types (Firestore shapes) live in `src/data/types/documents.ts`. Keep them separate.
- **Validation**: validate at boundaries (Cloud Function inputs, callable function payloads, form submissions) with Zod.
- **No console logs in committed code** (per the README's PR checklist).
- **PRs**: link to a GitHub issue, request a tech lead review, delete the branch on merge.
- **Mantine theme overrides** belong in `src/styles/components/`, not inline `styles={{ ... }}` props on individual components.

---

## 13. Quick Reference — Where to Look

| If you need to… | Look in… |
|---|---|
| Add a page | `src/app/<route>/page.tsx` |
| Add a Firestore read/write | `src/data/<resource>.ts` + `src/hooks/<resource>/` |
| Change a domain shape | `src/types/<domain>/` and `src/data/types/documents.ts` |
| Add a Cloud Function | `functions/src/features/` and re-export in `functions/src/index.ts` |
| Tighten security rules | `firestore.rules`, `storage.rules` |
| Adjust theme | `src/styles/globalTheme.ts`, then `npm run generate:theme` |
| Restyle a Mantine component globally | `src/styles/components/<Component>ThemeExtension.ts(x)` |
| Add scheduling logic | `src/features/` (scheduler files) |
| Modify the Apps Script project | `apps-script/src/` |
| Seed local data | `scripts/generate-emulator-data.ts` |

---

## 14. Team

| Name | Role | Contact |
|---|---|---|
| Nitin Kanchinadam | Tech Lead | nitin.kanchinadam@gmail.com |
| Esha Vigneswaran | Tech Lead | eshav@terpmail.umd.edu |

Project sponsored by **Hack4Impact-UMD** for **Camp Starfish**.