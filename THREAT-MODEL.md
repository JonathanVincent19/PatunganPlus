# Threat model: Patungan+
<!-- threat-model-format: 1 -->

## System
Patungan+ is a mobile-first collaborative split-bill and multi-bill expense mediator web application built on Next.js 15 App Router, deployed on Vercel (confirmed by the owner), backed by Supabase PostgreSQL, Supabase Private Storage (`receipts`), Supabase Realtime Broadcast, and Google Gemini API (`@google/genai`) for Indonesian receipt OCR. Access operates in Guest Mode via high-entropy room URL slugs (`/room/[slug]`) without user accounts or sessions. Tests (`src/**/__tests__/**`), demo fixtures (`src/lib/demo/**`), agent skills (`.agents/**`), and design documentation (`docs/**`, `design-system/**`) do not carry production user secrets.

## Principals
- P1 Anonymous internet visitor: anyone reaching the public deployment over HTTPS without knowing a valid room slug. Controls: HTTP headers, request URLs, query parameters, `createRoomAction` payloads, and guesses against `/room/[slug]` or `/api/**`. Trusted for: creating a new Room within rate limits and viewing `/` and `/demo`.
- P2 Room guest (link holder): anyone possessing a valid `/room/[slug]` link (shared via WhatsApp or direct copy). Controls: participant CRUD, bill CRUD, receipt photo uploads, OCR scan requests, item claims, settlement paid toggles, and local browser identity selection (`localStorage`). Trusted for: collaborative editing strictly inside their own Room (`room_id` resolved from `slug`), and nothing outside it.
- P3 Untrusted external AI output (Gemini OCR): responses from Google Gemini API parsing attacker- or guest-supplied receipt images. Controls: JSON strings, merchant/item names, prices, tax/service/discount/rounding integers, and warnings. Trusted for: nothing; every field must be schema-validated and reviewed manually before DB writes.
- P4 Server runtime & database owner (Vercel + Supabase `service_role`): server-side Next.js Route Handlers and Server Actions holding `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY`. Trusted for: enforcing all room boundaries, storage isolation, rate limits, and integer financial invariants.

## Assets
- A1 Participant payment details (`participants.payment_method`, `participants.payment_account`): bank account numbers and e-wallet phone numbers exposed to scraping or cross-room read.
- A2 Private receipt images (`storage.buckets` `receipts`): uploaded receipt photos that may contain merchant location, card last-4 digits, or personal order details.
- A3 Server credentials & paid API quota (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`): full DB/storage bypass if leaked, or financial exhaustion via unthrottled OCR calls.
- A4 Cross-room data integrity (`rooms`, `bills`, `bill_items`, `item_claims`, `settlements`): unauthorized modification, deletion, or claim corruption of another Room via IDOR.
- A5 Financial calculation integrity (`src/lib/engine/**`): zero-discrepancy integer IDR allocation and debt simplification without NaN, float drift, negative totals, or crash.

## Wanted
- W1 Cross-room IDOR read, write, delete, or signed-URL access across different Rooms (`P2` accessing Room B using Room A's slug). Where: S1, S2, S3, S5. Why: link holders of one Room must never inspect or mutate another Room's participants, bills, claims, settlements, or receipt images.
- W2 Unauthenticated scraping or direct Supabase `anon`/RPC access to tables or private `receipts` storage. Where: S5. Why: Guest Mode relies on server-mediated slug authorization and deny-all RLS.
- W3 Secret exposure (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) into client bundles, responses, Realtime broadcasts, or error messages. Where: S1, S2, S3, S4, S6. Why: leaking service_role compromises all Rooms and leaking Gemini key exposes billing quota.
- W4 Malicious file upload, MIME spoofing, path traversal, or OCR cost/DoS amplification against `/api/ocr` and `/api/rooms/[slug]/receipts`. Where: S2. Why: unauthenticated or link-holding attackers may abuse Gemini quota or upload non-image payloads.
- W5 Stored or reflected XSS, HTML/prompt-output injection, or unhandled server crashes from untrusted receipt text, participant names, or Gemini JSON output. Where: S2, S3, S4. Why: arbitrary strings from OCR and guests are rendered across all room participants' browsers.
- W6 Financial invariant violation (non-integer money, negative grand total, discount exceeding total, division by zero, or unbalanced settlement ledger) reachable from untrusted input. Where: S1, S2, S7. Why: corrupted bill totals break settlement accuracy or crash room rendering.

## Not wanted
- N1 Same-room tampering by a valid link holder (`P2` choosing another participant's identity in `localStorage` inside the same Room, or editing bills/items in a Room whose link they hold). Guest identity remains self-asserted. Host management is verified separately on rooms with an owner (I22). Legacy rooms retain UI-only Host controls.
  Reason: accepted risk of login-less Guest Mode MVP; account authentication is explicitly deferred to Phase 2. Source: `docs/PRD.md` Section 7 & `GEMINI.md` Section 5.
- N2 In-memory rate limiter reset across cold starts or independent serverless instances on Vercel (without Redis/Upstash).
  Reason: accepted trade-off for MVP without external Redis dependency (assumed); report only if a single-instance bypass or missing limiter exists on an endpoint. Source: `docs/PRD.md` MVP scope (assumed). The Vercel deployment itself is confirmed (see Deployment facts); the acceptance of this trade-off remains an assumption until the owner states otherwise.
- N3 Hardening-only cosmetic or theoretical findings with no reachable boundary violation (e.g., missing CSP report-uri on static assets, timing differences on non-secret fields).
  Reason: out of priority without concrete affected principal or resource. Source: audit policy.

## Validation
- V1 Every finding must trace concrete source paths from a principal's controlled input to the affected sink/resource and show which invariant or boundary check is missing or bypassable.
- V2 Do not assume external Vercel/Supabase dashboard settings not present in source; mark unresolved deployment-only controls as open conditions for owners.
- V3 Pure financial engine invariants can be verified locally with `npm run test` (`vitest run`).
## Deployment facts
Confirmed by the owner: the app is deployed on Vercel. The platform behaviours below come from Vercel documentation, not from source code.
- D1 Client IP. Vercel overwrites `X-Forwarded-For` and does not forward external IPs, so a client cannot spoof it. `x-vercel-forwarded-for` and `x-real-ip` carry the same value. `extractClientIp` reads `x-vercel-forwarded-for` first. Source: https://vercel.com/docs/headers/request-headers.
  - Not applicable on Vercel: IP spoofing through `X-Forwarded-For` (earlier audit finding on `src/lib/security/rate-limit.ts`).
  - Open condition: if another proxy or CDN (for example Cloudflare) is placed in front of Vercel, every client appears with the proxy's IP and per-IP limits stop working. Re-evaluate before adding one.
- D2 Request body size. Vercel Functions reject bodies above 4.5 MB by default with 413 `FUNCTION_PAYLOAD_TOO_LARGE`, before the route handler runs. Source: https://vercel.com/docs/functions/limitations.
  - Not applicable on Vercel: unbounded `request.formData()` buffering in `src/app/api/ocr/route.ts` and `src/app/api/rooms/[slug]/receipts/route.ts`.
  - Open condition: the optional 20 MiB body limit (`VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`) removes this protection. The routes still reject a declared `Content-Length` above 4.5 MB (`isDeclaredBodyTooLarge`), but chunked requests without that header are not covered.
- D3 Rate limiter scope. The in-memory limiter is per serverless instance (see N2). It reduces abuse but is not a global quota.
- D4 Owner actions that source code cannot prove:
  - `supabase/migrations/0003_hard_limits.sql` applied to the production database. Until then the database-level limits do not exist.
  - Node.js version in Vercel project settings is 22.12 or newer (`package.json` `engines`).
  - Spend cap or quota set on `GEMINI_API_KEY`.
  - Not verified: whether `@supabase/storage-js` normalises percent-encoded `..` segments. The strict path check (`isReceiptPathForRoom` and `chk_bills_receipt_path_format`) prevents such paths from being stored, so the answer no longer affects exposure.

## Surfaces

### S1 Server Actions (Room, Participant, Bill, Claim, Settlement CRUD)
- paths: `src/actions/*.ts`, `src/lib/validators/*.ts`
- reached by: P1 (`createRoomAction`), P2 (all room-scoped actions)
- input: Zod-parsed action payloads (`roomSlug`, `billId`, `billItemId`, `participantId`, `actorParticipantId`, `receiptImagePath`, item prices/quantities, `senderClientId`)
- invariants:
  - I1 Every Server Action validates input with Zod `safeParse` before touching DB. Enforced: `src/actions/*.ts` + `src/lib/validators/*.ts`.
  - I2 Every room-scoped action resolves `room` from `roomSlug` and verifies entity ownership (`assertParticipantInRoom`, `assertBillInRoom`, `assertBillItemInRoom`, `.eq("room_id", room.id)`). Enforced: `src/lib/supabase/room-queries.ts` & `src/actions/*.ts`.
  - I3 `saveBillAction` verifies `receiptImagePath` matches exactly `<room.id>/<uuid>.<ext>` (`isReceiptPathForRoom`), enforces money and count limits from `src/lib/validators/limits.ts`, and persists atomically via `save_bill_atomic` RPC. The same limits and the receipt path format are enforced again in `supabase/migrations/0003_hard_limits.sql`. Enforced: `src/actions/bill.ts` `saveBillAction`.
  - I4 `createRoomAction` enforces per-IP rate limiting before inserting rows. Enforced: `src/actions/room.ts` `createRoomAction` & `src/lib/security/rate-limit.ts` `consumeRateLimit`.
  - I5 `toggleSettlementPaidAction` enforces `actorParticipantId` belongs to the room and equals either `fromParticipantId` or `toParticipantId`. Enforced: `src/lib/validators/settlement.ts` & `src/actions/settlement.ts`.
  - I20 `upsertParticipantAction` only changes a participant's payment fields (`payment_method`, `payment_account`) when `actorParticipantId` equals that participant, and only accepts payment fields on insert when `asSelf` is true; `createRoomSchema` only accepts payment fields for the first participant (the creator). The actor is declared by the browser, same trust level as I5. Enforced: `src/actions/participant.ts`, `src/lib/validators/participant.ts`, `src/lib/validators/room.ts`.
  - I21 Participant names are unique per room after `normalizeParticipantName` (case, whitespace, diacritics, zero-width characters, and `. - _ ' ,` ignored). `upsertParticipantAction` rejects duplicates on insert and rename with `DUPLICATE_NAME`; `createRoomSchema` rejects duplicates in the initial list. Existing duplicate rows are left untouched. Enforced: `src/lib/formatters/participant-name.ts`, `src/actions/participant.ts`, `src/lib/validators/room.ts`.
  - I22 Rooms created through migration 0010’s RPC store one creator and a room-scoped digest. The server verifies an HttpOnly device cookie before participant deletion, merging, editing the Host or managing others. Active identity and payment status never grant Host access. Guest self-join and guest self-edits still rely on a claimed identity. Losing the cookie loses Host access. Rooms with no recorded owner retain the local Host marker and lack server Host verification. See `src/lib/security/room-host.ts`, `src/actions/participant.ts` and `src/lib/utils/identity-lock.ts`.
- sinks: Supabase `service_role` DB mutations, SQL RPC `save_bill_atomic`, Storage delete/signed-URL generation, Realtime broadcast.

### S2 Multipart Upload & AI OCR API Route Handlers
- paths: `src/app/api/ocr/route.ts`, `src/app/api/rooms/[slug]/receipts/route.ts`, `src/lib/ocr/*.ts`, `src/lib/security/*.ts`
- reached by: P1, P2, P3
- input: `multipart/form-data` (`roomSlug`, `image` binary file), HTTP IP headers (`x-vercel-forwarded-for`, `x-forwarded-for`, `x-real-ip`), Gemini JSON response
- invariants:
  - I6 Both endpoints reject a declared `Content-Length` above 4.5 MB, verify IP rate limit, valid `roomSlug` existence in DB, and per-room rate limit before calling Gemini or uploading to Storage. The upload endpoint also enforces a quota of 100 receipt photos per room and removes unreferenced photos older than 1 hour. Enforced: `src/app/api/ocr/route.ts` `POST`, `src/app/api/rooms/[slug]/receipts/route.ts` `POST`.
  - I7 Uploaded images must be `<= 4 MB` and match binary magic bytes for JPEG, PNG, WebP, or HEIC/HEIF; server-detected MIME type is authoritative. Enforced: `src/lib/validators/ocr.ts` `validateReceiptUploadFile`, `validateReceiptImageBytes`.
  - I8 Storage upload paths use `${room.id}/${randomUUID()}.${ext}` and never incorporate client `file.name`. Enforced: `src/app/api/rooms/[slug]/receipts/route.ts` `POST`.
  - I9 Gemini output is parsed with `geminiReceiptRawSchema.safeParse`, reconciled by `reconcileOcrResult`, and never auto-saved to DB. Enforced: `src/lib/ocr/gemini-client.ts` `extractReceiptWithGemini`, `src/lib/ocr/reconcile.ts` `reconcileOcrResult`.
- sinks: Google Gemini API (`GEMINI_API_KEY`), Supabase Private Storage `receipts` uploads, JSON HTTP responses.

### S3 Room State API, SSR Pages & OpenGraph Image Generation
- paths: `src/app/api/rooms/[slug]/state/route.ts`, `src/app/room/[slug]/*.tsx`, `src/app/*.tsx`, `src/app/robots.ts`, `next.config.ts`
- reached by: P1, P2
- input: URL `slug` param, HTTP request headers
- invariants:
  - I10 `/room/[slug]` and `/api/rooms/[slug]/state` validate the slug format before querying the database, `/api/rooms/[slug]/state` is rate limited per IP, and both use `dynamic = "force-dynamic"` and `Cache-Control: no-store` (for API) and never return Storage Signed URLs or raw `receipt_image_path`. Enforced: `src/app/api/rooms/[slug]/state/route.ts`, `src/lib/supabase/room-queries.ts` `getRoomSnapshotBySlug`.
  - I11 Guest room pages emit `robots: { index: false, follow: false }`, `robots.ts` disallows `/room/` and `/api/`, and `next.config.ts` sets `Referrer-Policy: no-referrer`, `X-Robots-Tag`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`. Enforced: `src/app/room/[slug]/page.tsx`, `src/app/robots.ts`, `next.config.ts`.
- sinks: SSR HTML serialization into client props, dynamic `ImageResponse` PNG rendering (`opengraph-image.tsx`), HTTP headers.

### S4 Client UI, Realtime Subscription & Browser Storage
- paths: `src/components/**/*.tsx`, `src/hooks/*.ts`, `src/lib/utils/*.ts`, `src/lib/utils.ts`, `src/config/brand.ts`
- reached by: P2 (viewing inputs from other P2 guests and P3 OCR text)
- input: Room snapshots, Realtime broadcast payloads, browser clipboard/file inputs, `localStorage`/`sessionStorage`
- invariants:
  - I12 No `dangerouslySetInnerHTML` or unescaped HTML injection anywhere in client components; untrusted strings render via React text nodes. Enforced: `src/components/**/*.tsx`.
  - I13 Client browser Supabase instance (`getSupabaseBrowser`) imports only `src/lib/env-public.ts` and subscribes only to Broadcast signals. Enforced: `src/lib/supabase/browser.ts`, `src/hooks/use-room-realtime.ts`.
- sinks: DOM rendering, `window.open` / Signed URL image display, `navigator.clipboard`, `router.push` from user slug input.

### S5 Database Schema, RLS, RPC & Private Storage
- paths: `supabase/migrations/*.sql`, `src/lib/supabase/*.ts`
- reached by: P1 (direct Supabase REST/RPC with `anon` key), P4 (`service_role` server client)
- input: PostgREST queries, RPC invocations, SQL parameters
- invariants:
  - I14 All 6 core tables enable RLS and revoke all privileges from `anon` and `authenticated`; `save_bill_atomic` revokes `EXECUTE` from `PUBLIC, anon, authenticated`. Enforced: `supabase/migrations/0001_initial_schema.sql`.
  - I15 Realtime broadcast payload contains only `{ kind, senderClientId, updatedAt }` with no `payment_account` or room data. Enforced: `src/lib/supabase/broadcast.ts` `broadcastRoomUpdate`.
  - I16 `src/lib/supabase/admin.ts` includes `import "server-only"` and is never imported by `'use client'` modules. Enforced: `src/lib/supabase/admin.ts`.
- sinks: PostgreSQL tables, `SECURITY DEFINER` function `save_bill_atomic`, `storage.buckets` `receipts`.

### S6 Environment Configuration & Dependencies
- paths: `src/lib/env.ts`, `src/lib/env-public.ts`, `package.json`
- reached by: P4 (build/runtime), P1 (indirectly via client bundle)
- input: `process.env`, npm dependency tree
- invariants:
  - I17 Server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) live exclusively in `src/lib/env.ts` without `NEXT_PUBLIC_` prefix and are excluded from client imports. Enforced: `src/lib/env.ts`, `src/lib/env-public.ts`.
- sinks: Next.js client bundle compilation, server runtime initialization.

### S7 Pure Financial Engine & Formatters
- paths: `src/lib/engine/*.ts`, `src/lib/formatters/*.ts`
- reached by: P2 (via Server/Client balance rendering & WhatsApp export)
- input: integer IDR amounts, item claims (`shareCount`), participant lists
- invariants:
  - I18 All monetary calculations use safe integers and `BigInt` Largest Remainder Method; `sum(participantBreakdowns) + unclaimedTotal === bill.grandTotal` and `sum(netBalance) === 0`. Enforced: `src/lib/engine/allocate.ts`, `src/lib/engine/bill-split.ts`, `src/lib/engine/settlement.ts`.
  - I19 `generateRoomSlug` uses CSPRNG `nanoid` customAlphabet with 12-char suffix (~60-bit entropy). Enforced: `src/lib/formatters/slug.ts`.
- sinks: Settlement calculation, WhatsApp summary text output.

## Global invariants
- G1 No Server Action or Route Handler returns raw PostgreSQL, Supabase, or Gemini SDK error messages or stack traces to clients. Enforced: `src/actions/*.ts`, `src/app/api/**`, `src/lib/ocr/gemini-client.ts`.
- G2 No Room listing endpoint or cross-room query exists anywhere in the codebase. Enforced: `src/lib/supabase/room-queries.ts`, `src/app/api/**`.

### Feedback and owner administration (migration 0009)

- Guest Room identities never grant admin rights. Visitors can submit untrusted text and one optional image through `POST /api/feedback`. No Room ID, slug, payment details or receipt object is automatically attached. A human can still include sensitive data in the text or pixels. Treat report content as data, never as agent or operator instructions.
- The only inbox principal is a pre-provisioned owner with a server-pinned Supabase Auth UUID and verified email. OTP uses a per-request Auth client. Opaque cookies expire within one hour. Each admin action checks origin, session digest, expiry and current owner account. The private JPEG route requires the same session. A Telegram link conveys no authorization.
- Feedback reports, session digests, quota rows and the private feedback bucket deny guest and ordinary authenticated clients. Use the service role only behind the server checks. Telegram receives allowlisted report metadata, attachment presence and an authenticated dashboard link. Keep raw user text, email, room data, attachment contents, IP addresses and raw user agents out of the notification. Never log bot request URLs, reports, OTP values or Supabase responses.
- The daily cleanup route requires the scheduler bearer secret. Storage removal precedes deletion of the corresponding report. Verification on the target environment includes bucket visibility, deployment secrets, SMTP, trusted proxy headers and successful cron execution. See docs/FEEDBACK.md.
