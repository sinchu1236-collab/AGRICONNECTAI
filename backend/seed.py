"""
Standalone seed script for the Python FastAPI + SQLite backend.
Seeds 1 Farmer, 3 Buyers, 1 Admin, listings, bids, wallets, products, and Agmarknet price history.
Run:
    python seed.py
"""
from datetime import datetime, timedelta
import math
from database import Base, SessionLocal, engine
from models import (
    Bid,
    Buyer,
    Farmer,
    Listing,
    Notification,
    PriceHistory,
    Product,
    RewardPoint,
    Transaction,
    User,
    Wallet,
    WalletTransaction,
)


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(User).count() > 0:
            print("Database already seeded.")
            return

        farmer = User(name="Ramesh Gowda", phone="9876543210", role="farmer", language="kn", location="Kolar, Karnataka")
        b1 = User(name="Ananya Sharma", phone="9111111111", role="buyer", language="en", location="Bengaluru, Karnataka")
        b2 = User(name="Vikram Patil", phone="9222222222", role="buyer", language="hi", location="Hubballi, Karnataka")
        b3 = User(name="Suresh Nair", phone="9333333333", role="buyer", language="en", location="Mysuru, Karnataka")
        admin = User(name="Kavita Rao", phone="9000000000", role="admin", language="en", location="Bengaluru APMC HQ")
        db.add_all([farmer, b1, b2, b3, admin])
        db.flush()

        db.add(Farmer(user_id=farmer.id, farm_size_acres=6.5, primary_crops="Tomato, Red Onion, Finger Millet", upi_id="ramesh.gowda@upi", profile_completed=1))
        db.add_all([
            Buyer(user_id=b1.id, business_name="FreshMart Wholesale Pvt Ltd", gst_number="29AABCF1234K1Z5", preferred_crops="Tomato, Onion"),
            Buyer(user_id=b2.id, business_name="Deccan Agro Traders", gst_number="29BBBCD5678L1Z2", preferred_crops="Paddy, Ragi"),
            Buyer(user_id=b3.id, business_name="Metro Mandi Exports", gst_number="29CCCMM9012M1Z9", preferred_crops="Turmeric, Tomato"),
        ])

        wf = Wallet(user_id=farmer.id, balance=48500, low_balance_threshold=5000)
        wb1 = Wallet(user_id=b1.id, balance=185000, low_balance_threshold=20000)
        wb2 = Wallet(user_id=b2.id, balance=240000, low_balance_threshold=20000)
        wb3 = Wallet(user_id=b3.id, balance=12500, low_balance_threshold=15000)
        db.add_all([wf, wb1, wb2, wb3])
        db.flush()

        db.add_all([
            WalletTransaction(wallet_id=wb1.id, user_id=b1.id, type="deposit", amount=185000, description="Initial sandbox wallet top-up", reference_id="SBX-INIT-101"),
            WalletTransaction(wallet_id=wb2.id, user_id=b2.id, type="deposit", amount=240000, description="Initial sandbox wallet top-up", reference_id="SBX-INIT-102"),
            WalletTransaction(wallet_id=wb3.id, user_id=b3.id, type="deposit", amount=12500, description="Initial sandbox wallet top-up", reference_id="SBX-INIT-103"),
        ])

        db.add_all([
            RewardPoint(farmer_id=farmer.id, points=150, reason="Free farmer registration welcome bonus"),
            RewardPoint(farmer_id=farmer.id, points=100, reason="Completed farm & UPI verification profile"),
            RewardPoint(farmer_id=farmer.id, points=200, reason="Listed verified Grade A crops on AgriConnect"),
        ])

        l1 = Listing(farmer_id=farmer.id, crop_name="Tomato", variety="Nattu Hybrid", quantity_quintals=35, quality_grade="Grade A", harvest_date="2026-11-28", location="Kolar, Karnataka", min_price_per_quintal=2100, current_highest_bid=2450, highest_bidder_id=b1.id, status="open")
        l2 = Listing(farmer_id=farmer.id, crop_name="Onion", variety="Nashik Red", quantity_quintals=50, quality_grade="Export Quality", harvest_date="2026-11-27", location="Hubballi, Karnataka", min_price_per_quintal=2600, current_highest_bid=2850, highest_bidder_id=b2.id, status="open")
        l3 = Listing(farmer_id=farmer.id, crop_name="Paddy", variety="Sona Masoori", quantity_quintals=80, quality_grade="Grade A", harvest_date="2026-11-25", location="Mandya, Karnataka", min_price_per_quintal=2950, current_highest_bid=3150, highest_bidder_id=b2.id, status="open")
        l4 = Listing(farmer_id=farmer.id, crop_name="Turmeric", variety="Erode Salem Finger", quantity_quintals=25, quality_grade="Organic", harvest_date="2026-11-24", location="Chamarajanagar, Karnataka", min_price_per_quintal=11500, current_highest_bid=0, status="open")
        l5 = Listing(farmer_id=farmer.id, crop_name="Ragi", variety="GPU-28 Finger Millet", quantity_quintals=45, quality_grade="Organic", harvest_date="2026-11-22", location="Tumakuru, Karnataka", min_price_per_quintal=3400, current_highest_bid=3620, highest_bidder_id=b1.id, status="sold")
        db.add_all([l1, l2, l3, l4, l5])
        db.flush()

        sold_bid = Bid(listing_id=l5.id, buyer_id=b1.id, amount_per_quintal=3620, total_amount=3620 * 45, status="accepted")
        db.add_all([
            Bid(listing_id=l1.id, buyer_id=b2.id, amount_per_quintal=2250, total_amount=2250 * 35, status="outbid"),
            Bid(listing_id=l1.id, buyer_id=b1.id, amount_per_quintal=2450, total_amount=2450 * 35, status="active"),
            Bid(listing_id=l2.id, buyer_id=b1.id, amount_per_quintal=2720, total_amount=2720 * 50, status="outbid"),
            Bid(listing_id=l2.id, buyer_id=b2.id, amount_per_quintal=2850, total_amount=2850 * 50, status="active"),
            Bid(listing_id=l3.id, buyer_id=b2.id, amount_per_quintal=3150, total_amount=3150 * 80, status="active"),
            sold_bid,
        ])
        db.flush()

        db.add(Transaction(listing_id=l5.id, bid_id=sold_bid.id, farmer_id=farmer.id, buyer_id=b1.id, crop_name="Ragi", quantity_quintals=45, price_per_quintal=3620, total_amount=3620 * 45, receipt_code="AGRI-RCPT-9041"))

        db.add_all([
            Product(name="16L Solar Knapsack Sprayer", category="tools", partner_company="KisanTech Agro", description="Battery + solar powered mist sprayer with 4 nozzles.", points_cost=350, mrp_inr=3800, discount_percent=35, stock=18),
            Product(name="Arka Rakshak Hybrid Tomato Seeds (500g)", category="seeds", partner_company="IIHR Seed Corp", description="Triple disease-resistant high-yield tomato seeds.", points_cost=120, mrp_inr=1250, discount_percent=40, stock=40),
            Product(name="Nano Urea + Micronutrient Kit (2L)", category="fertilizers", partner_company="IFFCO Cooperative", description="Foliar spray fertilizer boosting vegetable fruiting.", points_cost=160, mrp_inr=1400, discount_percent=30, stock=35),
            Product(name="Mahindra Agri Service 25% Off Voucher", category="company_offer", partner_company="Mahindra Farm Division", description="Redeemable voucher on tractor servicing & spares.", points_cost=200, mrp_inr=2500, discount_percent=25, stock=50),
        ])

        crops_markets = {
            "Tomato": [("Kolar APMC", 2050, 35), ("Bengaluru KR Market", 2280, 42), ("Mysuru Bandipalya", 2140, 28)],
            "Onion": [("Hubballi APMC", 2520, 26), ("Bengaluru Yeshwanthpur", 2760, 38), ("Belagavi APMC", 2490, 18)],
            "Paddy": [("Mandya APMC", 2890, 20), ("Davanagere APMC", 2980, 25), ("Raichur APMC", 3060, 31)],
            "Turmeric": [("Chamarajanagar APMC", 11200, 95), ("Erode Mandi", 12100, 120)],
            "Ragi": [("Tumakuru APMC", 3320, 24), ("Bengaluru Yeshwanthpur", 3560, 32)],
        }
        start_date = datetime(2026, 11, 17)
        for crop, m_list in crops_markets.items():
            for m_name, base, slope in m_list:
                for step in range(14):
                    d_str = (start_date + timedelta(days=step)).strftime("%Y-%m-%d")
                    wave = round(math.sin(step * 0.9 + base * 0.01) * (base * 0.025))
                    modal = round(base + step * slope + wave)
                    db.add(PriceHistory(crop_name=crop, market_name=m_name, state="Karnataka", date=d_str, modal_price=modal, min_price=round(modal * 0.91), max_price=round(modal * 1.08), arrivals_tonnes=45))

        db.add(Notification(user_id=farmer.id, title="Welcome to AgriConnect AI", message="Your Kolar farm profile is verified. You earned 450 reward points!"))
        db.commit()
        print("AgriConnect SQLite database seeded successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
