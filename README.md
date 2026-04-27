# SentinelEdge - Fraud Detection System

Hackathon-grade, real-time fintech fraud detection MVP with:
- FastAPI backend + SQLite
- React + Vite + Tailwind frontend
- Live transaction stream and alerts over WebSocket
- Rule-based DSL fraud triggers
- JWT auth with simulated OTP MFA

## Project Structure

- `backend/` - FastAPI, fraud logic, simulator, rule engine
- `frontend/` - React dashboard (`Monitor`, `Alerts`, `Rules`, `Analytics`)

## Local Setup

### 1) Backend

```bash
cd backend
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

### 2) Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on Vite default (`http://127.0.0.1:5173`) and calls backend at `http://127.0.0.1:8001`.

## Demo Credentials

- Admin: `admin` / `admin123`
- Analyst: `analyst` / `analyst123`

On login, OTP is shown in UI (simulated).

## Implemented APIs

- `POST /login` - username/password -> OTP
- `POST /verify-otp` - OTP verification -> JWT
- `GET /transactions` - latest enriched transactions
- `GET /alerts` - latest fraud alerts
- `GET /rules` - list rules
- `POST /rules` - add rule (admin only)
- `PUT /rules/{id}` - update rule (admin only)
- `GET /analytics` - aggregated counts
- `GET /health` - service health
- `WS /ws/live` - pushes transactions, alerts, stats

## DSL Rule Format

Supported style:

```text
IF amount > 50000 AND location != last_location THEN HIGH
IF transactions_last_60s > 5 THEN HIGH
```

Fields supported in conditions:
- `amount`
- `location`
- `last_location`
- `transactions_last_60s`
- `hour`
- `pre_flag`

Operators supported:
- `>`
- `<`
- `>=`
- `<=`
- `=`
- `!=`

## Demo Flow (Judge-Friendly)

1. Start backend and frontend.
2. Login as `admin`.
3. Monitor page: show 10-20 tx/sec stream from ATM/Mobile/Web.
4. Alerts page: show high/critical alerts auto-generated from risky patterns.
5. Rules page: add a rule, for example:
   - `IF amount > 80000 AND pre_flag = 1 THEN CRITICAL`
6. Return to Alerts page and watch new alerts matching your custom rule.
7. Analytics page: show transaction count and fraud count increasing live.

## Notes

- Transaction simulator injects normal + fraud-like patterns (velocity spikes, high amount, location jumps).
- Uses in-memory recent windows for fast scoring and real-time behavior.
