# Patungan+ contributor guide

Start each session with this guide, progress.md and Git status. Use progress.md for the latest handoff. Compare it with the working tree and migrations before resuming. Read video.md before any animation work.

## 1. Project Overview
Communicate with the user in Bahasa Indonesia unless asked otherwise. This mobile-first guest app lets Indonesian groups share a room link, review receipts, claim items and settle IDR expenses. Preserve existing behavior and links unless the task explicitly changes them.

## 2. Technology Stack
Use npm and package-lock.json with Node.js >=22.12. See package.json for version ranges. Next.js 15 App Router, React 19, strict TypeScript, Tailwind 4, shadcn-style UI, Lucide, Zod 4, Supabase JS 2 and @google/genai underpin the app. Vercel is the deployment target.

## 3. Repository Structure
- src/app holds pages, metadata and API handlers. Start with /, /demo, /cara-split-bill and /room/[slug].
- src/components groups ui primitives and brand, room, bill and settlement views. src/hooks handles realtime.
- src/app/admin and src/components/feedback handle the private inbox and guest feedback. See src/lib/feedback, src/actions/admin-*.ts, /api/feedback and /api/cron/feedback.
- src/actions owns mutations. src/lib contains engine, validators, formatters, ocr, supabase, security, demo and utilities.
- src/config holds brand and site settings. public/brand serves assets. src/assets includes runtime OpenGraph inputs traced by next.config.ts.
- supabase/migrations holds ordered SQL. src/db/__tests__ checks migrations.

## 4. Architecture Overview
Keep pages and layouts as Server Components. Validate the slug and load the serializable snapshot via getRoomSnapshotBySlug before rendering RoomShell. Keep browser APIs and interactive state in client components.
Use Server Actions for CRUD and a multipart POST handler for public feedback. Keep multipart OCR and receipt uploads in separate POST handlers. Broadcast only room_updated metadata on room:<roomId>. Preserve sender filtering, debounced GET /api/rooms/[slug]/state refresh and reconnect handling in use-room-realtime.ts. Preserve optimistic claims and settlements, including rollback on failure.

## 5. Business Logic and Domain Rules
- Keep src/lib/engine deterministic and pure. No framework, I/O, clock or randomness. Use safe integer Rupiah and SQL BIGINT. For IDR fractions preserve exact integer sen on items and charges through allocation. Use engine/precision.ts for projections to whole Rupiah and keep printed totals and POS rounding intact. Never use floating-point ratios or toFixed for money.
- Split item.totalPrice by positive integer shareCount. Use BigInt largest remainder, breaking ties by descending weight then ascending ID. Preserve signs and exact totals.
- Include the virtual unclaimed bucket. Allocate tax and service by eligible item subtotals, discount by gross, negative rounding by post-discount amounts and positive rounding by gross. Preserve zero-weight fallbacks in bill-split.ts. Cap discount at subtotal + tax + service. Participant totals plus unclaimed must equal the nonnegative grand total.
- Net = paid minus unclaimed on bills paid minus owed. Require zero net sum. Match largest debtor and creditor greedily with deterministic ID ties. Two distinct payers activate the mediator, including multiple contributions on one receipt. A paid pair with a changed amount must show “Nominal berubah”.
- Reconcile Indonesian bundled items, inclusive tax, absolute fees, vouchers and printed totals before editing. Preserve item notes, split portions, payment contributions and paid-transfer review. OCR returns a draft. Validate structured JSON with Zod, reconcile discrepancies and require explicit review and save. Preserve manual entry. Read the model from src/lib/env.ts.

## 6. Coding Standards
Use kebab-case files, PascalCase components and types, camelCase functions and variables, SCREAMING_SNAKE_CASE constants and @/ imports across domains. Keep strict, noUncheckedIndexedAccess and noImplicitOverride. Avoid any. Match existing English identifiers and Indonesian UI, comments and project docs.
Share Zod schemas from src/lib/validators. Validate inputs before data access. Use safeParse and ActionResult<T> from src/actions/types.ts. Return friendly Indonesian errors without raw provider errors or traces. Source brand copy, metadata and WhatsApp attribution from BRAND_CONFIG in src/config/brand.ts.

## 7. UI/UX and Design System Guidelines
Read design-system/patungan/MASTER.md with pages/overrides.md in that directory. The approved overrides supersede generated defaults. Match src/app/globals.css and existing primitives, including Sheet and RupiahText. Use warm paper, emerald confirmation, amber warnings and red debt. Keep tabular figures and the currency formatter.
Design for 360–430px first, centered on larger screens. Preserve 44px touch targets, safe-area bottom actions, visible focus, labeled controls, keyboard access and AA contrast. Show active identity, pending feedback and unclaimed warnings.

## 8. Database and Supabase Guidelines
Review migrations in numeric order, including later function replacements. Use plural snake_case tables and snake_case columns. Keep src/lib/supabase/types.ts, validators/limits.ts, SQL constraints and tests aligned. Trace save_bill_details and the checked edit RPCs through to save_bill_atomic. Preserve revision checks, claims and DP payments. Keep receipt objects private, scoped to the room and accessed via short-lived server-signed URLs. Validate upload size and bytes.

## 9. Authentication and Authorization Conventions
The link grants guest access. From migration 0010, new rooms record the creator in rooms.host_participant_id. Verify the HttpOnly device cookie on the server before Host management actions. Keep owner, payer and active identity separate. Guests choose once, hosts can switch, and account editing is self-only in the UI. Legacy rooms without a recorded owner use only the original browser marker for UX. Never infer ownership from participant order or trust client IDs for authorization.
Keep RLS enabled and anonymous table access denied. Use server-only admin access and verify every related ID against the slug’s room. Browser Supabase is for Broadcast only. Preserve rate limits, room privacy headers and the prohibition on cross-room listings.

Admin access is separate from guest identity. Use Supabase email OTP for one preverified UUID and email. Check the server session and account for every read, change and attachment. Keep feedback tables and Storage private. Never auto-attach receipt data or forward message text, email, tokens, photos or Room links to Telegram. See docs/FEEDBACK.md for setup and retention.

## 10. Testing and Validation Commands
From package.json, use npm run dev locally and npm run start for an existing production build. Before completing a stage run npm run typecheck, npm run lint and npm run test. Use npm run test:watch during iteration, npm run test:coverage for engine changes and npm run build for release validation.
Vitest runs src/**/*.test.ts in Node. Use adjacent __tests__, src/test-utils/supabase-mock.ts and PGlite as applicable. Start math fixes with a failing regression test. Require all engine tests passing without skips, target at least 95% line and branch coverage and 100% for core allocation and settlement.

## 11. Development Workflow
Compare Git status with progress.md and docs/TASKS.md. The historical MVP checklist may predate shipped changes. Use npm run dev with local Supabase per docs/ROOM-RETENTION.md. Keep tests isolated from production. Verify the actual database state before applying migrations. Never replay historical SQL based solely on a missing ledger. Trace existing callers, tests and constraints. Work one focused task at a time. Reuse utilities and components, avoid unrelated refactors or dependencies and consider compatibility with existing rooms. Preserve unrelated user edits. Recent commits use prefixes such as feat(identity) and fix(identity). Commit only when requested.

## 12. Documentation References
Use README.md for setup, .env.example for variable names, docs/PRD.md for acceptance criteria, docs/ARCHITECTURE.md for design intent and THREAT-MODEL.md for trust boundaries. Preserve GEMINI.md and consult .agents/rules/{architecture-and-stack,financial-engine,ui-mobile-first}.md. Report conflicts explicitly, especially older OCR defaults and identity-switching guidance. Verify behavior against source and migrations.

## 13. Available Agent Skills
Read .agents/skills/<name>/SKILL.md before applying a skill. Use financial-math-tdd before engine edits and gemini-receipt-ocr before OCR endpoint or schema changes. Other local references include ui-ux-pro-max for design, unslop for visual refinement and security-audit for defensive guidance.

For UI changes use ui-ux-pro-max and polish with unslop against the approved brand. Verify phone-sized layouts and capture representative states. For animation, marketing/video-gpt sets the minimum production quality. Read video.md for references, review criteria and creative freedom. Local marketing assets may be excluded from Git. Keep existing masters, original voice tracks and Gemini work intact.

## 14. Important Constraints and Restrictions
Keep sensitive environment values out of client code, logs, docs and Git. Use server-only modules for privileged keys. Never perform destructive database operations or modify production without explicit authorization. Keep guest account login/history, multi-currency, PNG/PDF exports and custom percentage splits outside MVP scope.

## 15. Definition of Done
Check the diff for scope, validate affected behavior and run relevant checks above. Follow the applicable manual gates in docs/TASKS.md, including real receipt review, two-client sync and WhatsApp formatting when relevant. Update affected documentation with behavior changes. Report results, skipped or blocked checks and residual uncertainties explicitly.

After each meaningful milestone update progress.md with the date, scope, working-tree vs deployed status, relevant files, checks actually run, gaps and the next safe step. Keep it concise. Never record personal data or credentials. Preserve user decisions across model changes and distinguish proposed work from completed work.
