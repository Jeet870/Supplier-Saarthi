from datetime import datetime, timezone, timedelta
from typing import Optional
from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from app import db
from app.auth import (
    cache_user,
    current_user,
    hash_secret,
    normalize_phone,
    verify_secret,
    NeedLogin,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


class SignupRequest(BaseModel):
    shop_name: str
    owner_name: str
    phone: str
    pin: str
    recovery_word: str


class LoginRequest(BaseModel):
    phone: str
    pin: str


class ResetPinRequest(BaseModel):
    phone: str
    recovery_word: str
    new_pin: str


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(body: SignupRequest, request: Request):
    shop_name = (body.shop_name or "").strip()
    owner_name = (body.owner_name or "").strip()
    pin = (body.pin or "").strip()
    recovery = (body.recovery_word or "").strip().lower()

    if not shop_name:
        raise HTTPException(status_code=400, detail={"error": "Dukaan ka naam zaroori hai."})
    if not owner_name:
        raise HTTPException(status_code=400, detail={"error": "Aapka naam zaroori hai."})
    if len(pin) != 4 or not pin.isdigit():
        raise HTTPException(status_code=400, detail={"error": "PIN 4 ank ka hona chahiye."})
    if not recovery:
        raise HTTPException(status_code=400, detail={"error": "Yaad rakhne wala ek shabd zaroori hai."})

    try:
        phone = normalize_phone(body.phone)
    except ValueError as e:
        raise HTTPException(status_code=400, detail={"error": str(e)})

    client = db.get_supabase_client()

    # Check if phone already registered
    existing = client.table("users").select("id").eq("phone", phone).execute()
    if existing.data:
        raise HTTPException(
            status_code=400,
            detail={"error": "Is number se dukaan pehle se bani hai. Login karein."},
        )

    # 1. Create shop
    shop_res = client.table("shops").insert({"name": shop_name}).execute()
    if not shop_res.data:
        raise HTTPException(status_code=500, detail={"error": "Dukaan banane mein samasya aayi."})
    shop_id = shop_res.data[0]["id"]

    # 2. Create user with scrypt-hashed pin and recovery word
    pin_hash = hash_secret(pin)
    rec_hash = hash_secret(recovery)
    user_payload = {
        "shop_id": shop_id,
        "name": owner_name,
        "phone": phone,
        "pin_hash": pin_hash,
        "recovery_hash": rec_hash,
        "failed_attempts": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    user_res = client.table("users").insert(user_payload).execute()
    if not user_res.data:
        raise HTTPException(status_code=500, detail={"error": "User account banane mein samasya aayi."})
    user = user_res.data[0]
    cache_user(user)

    # 3. Copy starter products
    db.copy_starter_products(shop_id)

    # 4. Audit log
    db.log_activity(shop_id, user["id"], "SIGNUP", entity_type="shop", entity_id=shop_id)

    # 5. Session sign-in
    request.session["user_id"] = user["id"]
    return {"ok": True, "next": "/setup"}


@router.post("/login")
def login(body: LoginRequest, request: Request):
    pin = (body.pin or "").strip()
    try:
        phone = normalize_phone(body.phone)
    except ValueError:
        raise HTTPException(status_code=400, detail={"error": "Phone ya PIN galat hai."})

    client = db.get_supabase_client()
    user_res = client.table("users").select("*").eq("phone", phone).execute()
    if not user_res.data:
        raise HTTPException(status_code=400, detail={"error": "Phone ya PIN galat hai."})

    user = user_res.data[0]

    # Check 15-minute lock
    locked_until = user.get("locked_until")
    if locked_until:
        try:
            lock_dt = datetime.fromisoformat(locked_until.replace("Z", "+00:00"))
            if datetime.now(timezone.utc) < lock_dt:
                raise HTTPException(
                    status_code=429,
                    detail={"error": "Bahut baar galat PIN. 15 minute baad dobara koshish karein."},
                )
        except HTTPException:
            raise
        except Exception:
            pass

    # Verify PIN
    if not verify_secret(pin, user.get("pin_hash", "")):
        failed = (user.get("failed_attempts") or 0) + 1
        update_data = {"failed_attempts": failed}
        is_locked = failed >= 5
        if is_locked:
            lock_time = datetime.now(timezone.utc) + timedelta(minutes=15)
            update_data["locked_until"] = lock_time.isoformat()

        client.table("users").update(update_data).eq("id", user["id"]).execute()
        db.log_activity(user["shop_id"], user["id"], "LOGIN_FAILED", entity_type="user", entity_id=user["id"])

        if is_locked:
            raise HTTPException(
                status_code=429,
                detail={"error": "Bahut baar galat PIN. 15 minute baad dobara koshish karein."},
            )
        raise HTTPException(status_code=400, detail={"error": "Phone ya PIN galat hai."})

    # Success: reset attempts
    client.table("users").update({
        "failed_attempts": 0,
        "locked_until": None,
        "last_login_at": datetime.now(timezone.utc).isoformat(),
    }).eq("id", user["id"]).execute()

    cache_user(user)
    db.log_activity(user["shop_id"], user["id"], "LOGIN", entity_type="user", entity_id=user["id"])
    request.session["user_id"] = user["id"]
    return {"ok": True, "next": "/"}


@router.post("/logout")
def logout(request: Request):
    user_id = request.session.get("user_id")
    if user_id:
        try:
            user = current_user(request)
            db.log_activity(user["shop_id"], user["id"], "LOGOUT", entity_type="user", entity_id=user["id"])
        except Exception:
            pass
    request.session.clear()
    return {"ok": True}


@router.post("/reset-pin")
def reset_pin(body: ResetPinRequest):
    new_pin = (body.new_pin or "").strip()
    recovery = (body.recovery_word or "").strip().lower()
    if len(new_pin) != 4 or not new_pin.isdigit():
        raise HTTPException(status_code=400, detail={"error": "PIN 4 ank ka hona chahiye."})

    try:
        phone = normalize_phone(body.phone)
    except ValueError:
        raise HTTPException(status_code=400, detail={"error": "Phone ya yaad rakhne wala shabd galat hai."})

    client = db.get_supabase_client()
    user_res = client.table("users").select("*").eq("phone", phone).execute()
    if not user_res.data:
        raise HTTPException(status_code=400, detail={"error": "Phone ya yaad rakhne wala shabd galat hai."})

    user = user_res.data[0]
    if not verify_secret(recovery, user.get("recovery_hash", "")):
        raise HTTPException(status_code=400, detail={"error": "Phone ya yaad rakhne wala shabd galat hai."})

    # Update PIN
    new_hash = hash_secret(new_pin)
    client.table("users").update({
        "pin_hash": new_hash,
        "failed_attempts": 0,
        "locked_until": None,
    }).eq("id", user["id"]).execute()

    db.log_activity(user["shop_id"], user["id"], "PIN_RESET", entity_type="user", entity_id=user["id"])
    return {"ok": True, "message": "PIN badal gaya. Naye PIN se login karein."}


@router.get("/me")
def get_me(request: Request):
    try:
        user = current_user(request)
    except NeedLogin:
        raise HTTPException(status_code=401, detail={"error": "Pehle login karein."})

    client = db.get_supabase_client()
    shop_name = "Dukaan"
    try:
        s_res = client.table("shops").select("name").eq("id", user["shop_id"]).execute()
        if s_res.data:
            shop_name = s_res.data[0]["name"]
    except Exception:
        pass

    return {
        "id": user["id"],
        "name": user["name"],
        "shop_id": user["shop_id"],
        "shop_name": shop_name,
    }
