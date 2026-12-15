# HLBR Store Del

Rider-facing delivery panel for HLBR Store. Deploys separately from the storefront (`HLBRStore`) and the coordinator panel (`HLBRStoreCoord`), intended for `del.hlbrstore.com`.

## What this is

A deliberately tiny Next.js app. Riders see their **running orders** (out for delivery, status `dispatched`, plus ones assigned to them that aren't dispatched yet) and can mark a dispatched one **delivered** only by entering the passcode the customer gives them at the door. It also has a read-only "Delivered today" tab, and earlier deliveries are on **Previous deliveries** (`/previous`), chosen by date, up to 31 days at a time. No screen reads the store's whole order history: the working lists look back 14 days (`src/lib/orderDays.ts`), so an order left unfinished longer than that drops off them. It never touches products or the customer `hlbr_store_users` table, and it can't set any status other than `delivered`.

Setup, stack, and Amplify steps follow `../NEW-SATELLITE-APP-PLAYBOOK.md`; this app is the same shape as `HLBRStoreCoord`.

## Stores

Each rider belongs to exactly one store (`storeId` on their `hlbr_store_del_executives` item, e.g. `UPLKO0001`). Orders are listed by querying the `storeId-createdAt-index` GSI on `hlbr_store_orders` for that store, so a rider never sees another store's orders, and `POST /api/orders/[id]/deliver` returns 404 for them before spending a passcode attempt. Every card shows the order's human-readable `orderNumber`.

## Who sees which order

A coordinator picks the delivery executive when dispatching an order (in `HLBRStoreCoord`), which sets `assignedTo` on the order. Each executive then sees only their own work (`src/lib/visibility.ts`):

- **Running orders:** dispatched orders assigned to them (red **Running**), then orders assigned to them that are still Packing or Packed (blue **Assigned**: no call, payment or passcode until dispatched).
- **Delivered:** orders they delivered.
- `POST /api/orders/[id]/deliver` rejects anyone else with a 403 **before** spending a passcode attempt, so nobody can guess (or lock) another executive's order. This is enforced on the server, not just hidden in the UI.
- Orders dispatched **before** assignment existed have no `assignedTo`. They stay visible to every executive, marked "Not assigned to anyone yet", so they can still be delivered. Once the backlog clears this is a no-op.
- To pass a dispatched order to someone else (e.g. relaying to high floors), the coordinator dispatches it again with a different executive. The delivery time (`dispatchedAt`) is kept and the handover is recorded in `passes`.

## Arrived photo, delivery time and incentives

- **Pass order** (running orders, before the photo): the holder asks another executive, who must accept; the pass is recorded and timed at acceptance. 
- **Floor photo at a handover:** the giver may photograph the floor number when they get there. That time becomes the pass time, so a late acceptance counts against the taker (who can then no longer decline). Without a photo, the pass is timed at acceptance. Photos go beside the arrival photos.
- **Order cards:** the Order ID leads each card in large bold type; neighbouring cards alternate blue and amber, with a dashed divider between them. The status badge keeps its own colour.
- **Time breakdown:** a passed order's card shows everyone who carried it (to each of them): how long each had it, when each handover was accepted (and how long after the floor photo), and the total from dispatch to arrival. These are this order's own stretches; Earnings times a later order carried at the same moment from when the earlier one finished, so its figures can be shorter.
- **Lunch:** the store manager sets today's time in HLBRStoreCoord. Only inside it can the executive tap Start lunch (not while holding or being passed an order); End lunch early closes that time. No new orders come during the whole time, started or not. Stored on the executive's own row; needs `dynamodb:UpdateItem` on the executives table limited to the lunch fields (HLBRStoreCoord's README). Set it before deploying.
- **Arrived: take photo** (running orders): a photo showing part of the delivery address, saved to `Orders/Deliveries/Arrivals/images/` in the private documents bucket. It stops the delivery time (`dispatchedAt` to `arrivedAt`, stored as `deliverySeconds`); then the rider calls the customer, collects payment and enters the passcode. With `S3_DOCUMENTS_BUCKET` empty or `off` there is no photo step; with it, an order can't be marked delivered without the photo.
- **Your floors today** shows the floors the store manager allotted in the Coord panel.
- **Today's incentive** (a progress bar on the orders and Earnings screens): the day's incentive starts after `INCENTIVE_AFTER_DELIVERIES` deliveries (default 5, so from the 6th; from 4 December 2026, earlier days needed 20); every delivery, the first ones included, counts in the average. A Delivery Substitute has no minimum: theirs starts from the first delivery. Worked out live from the delivered orders (`Query` on the orders store index).
- **Incentive chart** (on Earnings): each average-time band and what it pays, with today's average marked. The rules are in `src/lib/incentive-rules/`, an exact copy of HLBRStoreAdmin's `lambda/rider-incentives/compute.mjs`, which works out what is actually paid: change them together, and keep `INCENTIVE_AFTER_DELIVERIES` the same here and on that function.
- **Earnings** (`/earnings`): every day of a month with deliveries, average and amount, the month total for salary, and any photo complaints. The figures come from the `sperdy_del_executives_incentives` table, written by HLBRStoreAdmin's `lambda/rider-incentives` (rules and AWS setup there).

## Live delivery alerts

When a coordinator dispatches an order to an executive, their open page sounds an alert, shows "1 new delivery" and
re-reads the list. It uses the Coord app's live-updates WebSocket and Lambdas (`HLBRStoreCoord/realtime`); this app only
signs a short-lived token (`/api/realtime/token`). Set `REALTIME_WS_URL` and `REALTIME_SECRET` to the same values as the
Coord app of that environment; without them the app works as before. A phone suspends the page when it is locked or the
browser is in the background, so nothing sounds then; the list catches up when the page is opened again.

## Cashfree setup (UPI QR)

Uses the Cashfree **Payment Gateway** API. Set `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` (`sandbox` | `production`) and optionally `APP_BASE_URL` (see `.env.local.example`). The Cashfree order id is this order's `orderId`. Routes: `POST /api/orders/[id]/payment/qr` (payment session for the QR), `GET .../payment` (polled while it shows), `POST .../payment` (cash, or UPI by hand), `POST /api/payments/webhook` (signed by Cashfree). The QR is Cashfree's `upiQr` web component (`src/components/CashfreeUpiQr.tsx`), drawn on the rider's screen from a payment session: asking Cashfree's server for the QR image instead needs seamless (S2S) approval, which the live account doesn't have. The app's domain must be whitelisted in Cashfree (Developers > Whitelisting). Sandbox QRs are paid with Cashfree's UPI simulator app for Android, not a real UPI app. In `DEV_MODE` the QR is a placeholder with a "DEV: mark paid" button.

## Calling the customer (Plivo)

**Call customer** rings the rider's phone first and, when answered, the customer, through one virtual number; the customer's number is then not sent to the rider's browser. Needs `PLIVO_AUTH_ID`, `PLIVO_AUTH_TOKEN`, `PLIVO_FROM_NUMBER`, `APP_BASE_URL`, and `mobileNumber` on the rider's row in the executives table. Only the assigned rider, only while dispatched, at most 10 calls per order and 30 s apart (`riderCallCount`, `riderCalledAt`), 5 minutes per call. Without those variables the number is shown as a normal phone link.

## Delivery passcode flow

1. The customer sees a passcode for their order on hlbrstore.com.
2. The rider arrives. For an unpaid order they tap **Collect Payment** and choose **UPI** (a QR for this order, marked paid when Cashfree confirms it) or **Cash** (the rider confirms receiving it). If the QR can't be made, they can record UPI paid to the store's own QR. Only a paid order shows the passcode box, and the server refuses a passcode for an unpaid one. A payment taken by hand carries `paymentRecordedBy` (the rider); one confirmed by Cashfree does not. The invoice is generated as soon as the order is paid.
3. The rider types it into the card and taps **Confirm Delivery** → `POST /api/orders/[id]/deliver`.
4. The server compares it (constant-time) with `deliveryPasscode` on the order. On a match the order becomes `delivered` and `deliveredAt` / `deliveredBy` are recorded.

Security properties:
- The passcode **never leaves the server**: it's stripped from every order sent to the browser (`toRiderOrder` in `src/lib/db/orders.ts`).
- A short numeric code is trivially brute-forceable, so every submission (right or wrong) spends one of `MAX_PASSCODE_ATTEMPTS` (5) tracked in `passcodeAttempts` on the order, using an atomic conditional `ADD`. After that the API returns 429 and the order can't be delivered from this app.
- Delivery is a conditional update (`status = dispatched`), so double submits and races can't deliver twice.

### Storefront side (in `HLBRStore`)
`placeOrder` in `HLBRStore/src/lib/db/orders.ts` generates `deliveryPasscode` (`PASSCODE_LENGTH` digits, `crypto.randomInt`, see `src/lib/passcode.ts`) and saves it on the order. The customer sees it on their order detail page (`/orders/[orderId]`) while the order is active; it's never shown to anyone else. Keep `DELIVERY_PASSCODE_LENGTH` (storefront) and `PASSCODE_LENGTH` (this app) equal.

Orders placed before that change have no passcode; riders see "This order has no delivery passcode. Contact the coordinator." for those.

### Unlocking a locked order
There's no UI for this yet. To reset an order stuck at 5 attempts, set `passcodeAttempts` back to `0` (or remove it) in the DynamoDB console. Coordinators can also mark it delivered from `HLBRStoreCoord`.

## Auth

Riders log in with **Employee ID + password** (e.g. `HLBR-STORE-DEL-1`), same model as the coordinator app. 12-hour JWT in the `hlbr_del_session` cookie. No self-signup; accounts are provisioned by hand.

Every page and API route calls `getCurrentRider()` (`src/lib/auth/rider.ts`), which verifies the JWT **and** that the rider still exists in the table — `src/proxy.ts` alone only checks that a cookie is present and is not a security boundary.

## Local setup

1. `npm install`
2. `.env.local` (gitignored) is set up with `DEV_MODE=true`: the app runs fully in-memory, seeded with
   - Executive `HLBR-STORE-DEL-1` and `HLBR-STORE-DEL-2` (a second one, to test assignment), both with password `pass@1234`
   - Dispatched orders: `4821` (assigned to DEL-1), `1357` (assigned to DEL-2), `7777` (unassigned, like an order from before assignment existed); two delivered orders; a packed order assigned to DEV-1 (shows as Assigned), an unassigned packed order (which must not appear); and a dispatched order from another store, `UPLKO0002` (which must not appear)
3. `npm run dev` → http://localhost:3000 (redirects to `/login`)

## Provisioning a real rider

1. Hash locally: `node -e "console.log(require('bcryptjs').hashSync('their-password', 10))"`
2. Add an item to `hlbr_store_del_executives` in the DynamoDB console:
   ```json
   {
     "employeeId": "HLBR-STORE-DEL-1",
     "passwordHash": "<hash from step 1>",
     "name": "Rider's name",
     "storeId": "UPLKO0001",
     "createdAt": "2026-09-25T00:00:00.000Z"
   }
   ```

## Data model

- `hlbr_store_orders` — shared with the storefront, PK `orderId`. This app reads (paginated `Query` on the `storeId-createdAt-index` GSI, filtered by status) and writes only `status` (dispatched → delivered), `deliveredAt`, `deliveredBy`, `passcodeAttempts` and `payments`. It reads `assignedTo`, which `HLBRStoreCoord` writes.
- `hlbr_store_del_executives` — PK `employeeId`, owned by this app. Create it manually (on-demand capacity, deletion protection on).

## Deploying to AWS Amplify

Follow the playbook. App-specific bits:
- Env vars: `SESSION_SECRET` (**freshly generated**, not shared with the other apps), `DYNAMODB_ORDERS_TABLE`, `DYNAMODB_DEL_EXECUTIVES_TABLE`, `DEV_MODE=false`, `NEXT_PUBLIC_DEV_MODE=false`, and for live alerts `REALTIME_WS_URL`, `REALTIME_SECRET`. Never `AWS_REGION`.
- Its own **SSR compute role** (e.g. `HlbrDelSSRComputeRole`), least privilege:
  - `hlbr_store_orders`: `dynamodb:GetItem`, `dynamodb:UpdateItem`
  - `hlbr_store_orders/index/storeId-createdAt-index`: `dynamodb:Query`
  - `hlbr_store_del_executives`: `dynamodb:GetItem`
- Custom domain `del.hlbrstore.com` only after verifying on the default `amplifyapp.com` URL.

## Walk-in online payments (from SperdyWalkin): new order fields and statuses
SperdyWalkin now takes payment through Cashfree before an order becomes `placed`. It writes the same `hlbr_store_orders` table, so this app sees the following.

**Optional `payments` object on `Order`** (`{ paymentStatus, paymentType, paymentMethod, paymentChannel, paidAt, paymentRecordedBy }`; see the storefront README for the values; it replaces the old flat fields of the same names) (written by SperdyWalkin and HLBRStoreCoord; absent on delivery orders, older orders and DEV_MODE orders):
- `payments.paymentStatus`: `'pending' | 'paid'` (`'failed'` exists in the type but is no longer used). New walk-in orders start `'pending'`.
- `payments.paymentMethod`: `'counter'` (customer chose to pay at the counter, still unpaid) | `'online'` (online payment started, not settled) | once paid: `'cash'`, `'online_upi'`, `'online_card'`, `'online_netbanking'`, `'online_wallet'`, `'online_paylater'`.
- `payments.paidAt`: ISO timestamp, set when paid.
- `payments.paymentRecordedBy`: employeeId of the coordinator who recorded a counter payment as paid.

**`OrderStatus` values `payment_pending` and `payment_failed`** are kept in the shared list but are **no longer created by anything**. Payment is now tracked only by the fields above and never changes `status`.

**Walk-in flow:** the kiosk places the order as `placed` (`paymentStatus: pending`) -> a coordinator confirms it (`order_confirmed`) -> the customer chooses **Pay here** (Cashfree; webhook / status check sets `paymentStatus: paid` and the real `paymentMethod`) or **Pay at the counter** (`paymentMethod: counter`; the coordinator then records how it was paid and marks it paid in HLBRStoreCoord). Payment is only possible once the order is confirmed, and is marked paid once (conditional update). A missing `paymentStatus` does NOT mean unpaid: it just means the order never had payment tracking.

**What HLBRStoreDel does (implemented):**
- **Functionally nothing:** this app only lists `dispatched` and `delivered` orders (a status-filtered Query), so unpaid orders never appear.
- For type safety, add the two statuses to `OrderStatus` in `src/types/index.ts` and to `ORDER_STATUS_LABELS` / `ORDER_STATUS_TONE` / `ORDER_STATUS_VALUES` in `src/lib/orderStatus.ts` ("Awaiting Payment", "Payment Failed"), and optionally `paymentStatus?` / `paidAt?` on `Order`. Keep the guard that only `dispatched` -> `delivered` is allowed; do not widen it.

## New status `preparing_order`

`OrderStatus` also has `preparing_order` ("Preparing Order"), between `order_confirmed` and `packed`. Behaviour here is unchanged: only `dispatched` -> `delivered` is allowed.

## A problem at the door

With `ORDER_ISSUES=on` (the same as the storefront), an arrived, unpaid order has "Customer Has Issues in Accepting". It lets the customer report from their phone and withholds payment and passcode; "No issue: continue delivery" undoes it until they have reported. A paid customer reports without it. While a report is open the card says what to bring back, and no payment or passcode is taken.

**Return to store and replacement.** A report from the door opens `parcelReturn` (the whole parcel, or just the reported items). It shows at the top of the holder's list and goes down the executives who brought it up: the holder takes a floor photo on the meeting floor (the highest floor of the one taking over), who accepts; anyone at lunch is skipped; the last one takes it to the store, where the manager marks it received. The replacement comes back as an ordinary dispatch marked "Replacement delivery"; entering the passcode completes the report.

**Incentive.** The first visit counts as the delivery, with its own time; replacement trips and returns are not counted. `lib/incentive-rules/compute.mjs` must stay identical to HLBRStoreAdmin's Lambda.
