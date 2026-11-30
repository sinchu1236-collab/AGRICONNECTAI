# AgriConnect AI

**AgriConnect AI** is a direct farmer-to-buyer agricultural commodity marketplace featuring live stock-market-style bidding rooms, prepaid buyer wallets, ML-driven mandi price forecasting, reward points with an agri-equipment marketplace, and a multilingual voice + text Gemini AI advisor supporting all 22 Scheduled Indian Languages.

---

## Architecture Diagram

```
+-------------------------------------------------------------------+
|                   React + Vite Frontend (Tailwind)                |
|  - Marketplace & Filters        - Live Socket.IO Bidding Room     |
|  - Chart.js Price & Bid Charts  - Web Speech API (STT + TTS)      |
|  - 22-Language Switcher         - Farmer / Buyer / Admin Views    |
+---------------------------------+---------------------------------+
                                  | HTTP REST + WebSockets (Socket.IO)
                                  v
+-------------------------------------------------------------------+
|             Backend API & Realtime Server (FastAPI / Express)     |
|  - JWT + Mock OTP Auth          - Atomic Bid Acceptance & Wallet  |
|  - Socket.IO Room Per Listing   - Gemini Tool-Calling AI Agent    |
+---------------+---------------------------------+-----------------+
                |                                 |
                v                                 v
+-------------------------------+   +-------------------------------+
|   SQLite Database (12 Tables) |   |   ML Trend Predictor (/ml)    |
|   users, farmers, buyers,     |   |   scikit-learn Ridge pipeline |
|   listings, bids, wallets,    |   |   trained on Agmarknet CSV    |
|   transactions, rewards, etc. |   +-------------------------------+
+-------------------------------+
```

---

## Project Structure

- `/frontend` — Standalone React + Vite + Tailwind + Chart.js + Socket.IO client configured for VS Code Terminal 2 (proxies `/api` and `/socket.io` to FastAPI `:8000`).
- `/backend` — Python FastAPI + `python-socketio` + SQLAlchemy (SQLite) + JWT + Gemini AI (`main.py`, `models.py`, `seed.py`, `auth.py`, `ai_agent.py`).
- `/ml` — Agmarknet-style sample dataset (`sample_agmarknet.csv`) and `scikit-learn` training script (`train_model.py`).
- `/docs` — API & Socket.IO specification (`api.md`).
- `/src` & `/server.ts` — Integrated full-stack Node/Express + Socket.IO + Vite runtime on port `3000` for instant single-port preview.

---

## Setup Steps (VS Code — Two Terminals)

### 1. Environment Variables
Copy `.env.example` to `.env` and add your Gemini API key:
```bash
cp .env.example .env
```

### 2. Terminal 1 — Python Backend (Port 8000)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python seed.py
uvicorn main:socket_app --reload --port 8000
```

### 3. Terminal 2 — React Frontend (Port 5173)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### Optional: Train the ML Price Model
```bash
cd ml
pip install -r requirements.txt
python train_model.py
```

### Quick Single-Command Preview (Root)
```bash
npm install
npm run dev
```

---

## Demo Flow & Seeded Accounts

1. **Farmer (`9876543210` — Ramesh Gowda)** or register a new farmer free with language selection (`kn`, `hi`, `en`, or any of 22 scheduled languages).
2. **Farmer creates a crop listing** (e.g., 30 Qtl Tomato @ ₹2,200/qtl reserve) -> earns `+75` reward points.
3. **2+ Buyers bid live** (`9111111111` FreshMart, `9222222222` Deccan Agro, `9333333333` Metro Mandi Exports — seeded with low-balance alert demo). Watch bids stream live across browser tabs via Socket.IO!
4. **Farmer accepts highest bid** -> listing closes atomically, buyer wallet is debited, receipt `AGRI-RCPT-xxxx` is recorded, farmer earns `+120` points, and both receive real-time notifications.
5. **Admin (`9000000000` — Kavita Rao)** inspects all users, listings, bids, and settled GMV.

---

## Dataset Attribution

Mandi commodity price series in `/ml/sample_agmarknet.csv` and the `price_history` seed table are modeled after public agricultural market arrival and modal price records from **Agmarknet** (Directorate of Marketing & Inspection, Ministry of Agriculture & Farmers Welfare, Government of India) via **data.gov.in**.

---

## Screenshot Placeholders

- `[Screenshot 1: Live Marketplace & Crop Auction Orderbook]`
- `[Screenshot 2: Real-Time Socket.IO Bidding Room & Bid Progression Chart]`
- `[Screenshot 3: Agmarknet Mandi Comparison & 7-Day ML Price Forecast]`
- `[Screenshot 4: Multilingual Gemini AI Voice & Text Advisor (Kannada / Hindi / English)]`
- `[Screenshot 5: Farmer Rewards Store & Buyer Prepaid Wallet Ledger]`
