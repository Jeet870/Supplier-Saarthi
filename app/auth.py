"""Authentication and identity helpers for Supplier Saarthi.

Phone (10 digits) + 4-digit PIN authentication with scrypt hashing.
No SMS or email dependencies.
"""
import hashlib
import hmac
import re
import secrets
from typing import Any, Dict, Optional
from fastapi import Request


class NeedLogin(Exception):
    """Raised when an unauthenticated request requires an active shop session."""
    pass


def normalize_phone(text: str) -> str:
    """Normalize Indian mobile number to 10 digits starting with 6, 7, 8, or 9."""
    digits = re.sub(r"\D", "", str(text or ""))
    if len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    elif len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise ValueError("Phone number 10 ank ka hona chahiye (shuruat 6, 7, 8, ya 9 se).")
    return digits


def hash_secret(secret: str) -> str:
    """Hash password/PIN/recovery word with scrypt and a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(str(secret).strip().encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"{salt.hex()}${key.hex()}"


def verify_secret(secret: str, stored: str) -> bool:
    """Verify secret against stored salt_hex$key_hex."""
    if not stored or "$" not in stored:
        return False
    try:
        salt_hex, key_hex = stored.split("$", 1)
        salt = bytes.fromhex(salt_hex)
        key = hashlib.scrypt(str(secret).strip().encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(key.hex(), key_hex)
    except Exception:
        return False


_user_cache: Dict[int, Dict[str, Any]] = {}


def cache_user(user: Dict[str, Any]) -> None:
    if user and user.get("id"):
        _user_cache[user["id"]] = user


def get_user_by_id(user_id: int) -> Optional[Dict[str, Any]]:
    if user_id in _user_cache:
        return _user_cache[user_id]
    try:
        from app.db import get_supabase_client
        client = get_supabase_client()
        resp = client.table("users").select("id, shop_id, name, phone").eq("id", user_id).execute()
        if resp.data:
            user = resp.data[0]
            _user_cache[user_id] = user
            return user
    except Exception:
        pass
    return None


def current_user(request: Request) -> Dict[str, Any]:
    """Return the currently authenticated user or raise NeedLogin."""
    user_id = request.session.get("user_id")
    if user_id:
        user = get_user_by_id(user_id)
        if user:
            return user
    raise NeedLogin("Pehle login karein.")


def current_shop_id(request: Request) -> int:
    """Return logged-in shop_id or default to 1 for unauthenticated/test environments."""
    try:
        return current_user(request)["shop_id"]
    except NeedLogin:
        return 1


def require_login(request: Request) -> Dict[str, Any]:
    """Dependency guard: enforces that user is logged in."""
    return current_user(request)
