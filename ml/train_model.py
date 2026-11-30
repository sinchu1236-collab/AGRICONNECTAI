"""
Train a beginner-friendly scikit-learn price trend model on Agmarknet-style CSV data.
Usage:
    python train_model.py
"""
from pathlib import Path
import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

BASE_DIR = Path(__file__).resolve().parent
CSV_PATH = BASE_DIR / "sample_agmarknet.csv"
MODEL_PATH = BASE_DIR / "price_model.pkl"


def train():
    df = pd.read_csv(CSV_PATH)
    features = df[["crop_name", "market_name", "day_index", "arrivals_tonnes"]]
    target = df["modal_price"]

    preprocessor = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), ["crop_name", "market_name"]),
            ("num", "passthrough", ["day_index", "arrivals_tonnes"]),
        ]
    )

    pipeline = Pipeline(
        steps=[
            ("prep", preprocessor),
            ("reg", Ridge(alpha=1.0)),
        ]
    )

    pipeline.fit(features, target)
    preds = pipeline.predict(features)
    mae = mean_absolute_error(target, preds)
    r2 = r2_score(target, preds)

    joblib.dump(pipeline, MODEL_PATH)
    print(f"Trained AgriConnect ML model -> {MODEL_PATH}")
    print(f"Metrics: MAE = ₹{mae:.2f}/qtl, R2 = {r2:.4f}")

    # Quick 7-day forecast check for Tomato across markets
    sample = pd.DataFrame([
        {"crop_name": "Tomato", "market_name": "Kolar APMC", "day_index": 20, "arrivals_tonnes": 50},
        {"crop_name": "Tomato", "market_name": "Bengaluru KR Market", "day_index": 20, "arrivals_tonnes": 74},
        {"crop_name": "Tomato", "market_name": "Mysuru Bandipalya", "day_index": 20, "arrivals_tonnes": 41},
    ])
    sample["predicted_7d_price"] = pipeline.predict(sample).round(2)
    print("\n7-Day Tomato Forecast:")
    print(sample[["market_name", "predicted_7d_price"]].to_string(index=False))


if __name__ == "__main__":
    train()
