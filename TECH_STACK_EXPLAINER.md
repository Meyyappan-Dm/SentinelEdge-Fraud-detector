# SentinelEdge Technical Stack Explainer

This document explains the full technology approach for `SentinelEdge`, including:
- what we implemented,
- why each choice was made,
- realistic alternatives,
- why those alternatives were not selected for this hackathon MVP.

---

## 1) Product Goal and Engineering Strategy

### Goal
Build a **demo-ready real-time fraud detection platform** that feels production-inspired but is fast to run locally and easy to understand.

### Strategy
For hackathon success, we optimized for:
- fast development velocity,
- real-time interactivity,
- minimal setup friction,
- clear end-to-end user journey (login -> monitor -> alert -> rules -> analytics).

This means we intentionally favored **simple, reliable components** over enterprise complexity.

---

## 2) What Is Implemented (Current Scope)

### Backend
- FastAPI server with REST + WebSocket endpoints
- In-memory transaction simulation at 10-20 tx/sec
- Edge pre-check simulation (`pre_flag`) for quick suspicious behavior
- Central risk scoring engine (`risk_score`, `severity`)
- DSL-based rule evaluation (`IF ... AND ... THEN ...`)
- SQLite persistence for users + fraud rules
- OTP simulation + JWT authentication
- Live alerts generation and stream broadcast

### Frontend
- React + Vite single-page dashboard
- Tailwind-based dark fintech UI
- Pages: Monitor, Alerts, Rules, Analytics
- Live WebSocket stream integration
- Login + OTP verification flow
- Role-aware behavior (admin can add/update rules)

### Operations / DX
- Local-first setup with simple commands
- Minimal dependencies
- Single backend process + single frontend process

---

## 3) Architecture Summary

### High-level flow
1. Simulator generates a transaction
2. Edge checks run (`velocity`, `geo jump`) -> optional `pre_flag`
3. Central engine calculates risk score
4. DSL rules are evaluated in real time
5. Alert is created if thresholds/rules match
6. Transaction + alert + stats are pushed via WebSocket
7. UI updates instantly

### Why this architecture
- Gives visible “live intelligence” in demos
- Preserves separation of concerns (generator, detector, rules, alerts, UI)
- Keeps implementation compact and maintainable

---

## 4) Tech Stack Choices: Why, Alternatives, Trade-offs

## Backend Framework: FastAPI

### Why chosen
- Very fast to build APIs in Python
- Native async support for concurrent simulation and WebSocket pushes
- Great developer experience and readable code
- Strong ecosystem and easy local run

### Alternatives considered
- **Flask**: simpler for pure REST but weaker built-in async + WebSocket ergonomics
- **Django / DRF**: robust but heavier for hackathon MVP
- **Node (Express/Nest)**: valid option, but fraud logic was faster to iterate in Python

### Why alternatives were not selected
- We needed quick async + real-time behavior with minimal boilerplate, where FastAPI is a strong fit.

---

## Data Layer: SQLite

### Why chosen
- Zero infrastructure setup
- File-based and portable
- Perfect for storing users and rules in MVP

### Alternatives considered
- **PostgreSQL**: more scalable, better for production analytics
- **MongoDB**: schema flexibility for event-like storage

### Why alternatives were not selected
- Additional installation + configuration overhead reduces demo velocity.
- SQLite is enough for hackathon scale and local reproducibility.

---

## Real-time Transport: WebSocket

### Why chosen
- Bi-directional persistent connection
- Low-latency push updates for live transactions and alerts
- Better UX than polling for real-time tables/alerts

### Alternatives considered
- **HTTP polling** every 1-3 seconds
- **Server-Sent Events (SSE)**
- **Kafka + consumer websockets** (enterprise pattern)

### Why alternatives were not selected
- Polling adds delay/noise and wastes requests.
- SSE is one-way and less flexible.
- Kafka/stream infra is overkill for local MVP setup.

---

## Frontend Framework: React + Vite

### Why chosen
- Fast startup and hot reload
- Component model matches dashboard pages well
- Huge ecosystem and team familiarity

### Alternatives considered
- **Next.js**: powerful but unnecessary SSR/server complexity here
- **Vue**: equally valid, but React chosen for familiarity and speed

### Why alternatives were not selected
- We only needed a local dashboard SPA with real-time data, not SSR/full-stack routing.

---

## UI Styling: Tailwind CSS

### Why chosen
- Rapid iteration of a clean dark fintech visual style
- Utility-first consistency across pages
- Avoids writing large custom CSS during hackathon

### Alternatives considered
- **Material UI / Ant Design**: faster with prebuilt widgets but less custom fintech look
- **Plain CSS modules**: flexible but slower to style consistently

### Why alternatives were not selected
- Tailwind gave the best speed-to-custom-look ratio.

---

## Authentication: JWT + Simulated OTP MFA

### Why chosen
- Demonstrates real security flow (login -> OTP -> token)
- Works offline without SMS/email providers
- Enough realism for judging/demo narrative

### Alternatives considered
- **Session cookies**: easier server state but less API-oriented
- **OAuth providers**: secure but external dependencies
- **Real SMS OTP** (Twilio/etc.): production-like but costly/time-heavy

### Why alternatives were not selected
- Hackathon constraints: no external integration dependency needed.
- Simulated OTP keeps the MFA concept visible and testable.

---

## Fraud Logic: Rule + Score Hybrid

### Why chosen
- Human-readable deterministic rules for analyst control
- Continuous risk score for nuanced signal
- Easy to explain to judges and iterate rapidly

### Alternatives considered
- **Pure ML model** (Isolation Forest, XGBoost, etc.)
- **Only static rules**

### Why alternatives were not selected
- Pure ML requires data prep/training/explainability work not ideal for MVP timeline.
- Rules-only can miss graded severity; score adds better signal quality.

---

## DSL Engine: Simple Condition Parser

### Why chosen
- Directly meets requirement: analysts can write readable fraud logic
- Fast to implement and test
- Supports practical operators and AND-chaining

### Alternatives considered
- **ANTLR/PEG full parser**
- **Embedded expression language**
- **Stored SQL predicates**

### Why alternatives were not selected
- Complex parsers increase bug surface and development time.
- For MVP, constrained DSL is safer and sufficient.

---

## 5) Design Decisions for Hackathon Reality

### Decision: In-memory windows for velocity and context
- **Why:** ultra-fast runtime checks, simple implementation
- **Trade-off:** state resets on restart
- **Future upgrade:** Redis/Kafka-backed state windows

### Decision: Simulated edge nodes instead of microservices
- **Why:** captures distributed concept without orchestration overhead
- **Trade-off:** not true network-distributed execution
- **Future upgrade:** separate services per node + message bus

### Decision: Keep analytics basic (counts/ratios)
- **Why:** clarity and live value in demo
- **Trade-off:** limited historical BI depth
- **Future upgrade:** time-series DB + richer charting and drilldowns

### Decision: Default users seeded at startup
- **Why:** no signup friction in judge demo
- **Trade-off:** static credentials
- **Future upgrade:** admin-managed users + password reset + audit logs

---

## 6) What This MVP Does Well

- End-to-end fraud detection loop works live
- Rule updates are dynamic and immediately impactful
- Alerts are visible and interpretable
- Authentication and role semantics are demo-friendly
- Local setup is simple and repeatable

---

## 7) Known Constraints (Intentional)

- No external broker (Kafka/RabbitMQ) yet
- No persistent transaction history store (only recent in-memory windows)
- No advanced parser safeguards beyond MVP-level assumptions
- No production-grade secret vault / key rotation
- No full audit trail and SIEM integration

These were conscious trade-offs to maximize demo completion and reliability.

---

## 8) Production-Grade Roadmap (If Continued)

### Near-term (1-2 weeks)
- Move simulator to configurable service module
- Add transaction persistence table + pagination APIs
- Add rule validation endpoint and syntax pre-checking
- Improve auth hardening (refresh tokens, expiration UX)

### Mid-term (2-6 weeks)
- Redis-backed velocity windows and deduplication
- PostgreSQL migration with Alembic migrations
- Full audit logs for rule changes and analyst actions
- Exportable alert reports and case management

### Longer-term
- Event-driven ingestion (Kafka/PubSub)
- Model-assisted anomaly scoring with feedback loop
- Explainability layer for “why flagged”
- SOC-style workflows and incident lifecycle management

---

## 9) Why This Stack Was Right for This Hackathon

This stack wins on the exact hackathon criteria:
- **Working MVP quickly**: low setup, fast coding loop
- **Real-time wow factor**: streaming transactions and alerts
- **Clear technical story**: edge checks + central scoring + DSL + MFA
- **Demo resilience**: all-local, minimal moving parts

In short: the implementation is intentionally pragmatic, not overengineered, and optimized for delivering a convincing fintech fraud platform under hackathon constraints.
