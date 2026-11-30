"""
AgriConnect AI — FastAPI + python-socketio + SQLite Backend.
Run from /backend:
    uvicorn main:socket_app --reload --port 8000
"""
import os
import random
import time
import socketio
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ai_agent import analyze_crop_markets, run_gemini_advisor
from auth import create_access_token, get_current_user, require_roles
from database import Base, engine, get_db
from models import (
    Bid,
    Buyer,
    Farmer,
    Listing,
    Notification,
    Order,
    OtpCode,
    PriceHistory,
    Product,
    RewardPoint,
    Transaction,
    User,
    Wallet,
    WalletTransaction,
)
from seed import seed

# Ensure tables exist and demo users are seeded
Base.metadata.create_all(bind=engine)
seed()

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
app = FastAPI(title="AgriConnect AI API", version="1.0.0")

allowed_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@sio.event
async def join_listing(sid, listing_id):
    await sio.enter_room(sid, f"listing:{listing_id}")


@sio.event
async def leave_listing(sid, listing_id):
    await sio.leave_room(sid, f"listing:{listing_id}")


@sio.event
async def join_user(sid, user_id):
    await sio.enter_room(sid, f"user:{user_id}")


class OtpRequest(BaseModel):
    phone: str


class OtpVerify(BaseModel):
    phone: str
    otp: str


class FarmerRegister(BaseModel):
    name: str
    phone: str
    language: str = "en"
    location: str = "Karnataka"
    farm_size_acres: float = 3.0
    primary_crops: str = "Tomato, Onion"


class BuyerRegister(BaseModel):
    name: str
    phone: str
    business_name: str
    location: str = "Bengaluru"
    gst_number: str = ""


class ListingCreate(BaseModel):
    crop_name: str
    variety: str = "Standard"
    quantity_quintals: float
    quality_grade: str = "Grade A"
    harvest_date: str
    location: str
    image_url: str = ""
    min_price_per_quintal: float


class BidCreate(BaseModel):
    amount_per_quintal: float


class AddFundsRequest(BaseModel):
    amount: float


class AiChatRequest(BaseModel):
    message: str
    language_name: str = "English"


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "AgriConnect AI FastAPI"}


@app.post("/api/auth/request-otp")
def request_otp(body: OtpRequest, db: Session = Depends(get_db)):
    phone = "".join(ch for ch in body.phone if ch.isdigit())
    code = str(random.randint(100000, 999999))
    expires = int(time.time()) + 300
    existing = db.query(OtpCode).filter(OtpCode.phone == phone).first()
    if existing:
        existing.code = code
        existing.expires_at = expires
    else:
        db.add(OtpCode(phone=phone, code=code, expires_at=expires))
    db.commit()
    print(f"[AgriConnect Demo OTP] Phone: {phone} -> OTP: {code}")
    return {"message": "OTP sent (demo mode)", "demo_otp": code}


@app.post("/api/auth/verify-otp")
def verify_otp(body: OtpVerify, db: Session = Depends(get_db)):
    phone = "".join(ch for ch in body.phone if ch.isdigit())
    row = db.query(OtpCode).filter(OtpCode.phone == phone).first()
    if not row or row.code != body.otp or int(time.time()) > row.expires_at:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP")
    db.delete(row)
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not registered")
    db.commit()
    return {"token": create_access_token(user), "user": user}


@app.post("/api/auth/demo-login")
def demo_login(body: OtpRequest, db: Session = Depends(get_db)):
    phone = "".join(ch for ch in body.phone if ch.isdigit())
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        raise HTTPException(status_code=404, detail="Demo user not found")
    return {"token": create_access_token(user), "user": user}


@app.post("/api/auth/register-farmer", status_code=201)
def register_farmer(body: FarmerRegister, db: Session = Depends(get_db)):
    phone = "".join(ch for ch in body.phone if ch.isdigit())
    if db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="Mobile already registered")
    user = User(name=body.name, phone=phone, role="farmer", language=body.language, location=body.location)
    db.add(user)
    db.flush()
    db.add(Farmer(user_id=user.id, farm_size_acres=body.farm_size_acres, primary_crops=body.primary_crops))
    db.add(Wallet(user_id=user.id, balance=0, low_balance_threshold=1000))
    db.add(RewardPoint(farmer_id=user.id, points=150, reason="Free farmer registration welcome bonus"))
    db.commit()
    return {"token": create_access_token(user), "user": user}


@app.post("/api/auth/register-buyer", status_code=201)
def register_buyer(body: BuyerRegister, db: Session = Depends(get_db)):
    phone = "".join(ch for ch in body.phone if ch.isdigit())
    if db.query(User).filter(User.phone == phone).first():
        raise HTTPException(status_code=409, detail="Mobile already registered")
    user = User(name=body.name, phone=phone, role="buyer", language="en", location=body.location)
    db.add(user)
    db.flush()
    db.add(Buyer(user_id=user.id, business_name=body.business_name, gst_number=body.gst_number))
    wallet = Wallet(user_id=user.id, balance=100000, low_balance_threshold=15000)
    db.add(wallet)
    db.flush()
    db.add(WalletTransaction(wallet_id=wallet.id, user_id=user.id, type="deposit", amount=100000, description="Welcome sandbox credit", reference_id=f"SBX-{user.id}"))
    db.commit()
    return {"token": create_access_token(user), "user": user}


@app.get("/api/listings")
def list_listings(crop: str = "", location: str = "", quality: str = "", status: str = "", db: Session = Depends(get_db)):
    q = db.query(Listing)
    if crop:
        q = q.filter(func.lower(Listing.crop_name).contains(crop.lower()))
    if location:
        q = q.filter(func.lower(Listing.location).contains(location.lower()))
    if quality:
        q = q.filter(Listing.quality_grade == quality)
    if status:
        q = q.filter(Listing.status == status)
    return {"listings": q.order_by(Listing.id.desc()).all()}


@app.post("/api/listings", status_code=201)
async def create_listing(body: ListingCreate, user: User = Depends(require_roles("farmer", "admin")), db: Session = Depends(get_db)):
    listing = Listing(
        farmer_id=user.id,
        crop_name=body.crop_name,
        variety=body.variety,
        quantity_quintals=body.quantity_quintals,
        quality_grade=body.quality_grade,
        harvest_date=body.harvest_date,
        location=body.location,
        image_url=body.image_url,
        min_price_per_quintal=body.min_price_per_quintal,
    )
    db.add(listing)
    db.add(RewardPoint(farmer_id=user.id, points=75, reason=f"Listed {body.quantity_quintals} qtl {body.crop_name}"))
    db.commit()
    db.refresh(listing)
    await sio.emit("listing:created", {"id": listing.id, "crop_name": listing.crop_name})
    return {"listing": listing, "points_awarded": 75}


@app.post("/api/listings/{listing_id}/bids", status_code=201)
async def place_bid(listing_id: int, body: BidCreate, user: User = Depends(require_roles("buyer")), db: Session = Depends(get_db)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing or listing.status != "open":
        raise HTTPException(status_code=400, detail="Listing is not open for bidding")
    if body.amount_per_quintal < listing.min_price_per_quintal:
        raise HTTPException(status_code=400, detail="Bid must meet minimum reserve price")
    if listing.current_highest_bid > 0 and body.amount_per_quintal <= listing.current_highest_bid:
        raise HTTPException(status_code=400, detail="Bid must exceed current highest bid")

    total_amt = round(body.amount_per_quintal * listing.quantity_quintals)
    wallet = db.query(Wallet).filter(Wallet.user_id == user.id).first()
    if not wallet or wallet.balance < total_amt:
        raise HTTPException(status_code=400, detail="Insufficient wallet balance")

    db.query(Bid).filter(Bid.listing_id == listing_id, Bid.status == "active").update({"status": "outbid"})
    bid = Bid(listing_id=listing_id, buyer_id=user.id, amount_per_quintal=body.amount_per_quintal, total_amount=total_amt, status="active")
    db.add(bid)
    listing.current_highest_bid = body.amount_per_quintal
    listing.highest_bidder_id = user.id
    db.commit()
    db.refresh(bid)

    await sio.emit("bid:new", {"listing_id": listing_id, "amount_per_quintal": bid.amount_per_quintal, "buyer_id": user.id}, room=f"listing:{listing_id}")
    return {"bid": bid, "listing": listing}


@app.post("/api/listings/{listing_id}/accept-bid")
async def accept_bid(listing_id: int, user: User = Depends(require_roles("farmer", "admin")), db: Session = Depends(get_db)):
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing or listing.status != "open":
        raise HTTPException(status_code=400, detail="Listing is not open")
    if listing.farmer_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Only owner farmer can accept")

    top_bid = db.query(Bid).filter(Bid.listing_id == listing_id, Bid.status == "active").order_by(Bid.amount_per_quintal.desc()).first()
    if not top_bid:
        raise HTTPException(status_code=400, detail="No active bid to accept")

    buyer_wallet = db.query(Wallet).filter(Wallet.user_id == top_bid.buyer_id).first()
    if not buyer_wallet or buyer_wallet.balance < top_bid.total_amount:
        raise HTTPException(status_code=400, detail="Insufficient buyer wallet balance")

    receipt = f"AGRI-RCPT-{random.randint(1000, 9999)}-{listing_id}"
    listing.status = "sold"
    top_bid.status = "accepted"
    db.query(Bid).filter(Bid.listing_id == listing_id, Bid.id != top_bid.id).update({"status": "rejected"})

    buyer_wallet.balance -= top_bid.total_amount
    db.add(WalletTransaction(wallet_id=buyer_wallet.id, user_id=top_bid.buyer_id, type="debit", amount=top_bid.total_amount, description=f"Purchase {listing.crop_name}", reference_id=receipt))

    farmer_wallet = db.query(Wallet).filter(Wallet.user_id == listing.farmer_id).first()
    if farmer_wallet:
        farmer_wallet.balance += top_bid.total_amount
        db.add(WalletTransaction(wallet_id=farmer_wallet.id, user_id=listing.farmer_id, type="credit", amount=top_bid.total_amount, description=f"Sale {listing.crop_name}", reference_id=receipt))

    tx = Transaction(listing_id=listing_id, bid_id=top_bid.id, farmer_id=listing.farmer_id, buyer_id=top_bid.buyer_id, crop_name=listing.crop_name, quantity_quintals=listing.quantity_quintals, price_per_quintal=top_bid.amount_per_quintal, total_amount=top_bid.total_amount, receipt_code=receipt)
    db.add(tx)
    db.add(RewardPoint(farmer_id=listing.farmer_id, points=120, reason=f"Completed sale {receipt}"))
    db.commit()

    await sio.emit("bid:accepted", {"listing_id": listing_id, "receipt_code": receipt}, room=f"listing:{listing_id}")
    return {"transaction": tx, "points_earned": 120}


@app.post("/api/wallet/add-funds")
def add_funds(body: AddFundsRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    wallet = db.query(Wallet).filter(Wallet.user_id == user.id).first()
    if not wallet or body.amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid wallet or amount")
    ref = f"SBX-{int(time.time())}"
    wallet.balance += body.amount
    db.add(WalletTransaction(wallet_id=wallet.id, user_id=user.id, type="deposit", amount=body.amount, description="Sandbox Wallet Top-Up", reference_id=ref))
    db.commit()
    return {"wallet": wallet, "reference_id": ref}


@app.get("/api/markets/analysis")
def market_analysis(crop: str = "Tomato", db: Session = Depends(get_db)):
    res = analyze_crop_markets(db, crop)
    if not res:
        raise HTTPException(status_code=404, detail="Crop price history not found")
    return res


@app.post("/api/ai/chat")
def ai_chat(body: AiChatRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return run_gemini_advisor(db, body.message, body.language_name, user.id, user.name)


@app.get("/api/admin/overview")
def admin_overview(user: User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return {
        "users": db.query(User).all(),
        "listings": db.query(Listing).all(),
        "bids": db.query(Bid).all(),
        "transactions": db.query(Transaction).all(),
    }


socket_app = socketio.ASGIApp(sio, other_asgi_app=app)
