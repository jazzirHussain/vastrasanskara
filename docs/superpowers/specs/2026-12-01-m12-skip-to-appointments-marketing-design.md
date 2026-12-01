# M12 — Skip to a stage, designer appointments, marketing tracker

Date: 2026-12-01 · Status: approved ("complete all 3" — the owner handed the remaining calls to the builder; every call below marked *Call* is the builder's, listed for the owner to check)

## 1. Skip to a stage

**Today:** the garment action "Skip" (`recordStageAction` with action `skip`, `packages/shared/src/production.js`) moves past the working stage with a reason, marks that plan entry `skipped`, and for Materials ready also uses the garment's planned materials (`USES_MATERIALS`).

**Want:** a **Skip to** dropdown that jumps forward over several stages at once with one reason. It can never go back.

- New action `skip_to` with `targetStage` and `reason` (required, same rules as skip's reason). Allowed targets: work stages after the working stage, up to and including `ready_for_pickup`; never the working stage or earlier; never a stage already skipped.
- Effect equals skipping each stage from the working stage up to (not including) the target, one after another: each gets its plan entry marked `skipped` with the reason, Materials ready uses materials exactly as a single skip does, and the garment's working stage becomes the target. *Call:* history records **one** `skip_to` event listing the skipped stages (readable as "Skipped Pattern making, Handwork, Quality check — reason"), not one event per stage.
- *Call:* if any skipped stage could not be skipped singly (e.g. the garment is with a vendor, on hold, or the stage has rules that refuse a skip), the whole jump is refused with that stage named; nothing is half-applied (one transaction).
- Same permission as Skip (`production.update`); designers keep their own-garments scope.
- UI: in the garment's stage actions, next to Skip, a "Skip to…" item opens the action dialog with a stage dropdown (later stages only, labelled) and the reason field; photos optional as for skip. Production board bulk actions are not changed.
- Plan dates for the skipped stages stay as they were but are shown as skipped (as single skip does today).

## 2. Appointments for designers

**Today:** designers have `appointments.own` (see and mark only their own); booking, moving and cancelling need `appointments.write` (operations, admin).

**Want:** designers take appointments for the owner, so they must book, move and cancel appointments for any designer, including the owner.

- *Call:* give the designer role `appointments.write`. They then see the full calendar for every designer and can book, move and cancel, exactly like the front desk.
- Booking needs a party: an existing customer (designers already have `customers.read`) or an enquiry. *Call:* also give designers `enquiries.write`, so a walk-in or phone prospect can be added as an enquiry while booking. Designers still cannot see money, orders other than their own, or settings.
- Check every screen and API path behind `appointments.write` and `enquiries.write` for assumptions that the user is front desk (e.g. queries scoped by designer, the "Book" entry points on Home, GarmentPanel's fitting booking, notifications) so that a designer gets a working flow, with no money fields leaking. Update the permission table tests.

## 3. Marketing team tracker

**Want:** the marketing team fills a standard weekly Excel; the operations manager uploads it every week; the system stores it and shows, at a glance, whether the marketing team is gaining worth, plus analytics per handle.

### The sheet (*Call:* the system provides the standard template)
A downloadable `Marketing weekly template.xlsx` (first sheet "Weekly", headings only, one row per account per week; an account is a platform and handle, so the same handle on Instagram and Facebook is two accounts). The example row is on the "How to fill" sheet, and any row whose Notes start with "EXAMPLE" is skipped on upload, so an untouched template saves nothing. Columns, in order:

| Column | Type | Notes |
|---|---|---|
| Week starting | date | Monday of the week (any day is moved back to its Monday) |
| Platform | text | Instagram, Facebook, YouTube, Pinterest, WhatsApp, Other |
| Handle | text | e.g. @vastrasanskara; stored lower-case with one leading @ (`vastrasanskara` and `@VastraSanskara` are the same); no spaces |
| Posts published | whole number | |
| Reels published | whole number | |
| Stories published | whole number | optional |
| Followers gained | whole number | net new this week |
| Total followers | whole number | at week end |
| Reel views | whole number | total views of the week's reels |
| Reach | whole number | optional |
| Interactions | whole number | likes+comments+shares+saves, optional |
| Leads generated | whole number | DMs/calls/forms the team counts as leads |
| Notes | text | optional |

Derived, not entered: views per reel = reel views ÷ reels; engagement rate = interactions ÷ reach; follower growth % = gained ÷ (total − gained).

### Upload
- New permission `marketing.write` (operations, admin) and `marketing.view` (operations, admin). Designers: none.
- Upload page reuses the import engine's file reading (`apps/api/src/modules/imports/sheets.js`) but has its own routes in a new `marketing` module (the general import screen stays admin-only).
- Upload shows a preview: each row as ready / will replace / error (with the cell and reason), then **Save week**. *Call:* a row for a (platform, handle, week) already stored **replaces** it (the team corrects numbers); the preview says so. Errors block only their row.
- Each stored week keeps who uploaded it and when, and the source file name.

### The page: Marketing
1. **Scorecard (the glance):** for the latest week, per metric — value, change vs previous week, vs 4-week average, and vs target — shown as a coloured status: on track (sage), slipping (bronze), off track (kumkum). One overall verdict line at the top, e.g. "Marketing is on track: 5 of 6 goals met this week" — this is the "gaining worth" answer.
2. **Targets:** admin sets weekly targets per metric (posts, reels, followers gained, views per reel, leads) in Settings → Marketing; defaults blank (no target → scored only on trend).
3. **Worth check (from our own records):** leads the team reported vs enquiries recorded in the system with source `instagram` (and other social sources if added) in that week, and orders taken from those enquiries — so the owner sees whether reported leads turn into business. *Call:* uses existing enquiry `source`; no new source values.
4. **Trends:** line charts for total followers, weekly followers gained, views per reel, leads (last 12 weeks), filterable by handle; a weekly table below ("Show as table") with every stored value.
5. Uses the heritage palette and dataviz rules already in the app.

Home dashboard: a small "Marketing" tile with the overall verdict for admin (link to the page). *Call.*

## Non-goals
Pulling numbers from Instagram/Meta APIs; per-post data; editing a stored week by hand on the page (re-upload instead); marketing access for designers.

## Constraints
Separation of concerns (model/service/routes per module); test-first; owner rule from M10: no renaming of existing identifiers; no deploy work; branch `m12-…` merged `--no-ff` into develop.
