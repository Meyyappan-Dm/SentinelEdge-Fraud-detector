import asyncio
import hashlib
import json
import random
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import jwt
from pydantic import BaseModel
from sqlalchemy import Column, DateTime, Integer, String, Text, create_engine, desc
from sqlalchemy.orm import Session, declarative_base, sessionmaker

SECRET_KEY = "sentineledge-secret"
ALGORITHM = "HS256"
ACCESS_EXPIRE_MINUTES = 60

DATABASE_URL = "sqlite:///./sentineledge.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

bearer_scheme = HTTPBearer()

EDGE_NODES = ["ATM", "Mobile", "Web"]
LOCATIONS = ["Delhi", "Mumbai", "Bengaluru", "Chennai", "Kolkata", "Pune"]
DEVICES = ["iOS", "Android", "Chrome", "Firefox", "ATM-Terminal"]

recent_by_card: dict[str, deque[dict[str, Any]]] = defaultdict(lambda: deque(maxlen=200))
known_location_by_card: dict[str, str] = {}
recent_transactions: deque[dict[str, Any]] = deque(maxlen=500)
recent_alerts: deque[dict[str, Any]] = deque(maxlen=200)
live_stats = {"total_transactions": 0, "fraud_count": 0}
SIMULATOR_MODES = {"normal", "burst_fraud", "geo_attack"}
simulator_mode = "normal"


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def verify_password(password: str, hashed: str) -> bool:
    return hash_password(password) == hashed


class RuleModel(Base):
    __tablename__ = "rules"
    id = Column(Integer, primary_key=True, index=True)
    expression = Column(Text, nullable=False)
    severity = Column(String, default="MEDIUM")
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class UserModel(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(String, default="analyst")


class LoginRequest(BaseModel):
    username: str
    password: str


class OtpVerifyRequest(BaseModel):
    username: str
    otp: str


class RuleCreateRequest(BaseModel):
    expression: str
    severity: str = "MEDIUM"


class RuleUpdateRequest(BaseModel):
    expression: str
    severity: str = "MEDIUM"


class ScenarioModeRequest(BaseModel):
    mode: str


class ConnectionManager:
    def __init__(self) -> None:
        self.connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.connections.discard(websocket)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        to_remove: list[WebSocket] = []
        for connection in self.connections:
            try:
                await connection.send_text(json.dumps(payload, default=str))
            except Exception:
                to_remove.append(connection)
        for ws in to_remove:
            self.disconnect(ws)


manager = ConnectionManager()
pending_otps: dict[str, str] = {}

app = FastAPI(title="SentinelEdge API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid token") from exc

    username = payload.get("sub")
    if not username:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = db.query(UserModel).filter(UserModel.username == username).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def rule_to_dict(rule: RuleModel) -> dict[str, Any]:
    return {
        "id": rule.id,
        "expression": rule.expression,
        "severity": rule.severity.upper(),
        "created_at": rule.created_at.isoformat(),
    }


def parse_rule_expression(expression: str) -> list[tuple[str, str, str]]:
    normalized = expression.strip()
    if normalized.upper().startswith("IF "):
        normalized = normalized[3:].strip()
    if " THEN " in normalized.upper():
        idx = normalized.upper().index(" THEN ")
        normalized = normalized[:idx].strip()

    clauses = [part.strip() for part in normalized.split("AND")]
    parsed: list[tuple[str, str, str]] = []
    for clause in clauses:
        if "!=" in clause:
            left, right = clause.split("!=", 1)
            parsed.append((left.strip(), "!=", right.strip()))
        elif ">=" in clause:
            left, right = clause.split(">=", 1)
            parsed.append((left.strip(), ">=", right.strip()))
        elif "<=" in clause:
            left, right = clause.split("<=", 1)
            parsed.append((left.strip(), "<=", right.strip()))
        elif ">" in clause:
            left, right = clause.split(">", 1)
            parsed.append((left.strip(), ">", right.strip()))
        elif "<" in clause:
            left, right = clause.split("<", 1)
            parsed.append((left.strip(), "<", right.strip()))
        elif "=" in clause:
            left, right = clause.split("=", 1)
            parsed.append((left.strip(), "=", right.strip()))
    return parsed


def resolve_value(token: str, tx: dict[str, Any], context: dict[str, Any]):
    key = token.lower()
    mapping = {
        "amount": tx["amount"],
        "location": tx["location"],
        "last_location": context.get("last_location"),
        "transactions_last_60s": context.get("transactions_last_60s", 0),
        "hour": datetime.fromisoformat(tx["timestamp"]).hour,
        "pre_flag": 1 if tx.get("pre_flag") else 0,
    }
    if key in mapping:
        return mapping[key]
    raw = token.strip().strip("'").strip('"')
    if raw.replace(".", "", 1).isdigit():
        return float(raw)
    return raw


def evaluate_clause(left, op, right, tx, context) -> bool:
    l_val = resolve_value(left, tx, context)
    r_val = resolve_value(right, tx, context)
    try:
        if op == ">":
            return float(l_val) > float(r_val)
        if op == "<":
            return float(l_val) < float(r_val)
        if op == ">=":
            return float(l_val) >= float(r_val)
        if op == "<=":
            return float(l_val) <= float(r_val)
    except (TypeError, ValueError):
        return False
    if op == "=":
        return str(l_val) == str(r_val)
    if op == "!=":
        return str(l_val) != str(r_val)
    return False


def evaluate_rule(expression: str, tx: dict[str, Any], context: dict[str, Any]) -> bool:
    clauses = parse_rule_expression(expression)
    if not clauses:
        return False
    return all(evaluate_clause(l, op, r, tx, context) for l, op, r in clauses)


def edge_precheck(tx: dict[str, Any], recent: deque[dict[str, Any]]) -> bool:
    now = datetime.fromisoformat(tx["timestamp"])
    last_30s = [t for t in recent if now - datetime.fromisoformat(t["timestamp"]) <= timedelta(seconds=30)]
    high_velocity = len(last_30s) >= 4
    geo_jump = bool(recent and recent[-1]["location"] != tx["location"])
    return high_velocity or geo_jump


def compute_risk(tx: dict[str, Any], recent: deque[dict[str, Any]], context: dict[str, Any]) -> float:
    amount_risk = min(tx["amount"] / 100000, 1.0)
    velocity_risk = min(context.get("transactions_last_60s", 0) / 8, 1.0)
    location_risk = 1.0 if context.get("last_location") and context["last_location"] != tx["location"] else 0.0
    pre_flag_bonus = 0.25 if tx.get("pre_flag") else 0
    score = 0.45 * amount_risk + 0.30 * velocity_risk + 0.20 * location_risk + pre_flag_bonus
    return min(score, 1.0)


def severity_from_score(score: float) -> str:
    if score >= 0.85:
        return "CRITICAL"
    if score >= 0.7:
        return "HIGH"
    if score >= 0.5:
        return "MEDIUM"
    return "LOW"


def build_transaction() -> dict[str, Any]:
    node = random.choice(EDGE_NODES)
    card = f"**** **** **** {random.randint(1000, 9999)}"
    location = random.choice(LOCATIONS)
    amount = round(random.uniform(100, 12000), 2)
    now = datetime.now(timezone.utc)

    # Inject fraud patterns periodically for demo reliability.
    high_amount_chance = 0.12
    geo_jump_chance = 0.18
    if simulator_mode == "burst_fraud":
        high_amount_chance = 0.45
        geo_jump_chance = 0.35
    elif simulator_mode == "geo_attack":
        high_amount_chance = 0.20
        geo_jump_chance = 0.70

    if random.random() < high_amount_chance:
        amount = round(random.uniform(50000, 140000), 2)
    if random.random() < geo_jump_chance and known_location_by_card:
        card = random.choice(list(known_location_by_card.keys()))
        location = random.choice([loc for loc in LOCATIONS if loc != known_location_by_card.get(card)] or LOCATIONS)

    return {
        "id": f"txn-{random.randint(100000, 999999)}",
        "card": card,
        "amount": amount,
        "location": location,
        "device": random.choice(DEVICES),
        "timestamp": now.isoformat(),
        "edge_node": node,
    }


async def process_transaction(tx: dict[str, Any], db: Session) -> None:
    card = tx["card"]
    card_recent = recent_by_card[card]
    tx["pre_flag"] = edge_precheck(tx, card_recent)

    now = datetime.fromisoformat(tx["timestamp"])
    tx_60s = [t for t in card_recent if now - datetime.fromisoformat(t["timestamp"]) <= timedelta(seconds=60)]
    context = {
        "transactions_last_60s": len(tx_60s),
        "last_location": known_location_by_card.get(card),
    }

    score = compute_risk(tx, card_recent, context)
    triggered_rules = []
    rules = db.query(RuleModel).order_by(desc(RuleModel.created_at)).all()
    for rule in rules:
        if evaluate_rule(rule.expression, tx, context):
            triggered_rules.append(rule_to_dict(rule))

    severity = severity_from_score(score)
    enriched = {
        **tx,
        "risk_score": round(score, 3),
        "triggered_rules": triggered_rules,
        "severity": severity,
    }

    recent_transactions.appendleft(enriched)
    card_recent.append(enriched)
    known_location_by_card[card] = tx["location"]
    live_stats["total_transactions"] += 1

    should_alert = score >= 0.72 or len(triggered_rules) > 0
    if should_alert:
        final_severity = severity
        if triggered_rules:
            sev_order = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
            final_severity = max([severity] + [r["severity"] for r in triggered_rules], key=lambda s: sev_order.get(s, 1))
        alert = {
            "rule": triggered_rules[0]["expression"] if triggered_rules else "Risk score threshold",
            "severity": final_severity,
            "card": tx["card"],
            "amount": tx["amount"],
            "node": tx["edge_node"],
            "time": tx["timestamp"],
            "risk_score": round(score, 3),
        }
        recent_alerts.appendleft(alert)
        live_stats["fraud_count"] += 1
        await manager.broadcast({"type": "alert", "data": alert})

    await manager.broadcast({"type": "transaction", "data": enriched})
    await manager.broadcast({"type": "stats", "data": live_stats})


async def simulator_loop():
    while True:
        db = SessionLocal()
        try:
            for _ in range(random.randint(10, 20)):
                tx = build_transaction()
                await process_transaction(tx, db)
            await asyncio.sleep(1)
        finally:
            db.close()


@app.on_event("startup")
async def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if not db.query(UserModel).filter(UserModel.username == "admin").first():
            db.add(
                UserModel(
                    username="admin",
                    password_hash=hash_password("admin123"),
                    role="admin",
                )
            )
        if not db.query(UserModel).filter(UserModel.username == "analyst").first():
            db.add(
                UserModel(
                    username="analyst",
                    password_hash=hash_password("analyst123"),
                    role="analyst",
                )
            )
        if db.query(RuleModel).count() == 0:
            db.add(RuleModel(expression="IF amount > 50000 AND location != last_location", severity="HIGH"))
            db.add(RuleModel(expression="IF transactions_last_60s > 5", severity="HIGH"))
        db.commit()
    finally:
        db.close()
    asyncio.create_task(simulator_loop())


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(UserModel).filter(UserModel.username == payload.username).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    otp = f"{random.randint(100000, 999999)}"
    pending_otps[payload.username] = otp
    return {"message": "OTP generated", "otp": otp, "username": payload.username}


@app.post("/verify-otp")
def verify_otp(payload: OtpVerifyRequest, db: Session = Depends(get_db)):
    expected = pending_otps.get(payload.username)
    if not expected or expected != payload.otp:
        raise HTTPException(status_code=401, detail="Invalid OTP")
    user = db.query(UserModel).filter(UserModel.username == payload.username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    token = jwt.encode(
        {
            "sub": user.username,
            "role": user.role,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=ACCESS_EXPIRE_MINUTES),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    pending_otps.pop(payload.username, None)
    return {"access_token": token, "token_type": "bearer", "role": user.role}


@app.get("/transactions")
def get_transactions(user=Depends(get_current_user)):
    return {"items": list(recent_transactions)}


@app.get("/alerts")
def get_alerts(user=Depends(get_current_user)):
    return {"items": list(recent_alerts)}


@app.get("/rules")
def list_rules(user=Depends(get_current_user), db: Session = Depends(get_db)):
    rules = db.query(RuleModel).order_by(desc(RuleModel.created_at)).all()
    return {"items": [rule_to_dict(r) for r in rules]}


@app.post("/rules")
def add_rule(payload: RuleCreateRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admin can add rules")
    rule = RuleModel(expression=payload.expression.strip(), severity=payload.severity.upper())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule_to_dict(rule)


@app.put("/rules/{rule_id}")
def update_rule(rule_id: int, payload: RuleUpdateRequest, user=Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admin can update rules")
    rule = db.query(RuleModel).filter(RuleModel.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")
    rule.expression = payload.expression.strip()
    rule.severity = payload.severity.upper()
    db.commit()
    db.refresh(rule)
    return rule_to_dict(rule)


@app.get("/analytics")
def analytics(user=Depends(get_current_user)):
    return {
        "total_transactions": live_stats["total_transactions"],
        "fraud_count": live_stats["fraud_count"],
        "fraud_ratio": round(
            (live_stats["fraud_count"] / live_stats["total_transactions"]) if live_stats["total_transactions"] else 0,
            3,
        ),
        "simulator_mode": simulator_mode,
    }


@app.get("/simulator-mode")
def get_simulator_mode(user=Depends(get_current_user)):
    return {"mode": simulator_mode, "available_modes": sorted(SIMULATOR_MODES)}


@app.post("/simulator-mode")
async def set_simulator_mode(payload: ScenarioModeRequest, user=Depends(get_current_user)):
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only admin can change simulator mode")
    next_mode = payload.mode.strip().lower()
    if next_mode not in SIMULATOR_MODES:
        raise HTTPException(status_code=400, detail=f"Mode must be one of: {', '.join(sorted(SIMULATOR_MODES))}")
    global simulator_mode
    simulator_mode = next_mode
    await manager.broadcast({"type": "simulator_mode", "data": {"mode": simulator_mode}})
    return {"mode": simulator_mode}


@app.websocket("/ws/live")
async def live_feed(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        await websocket.send_text(
            json.dumps(
                {
                    "type": "bootstrap",
                    "data": {
                        "transactions": list(recent_transactions)[:100],
                        "alerts": list(recent_alerts)[:100],
                        "stats": live_stats,
                        "simulator_mode": simulator_mode,
                    },
                },
                default=str,
            )
        )
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
