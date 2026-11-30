# AgriConnect AI — API & Socket.IO Reference

## Authentication
- `POST /api/auth/request-otp` — Sends 6-digit OTP (logged to server console & returned as `demo_otp` in demo mode).
- `POST /api/auth/verify-otp` — Verifies OTP and issues a signed JWT Bearer token.
- `POST /api/auth/register-farmer` — Free farmer registration with language selection; awards `+150` points.
- `POST /api/auth/register-buyer` — Buyer registration with business name & ₹1,00,000 sandbox wallet.
- `POST /api/auth/demo-login` — 1-click login for seeded demo accounts.

## Marketplace & Live Bidding
- `GET /api/listings?crop=&location=&quality=&min_qty=&status=` — Search & filter crop lots.
- `GET /api/listings/:id` — Get listing details and ordered bid history.
- `POST /api/listings` — Farmer creates crop listing (`+75` reward points).
- `POST /api/listings/:id/bids` — Buyer places bid (`amount_per_quintal > min_price` and `> current_highest_bid`, wallet verified); broadcasts `bid:new` via Socket.IO room `listing:<id>`.
- `POST /api/listings/:id/accept-bid` — Atomic settlement: closes listing, debits buyer wallet, credits farmer, creates receipt (`AGRI-RCPT-xxxx`), adds `+120` reward points, emits `bid:accepted`.
- `POST /api/listings/:id/reject-bid` — Farmer declines active bid and updates orderbook.

## Wallets, Rewards, Markets & AI
- `GET /api/buyer/dashboard` — Prepaid wallet, low-balance alert flag, ledger, bids, and won deals.
- `POST /api/wallet/add-funds` — Simulated sandbox wallet top-up.
- `GET /api/rewards/products`, `GET /api/rewards/summary`, `POST /api/rewards/redeem` — Equipment & partner offer redemption.
- `GET /api/markets/analysis?crop=Tomato` — Cross-mandi price comparison + 7-day ML trend forecast.
- `POST /api/ai/chat` — Gemini 4 Hydrogen advisor with function tools (`get_prices`, `recommend_market`, `best_bid`, `explain_points`).
- `POST /api/ai/translate` — Dynamic UI dictionary translation for all 22 Scheduled Indian Languages.
- `GET /api/admin/overview` — Admin table views for users, listings, bids, and transactions.

## Socket.IO Events
- Client emits: `join_listing(listing_id)`, `leave_listing(listing_id)`, `join_user(user_id)`
- Server emits: `bid:new`, `bid:accepted`, `bid:rejected`, `listing:created`, `listing:updated`, `notification:new`
