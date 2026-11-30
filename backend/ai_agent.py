"""
Gemini AI Advisor for Python FastAPI backend with tool functions:
get_prices, recommend_market, best_bid, explain_points.
"""
import os
from google import genai
from google.genai import types
from sqlalchemy.orm import Session
from sqlalchemy import func
from models import Listing, Order, PriceHistory, Product, RewardPoint


def analyze_crop_markets(db: Session, crop_name: str):
    rows = (
        db.query(PriceHistory)
        .filter(func.lower(PriceHistory.crop_name) == crop_name.lower())
        .order_by(PriceHistory.date.asc())
        .all()
    )
    if not rows:
        return None
    by_market = {}
    for r in rows:
        by_market.setdefault(r.market_name, []).append(r)

    comparisons = []
    for market_name, series in by_market.items():
        n = len(series)
        sum_x = sum(range(n))
        sum_y = sum(p.modal_price for p in series)
        sum_xy = sum(i * p.modal_price for i, p in enumerate(series))
        sum_xx = sum(i * i for i in range(n))
        denom = n * sum_xx - sum_x * sum_x or 1
        slope = (n * sum_xy - sum_x * sum_y) / denom
        intercept = (sum_y - slope * sum_x) / n
        latest = series[-1]
        predicted_7d = round(intercept + slope * (n - 1 + 7))
        trend_pct = round(((predicted_7d - latest.modal_price) / latest.modal_price) * 100, 2)
        comparisons.append({
            "market_name": market_name,
            "current_modal_price": latest.modal_price,
            "min_price": latest.min_price,
            "max_price": latest.max_price,
            "predicted_7d_price": predicted_7d,
            "trend_pct": trend_pct,
        })
    comparisons.sort(key=lambda m: m["predicted_7d_price"], reverse=True)
    return {
        "crop_name": crop_name,
        "recommended_market": comparisons[0],
        "markets": comparisons,
    }


def run_gemini_advisor(db: Session, message: str, language_name: str, user_id: int, user_name: str):
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in backend .env")

    client = genai.Client(api_key=api_key)

    def get_prices(crop_name: str) -> dict:
        """Get current mandi prices per quintal for a crop."""
        return analyze_crop_markets(db, crop_name) or {"error": f"No data for {crop_name}"}

    def recommend_market(crop_name: str) -> dict:
        """Recommend the best market based on 7-day ML forecast."""
        res = analyze_crop_markets(db, crop_name)
        return res["recommended_market"] if res else {"error": f"No data for {crop_name}"}

    def best_bid(crop_name: str = "") -> dict:
        """Check open listings and highest active bids."""
        q = db.query(Listing).filter(Listing.status == "open")
        if crop_name:
            q = q.filter(func.lower(Listing.crop_name).contains(crop_name.lower()))
        items = q.order_by(Listing.current_highest_bid.desc()).all()
        return {
            "listings": [
                {
                    "id": item.id,
                    "crop": item.crop_name,
                    "quantity_quintals": item.quantity_quintals,
                    "min_price": item.min_price_per_quintal,
                    "current_highest_bid": item.current_highest_bid,
                }
                for item in items
            ]
        }

    def explain_points() -> dict:
        """Return farmer reward points balance and redeemable products."""
        earned = db.query(func.coalesce(func.sum(RewardPoint.points), 0)).filter(RewardPoint.farmer_id == user_id).scalar()
        spent = db.query(func.coalesce(func.sum(Order.points_spent), 0)).filter(Order.farmer_id == user_id).scalar()
        available = int(earned) - int(spent)
        prods = db.query(Product).filter(Product.points_cost <= max(available, 150)).all()
        return {
            "available_points": available,
            "redeemable_items": [{"name": p.name, "points_cost": p.points_cost} for p in prods],
        }

    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=message,
        config=types.GenerateContentConfig(
            system_instruction=(
                f"You are AgriConnect AI Advisor helping {user_name}. "
                f"Always reply clearly and concisely in {language_name} using INR per quintal."
            ),
            tools=[get_prices, recommend_market, best_bid, explain_points],
        ),
    )
    return {"reply": response.text or "No response generated."}
