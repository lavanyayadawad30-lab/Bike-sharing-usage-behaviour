from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import joblib
import pandas as pd
import os

app = FastAPI(title="Bike Sharing ML Predictive API")

# Setup CORS to allow Vite React UI to freely hit the python backend locally
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Safely resolve absolute path exactly pointing back to the parent `Models/` directory
base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rf_model_path = os.path.join(base_dir, 'Models', 'rf_demand_model.pkl')
lr_model_path = os.path.join(base_dir, 'Models', 'lr_user_type_model.pkl')

print(f"Loading Demand Model: {rf_model_path}")
rf_model = joblib.load(rf_model_path)

print(f"Loading User Type Model: {lr_model_path}")
lr_model = joblib.load(lr_model_path)

from fastapi.staticfiles import StaticFiles

viz_path = os.path.join(base_dir, 'Reports', 'Visualizations')
app.mount("/static", StaticFiles(directory=viz_path), name="static")

@app.get("/api/images")
def get_images():
    if not os.path.exists(viz_path):
        return {"images": []}
    images = [img for img in os.listdir(viz_path) if img.endswith('.png')]
    return {"images": images}

class DemandRequest(BaseModel):
    hr: int
    season: int
    weathersit: int
    temp_c: float
    workingday: int

class UserTypeRequest(BaseModel):
    hr: int
    season: int
    weathersit: int
    holiday: int

class BatchRequest(BaseModel):
    season: int
    weathersit: int
    temp_c: float
    workingday: int

@app.post("/predict/demand")
def predict_demand(req: DemandRequest):
    df = pd.DataFrame([req.model_dump()])
    prediction = rf_model.predict(df)[0]
    return {"predicted_demand": max(0, round(prediction))}

@app.post("/predict/batch/hours")
def predict_batch_hours(req: BatchRequest):
    predictions = []
    for h in range(24):
        # Build payload for each hour
        data = {
            "hr": h,
            "season": req.season,
            "weathersit": req.weathersit,
            "temp_c": req.temp_c,
            "workingday": req.workingday
        }
        df = pd.DataFrame([data])
        pred = rf_model.predict(df)[0]
        predictions.append({
            "hour": h,
            "hour_label": f"{h:02d}:00",
            "demand": max(0, round(pred))
        })
    return {"hourly_curve": predictions}

@app.post("/predict/usertype")
def predict_user_type(req: UserTypeRequest):
    df = pd.DataFrame([req.model_dump()])
    # Model returns 1 if Casual > Registered, else 0 (Registered Dominant)
    prediction = lr_model.predict(df)[0]
    dominant = "Casual" if prediction == 1 else "Registered"
    return {"dominant_user_type": dominant}

from datetime import datetime, date as date_type, timedelta
import math
import requests as http_requests

# Washington D.C. coordinates (dataset origin city)
DC_LAT = 38.9072
DC_LON = -77.0369

def wmo_to_weathersit(code: int) -> int:
    """Map WMO weather interpretation codes → bike-sharing model weathersit (1-4)."""
    if code == 0:                                        return 1  # Clear sky
    if code in [1, 2, 3, 45, 48]:                       return 2  # Partly cloudy / Fog
    if code in [51,53,55,61,63,65,71,73,75,77,80,81,82]:return 3  # Light rain/drizzle/snow
    return 4                                                       # Heavy rain / Thunderstorm

@app.get("/api/weather/context")
def get_weather_context(date_str: str):
    try:
        dt = datetime.fromisoformat(date_str.replace('Z', ''))
    except:
        dt = datetime.now()

    month       = dt.month
    day_of_week = dt.weekday()          # 0 = Monday

    # Season: 1:Spring  2:Summer  3:Fall  4:Winter
    season = 4
    if 3 <= month <= 5:  season = 1
    elif 6 <= month <= 8:  season = 2
    elif 9 <= month <= 11: season = 3

    # Working-day logic
    is_weekend = day_of_week >= 5
    us_holidays = [(1,1),(7,4),(11,11),(12,25)]
    is_holiday  = (dt.month, dt.day) in us_holidays
    workingday  = 0 if (is_weekend or is_holiday) else 1

    # D.C. monthly climatology averages (fallback)
    climatology = {1:2.2,2:4.1,3:8.7,4:14.4,5:19.6,6:24.6,
                   7:27.2,8:26.2,9:22.3,10:15.6,11:10.1,12:4.9}

    temp_c     = None
    weathersit = None
    is_live    = False
    source     = ""

    target_date = dt.date()
    today       = date_type.today()
    date_str_f  = target_date.strftime("%Y-%m-%d")

    # Choose correct Open-Meteo endpoint
    if target_date <= today:
        om_url = "https://archive-api.open-meteo.com/v1/archive"
    elif target_date <= today + timedelta(days=16):
        om_url = "https://api.open-meteo.com/v1/forecast"
    else:
        om_url = None   # Too far in future — use climatology

    if om_url:
        try:
            resp = http_requests.get(om_url, params={
                "latitude":   DC_LAT,
                "longitude":  DC_LON,
                "start_date": date_str_f,
                "end_date":   date_str_f,
                "hourly":     "temperature_2m,weathercode",
                "timezone":   "America/New_York"
            }, timeout=6)

            if resp.status_code == 200:
                data    = resp.json()
                hour_i  = dt.hour
                temp_c     = round(data["hourly"]["temperature_2m"][hour_i], 1)
                weathersit = wmo_to_weathersit(int(data["hourly"]["weathercode"][hour_i]))
                is_live    = True
                endpoint   = "Archive" if target_date <= today else "Forecast"
                source     = f"Open-Meteo {endpoint} - Washington D.C. Live Weather"
        except Exception as exc:
            print(f"[Open-Meteo] fetch failed: {exc}")

    # Climatology fallback
    if temp_c is None or weathersit is None:
        base   = climatology.get(month, 20.0)
        temp_c = round(base + math.sin(dt.day) * 3, 1)
        weathersit = 1
        if season in [3, 4] and math.sin(dt.day) > 0.5: weathersit = 2
        if math.cos(dt.day) > 0.8:                      weathersit = 3
        source  = "D.C. Historical Climatology (Estimated)"
        is_live = False

    return {
        "hr":         dt.hour,
        "season":     season,
        "workingday": workingday,
        "holiday":    1 if is_holiday else 0,
        "temp_c":     temp_c,
        "weathersit": weathersit,
        "location":   "Washington D.C., USA",
        "source":     source,
        "is_live":    is_live,
    }

@app.get("/")
def health():
    return {"status": "healthy", "message": "ML FastAPI Backend is Operational."}
