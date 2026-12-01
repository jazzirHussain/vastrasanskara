# M12 — Skip to a stage, designer appointments, marketing tracker: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Multi-stage "Skip to", appointment booking for designers, and a weekly marketing tracker with an at-a-glance scorecard.

**Architecture:** `skip_to` is a new stage action computed in `packages/shared/src/production.js` and applied by `recordStageAction`. Designer appointments are a permission change plus fixes for front-desk assumptions. Marketing is a new `marketing` module (model/service/routes) that reuses the import engine's `readImportFile`/`templateXlsx` helpers, plus a new web feature.

**Tech Stack:** Node/Express, Mongoose, zod (`@vs/shared`), exceljs, React + Mantine, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-m12-skip-to-appointments-marketing-design.md`

## Global Constraints
- Branch `m12-skip-appointments-marketing` off `develop`; merged `--no-ff` at the end. Commit subjects end with `(M12 Task N)`.
- No renaming of existing identifiers. Model/service/routes per module. Test-first. No deploy work.
- Heritage palette and existing dataviz conventions for any new UI (scorecard status colours: on track = sage, slipping = bronze, off track = kumkum).
- Marketing permissions: `marketing.view`, `marketing.write` → admin and operations only. Designers get `appointments.write` and `enquiries.write`.
- Template columns, in this exact order: Week starting, Platform, Handle, Posts published, Reels published, Stories published, Followers gained, Total followers, Reel views, Reach, Interactions, Leads generated, Notes. Platforms: Instagram, Facebook, YouTube, Pinterest, WhatsApp, Other.

## Review Focus
1. Skip to with a garment on hold / with a vendor / target already skipped → refused, nothing applied — Task 1 tests.
2. Skip to crossing Materials ready uses materials exactly once — Task 1 test.
3. A designer booking an appointment never receives a money field and sees the full calendar — Task 3 test.
4. Marketing sheet with a bad cell (text in a number column, missing handle, duplicate handle+week rows in one file) → that row errors, others save — Task 4 tests.
5. Scorecard with no targets set, or with only one week stored → shows trend/"not enough weeks yet", never NaN/∞ (reels = 0 → views per reel blank) — Task 5 tests.

---

### Task 1: `skip_to` stage action (shared + API)
**Files:** Modify `packages/shared/src/production.js` (action list, the transition function around the `case 'skip'`), `packages/shared/src/schemas/production.js` (`stageActionSchema`: `targetStage` required for `skip_to`; reason required as for skip; materials rule at ~line 60 extended to `skip_to` when the jump crosses `materials_ready`), `apps/api/src/modules/production/service.js` (`USES_MATERIALS`/materials handling, applying several plan-entry skips), history label in `apps/api/src/modules/production/*` where event text is built. Tests: `packages/shared/test/production.test.js` (or the existing shared production test file), `apps/api/test/production-actions.test.js`.
**Interfaces — Produces:** action `'skip_to'` with input `{ action: 'skip_to', targetStage, reason, photoKeys?, materials? }`; transition returns `changes.skipMany: [{ stage, reason }]` and the new working stage = `targetStage`; event `{ action: 'skip_to', stage: <working>, targetStage, skippedStages: [...], reason }`. Export `skipToTargets(garment) → stage keys` (later work stages + `ready_for_pickup`, excluding skipped) for the web.
- [ ] Step 1: failing tests — shared: targets list; jumping from pattern_making to tailors skips pattern_making…masters_cutting; target ≤ working, skipped target, unknown stage → `SKIP_TARGET_INVALID`; refusals where single skip refuses (on hold, with vendor). API: one transaction; plan entries marked skipped with the reason; one history event listing stages; materials consumed once when crossing materials_ready; designer limited to own garments; nothing changes on refusal.
- [ ] Step 2: run `npx vitest run packages/shared/test apps/api/test/production-actions.test.js` — FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: tests pass; `npx vitest run apps/api/test/production-*.test.js` pass.
- [ ] Step 5: commit `feat(production): skip to a later stage in one step (M12 Task 1)`.

### Task 2: "Skip to…" in the web
**Files:** `apps/web/src/features/orders/StageActionDialog.jsx` (reason set, target dropdown, materials step when crossing materials_ready), the garment action menu that offers Skip (find via `grep -rn "'skip'" apps/web/src`), `GarmentHistory.jsx` (label "Skipped to <stage>: <list> — reason"). Tests in the existing orders/production web tests.
**Interfaces — Consumes:** Task 1 `skipToTargets`, action `skip_to`.
- [ ] Step 1: failing tests — menu shows "Skip to…"; dialog lists only later stages (labels); reason required; submit sends `{ action: 'skip_to', targetStage, reason }`; history shows the combined line.
- [ ] Step 2–4: run (FAIL) → implement → PASS (web suite).
- [ ] Step 5: commit `feat(web): skip to a later stage (M12 Task 2)`.

### Task 3: Designers book appointments
**Files:** `packages/shared/src/permissions.js` (designer gains `APPOINTMENTS_WRITE`, `ENQUIRIES_WRITE`), affected API queries/routes in `apps/api/src/modules/appointments/*`, `apps/api/src/modules/enquiries/*`, web `features/appointments/*`, `features/dashboard/DashboardPage.jsx:85`, `features/orders/GarmentPanel.jsx:122`, permission tests (`apps/api/test/front-office-permissions.test.js`, `packages/shared` permission tests, web nav tests).
- [ ] Step 1: failing tests — designer can book/move/cancel for another designer (the owner); sees every designer's calendar; can create an enquiry while booking; responses to designers carry no money fields (reuse the existing "no money field" checks); designer still cannot read others' orders.
- [ ] Step 2–4: run → implement (fix any front-desk assumption found) → full api + web suites pass.
- [ ] Step 5: commit `feat(appointments): designers book appointments for anyone (M12 Task 3)`.

### Task 4: Marketing data — model, template, upload
**Files:** Create `apps/api/src/modules/marketing/{model.js,service.js,routes.js,sheet.js}`; register routes where other modules are mounted; add model to `apps/api/src/models.js`; permissions in `packages/shared/src/permissions.js`; shared zod schema `packages/shared/src/schemas/marketing.js` (row schema, platforms). Tests: `apps/api/test/marketing-upload.test.js`.
**Interfaces — Produces:**
- Model `MarketingWeek` (collection `marketingWeeks`): `{ branchId, weekStart: 'YYYY-MM-DD' (Monday), platform, handle (lower-cased, leading @ kept), posts, reels, stories|null, followersGained, totalFollowers, reelViews, reach|null, interactions|null, leads, notes, upload: { by, at, fileName } }`, unique `{ branchId, handle, weekStart }`.
- `GET /v1/marketing/template.xlsx` (marketing.write) — built with `templateXlsx`-style helper, one example row.
- `POST /v1/marketing/uploads/preview` (marketing.write, multipart file) → `{ rows: [{ rowNo, status: 'ready'|'replace'|'error', data, errors? }], counts }`; `POST /v1/marketing/uploads` (same file + `Idempotency-Key`) → saves ready/replace rows, returns counts. Parsing via `readImportFile`.
- [ ] Step 1: failing tests — template headers exactly as Global Constraints; any date moves to its Monday; text in number column / negative / missing handle / unknown platform → row error naming the column; duplicate handle+week inside one file → second row errors; existing week → `replace`; save writes ready+replace, skips errors; designer 403; operations allowed.
- [ ] Step 2–4: run → implement → pass.
- [ ] Step 5: commit `feat(marketing): weekly sheet template and upload (M12 Task 4)`.

### Task 5: Marketing analytics and targets (API)
**Files:** `apps/api/src/modules/marketing/analytics.js` (pure functions) + routes; settings: add `marketingTargets: { posts, reels, followersGained, viewsPerReel, leads }` (nullable ints) to `packages/shared/src/schemas/settings.js` defaults/schema. Tests: `apps/api/test/marketing-analytics.test.js`, shared settings test.
**Interfaces — Produces:** `GET /v1/marketing/summary?handle=&weeks=12` (marketing.view) → `{ handles: [...], latestWeek, scorecard: [{ metric, label, value, previous, avg4, target, status: 'on_track'|'slipping'|'off_track'|'no_data', reason }], verdict: { met, total, text }, worth: { weeks: [{ weekStart, leadsReported, enquiries, orders }] }, trend: [{ weekStart, totalFollowers, followersGained, viewsPerReel, leads, posts, reels }] }`.
Scoring (pure, documented in code): with a target → on_track if value ≥ target, slipping if ≥ 80% of target, else off_track; without a target → vs 4-week average: on_track ≥ avg, slipping ≥ 90% avg, else off_track; fewer than 2 weeks → `no_data` "Not enough weeks yet". Derived metrics skip division by zero (null). Worth: enquiries with `source: 'instagram'` created in the week (IST) and orders converted from them.
- [ ] Step 1: failing tests for each scoring branch, zero reels, single week, multi-handle aggregation (all handles summed unless `handle` given), worth counts with enquiries/orders fixtures, verdict text "Marketing is on track: N of M goals met this week" / "needs attention" when fewer than half met.
- [ ] Step 2–4: run → implement → pass.
- [ ] Step 5: commit `feat(marketing): scorecard, worth check and trends (M12 Task 5)`.

### Task 6: Marketing web — page, upload, targets, Home tile
**Files:** Create `apps/web/src/features/marketing/{MarketingPage.jsx,UploadWeek.jsx,Scorecard.jsx,Trends.jsx,marketingApi.js,marketing.test.jsx}`; nav item "Marketing" (permission `marketing.view`) in `apps/web/src/layout/navItems.js`; route in `App.jsx`; Settings → "Marketing" tab for targets (admin, `settings.edit`); Home tile `features/dashboard/tiles/MarketingTile.jsx` for users with `marketing.view` (follow how other tiles are registered).
- [ ] Step 1: failing tests — page shows verdict line and one card per scorecard metric with status label + colour; handle filter refetches; "Show as table" lists weeks; upload: download template, choose file, preview rows with statuses and errors, Save week sends file with Idempotency-Key, success message; targets save `marketingTargets`; designers don't see the nav item; Home tile shows verdict and links.
- [ ] Step 2–4: run → implement (charts via existing `components/charts` patterns; load `dataviz` skill for any new chart) → web suite passes. Screenshot the page with seeded weeks (load `run` skill) to `<scratchpad>/m12-marketing.png` and check against the spec.
- [ ] Step 5: commit `feat(web): marketing tracker page, upload and targets (M12 Task 6)`.

### Finish
- [ ] Full `npm test` green; merge into `develop` `--no-ff`.
