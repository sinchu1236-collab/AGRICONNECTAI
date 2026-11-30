"""
SQLAlchemy ORM models for all 12 core AgriConnect AI tables + notifications & OTP.
"""
from datetime import datetime
from sqlalchemy import Column, Float, ForeignKey, Integer, String, Text
from database import Base


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, unique=True, nullable=False, index=True)
    role = Column(String, nullable=False)  # farmer | buyer | admin
    language = Column(String, default="en", nullable=False)
    location = Column(String, default="Karnataka", nullable=False)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class Farmer(Base):
    __tablename__ = "farmers"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    farm_size_acres = Column(Float, default=2.5)
    primary_crops = Column(String, default="Tomato, Onion")
    upi_id = Column(String, default="")
    profile_completed = Column(Integer, default=0)


class Buyer(Base):
    __tablename__ = "buyers"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    business_name = Column(String, nullable=False)
    gst_number = Column(String, default="")
    preferred_crops = Column(String, default="Tomato, Onion, Paddy")


class Listing(Base):
    __tablename__ = "listings"
    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    crop_name = Column(String, nullable=False)
    variety = Column(String, default="Standard")
    quantity_quintals = Column(Float, nullable=False)
    quality_grade = Column(String, default="Grade A")
    harvest_date = Column(String, nullable=False)
    location = Column(String, nullable=False)
    image_url = Column(Text, default="")
    min_price_per_quintal = Column(Float, nullable=False)
    current_highest_bid = Column(Float, default=0)
    highest_bidder_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String, default="open")  # open | sold | cancelled
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class Bid(Base):
    __tablename__ = "bids"
    id = Column(Integer, primary_key=True, index=True)
    listing_id = Column(Integer, ForeignKey("listings.id", ondelete="CASCADE"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    amount_per_quintal = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    status = Column(String, default="active")  # active | accepted | rejected | outbid
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class Transaction(Base):
    __tablename__ = "transactions"
    id = Column(Integer, primary_key=True, index=True)
    listing_id = Column(Integer, ForeignKey("listings.id"), nullable=False)
    bid_id = Column(Integer, ForeignKey("bids.id"), nullable=False)
    farmer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    crop_name = Column(String, nullable=False)
    quantity_quintals = Column(Float, nullable=False)
    price_per_quintal = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    receipt_code = Column(String, unique=True, nullable=False)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class Wallet(Base):
    __tablename__ = "wallets"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    balance = Column(Float, default=0)
    low_balance_threshold = Column(Float, default=15000)
    updated_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class WalletTransaction(Base):
    __tablename__ = "wallet_transactions"
    id = Column(Integer, primary_key=True, index=True)
    wallet_id = Column(Integer, ForeignKey("wallets.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    type = Column(String, nullable=False)  # deposit | debit | credit
    amount = Column(Float, nullable=False)
    description = Column(String, nullable=False)
    reference_id = Column(String, default="")
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class RewardPoint(Base):
    __tablename__ = "reward_points"
    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    points = Column(Integer, nullable=False)
    reason = Column(String, nullable=False)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)
    partner_company = Column(String, default="AgriConnect Partner")
    description = Column(Text, nullable=False)
    points_cost = Column(Integer, nullable=False)
    mrp_inr = Column(Float, nullable=False)
    discount_percent = Column(Integer, default=0)
    stock = Column(Integer, default=25)


class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    product_name = Column(String, nullable=False)
    quantity = Column(Integer, default=1)
    points_spent = Column(Integer, nullable=False)
    status = Column(String, default="confirmed")
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class PriceHistory(Base):
    __tablename__ = "price_history"
    id = Column(Integer, primary_key=True, index=True)
    crop_name = Column(String, nullable=False)
    market_name = Column(String, nullable=False)
    state = Column(String, default="Karnataka")
    date = Column(String, nullable=False)
    modal_price = Column(Float, nullable=False)
    min_price = Column(Float, nullable=False)
    max_price = Column(Float, nullable=False)
    arrivals_tonnes = Column(Float, default=40)


class Notification(Base):
    __tablename__ = "notifications"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Integer, default=0)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())


class OtpCode(Base):
    __tablename__ = "otp_codes"
    phone = Column(String, primary_key=True)
    code = Column(String, nullable=False)
    expires_at = Column(Integer, nullable=False)
