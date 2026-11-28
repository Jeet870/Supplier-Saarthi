from datetime import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app import db
from app.auth import current_shop_id, current_user, require_login
from app.models import Purchase

router = APIRouter()

ACTIVITY_TEMPLATES = {
    "RECORD_CREATED": "{naam} ne {supplier} ka {type} record save kiya",
    "RECORD_STATUS_CHANGED": "{naam} ne record #{entity_id} status {new_status} kiya",
    "PURCHASE_ADDED": "{naam} ne {supplier} se Rs {total} ki kharidari jodi",
    "EXCEL_EXPORTED": "{naam} ne Excel export kiya",
    "EXCEL_IMPORTED": "{naam} ne Excel import kiya",
    "REGISTER_DOWNLOADED": "{naam} ne register download kiya",
    "LOGIN": "{naam} ne login kiya",
    "SIGNUP": "{naam} ne nayi dukaan banayi",
    "LOGOUT": "{naam} ne logout kiya",
    "PIN_RESET": "{naam} ne PIN reset kiya",
}


def format_activity_sentence(item: Dict[str, Any], user_map: Dict[int, str]) -> str:
    """Format an activity log entry into a user-friendly Hinglish sentence."""
    action = item.get("action", "")
    user_id = item.get("user_id")
    naam = user_map.get(user_id) or "Dukaandar"
    detail = item.get("detail") or {}

    supplier = detail.get("supplier") or "Supplier"
    rec_type = detail.get("type") or "delivery"
    new_status = detail.get("status") or ""
    total = detail.get("total") or 0
    entity_id = item.get("entity_id") or ""

    template = ACTIVITY_TEMPLATES.get(action)
    if template:
        try:
            return template.format(
                naam=naam,
                supplier=supplier,
                type=rec_type,
                new_status=new_status,
                total=total,
                entity_id=entity_id,
            )
        except Exception:
            pass
    return f"{naam} ne {action.lower()} kiya"


@router.post("/api/purchases", status_code=status.HTTP_201_CREATED)
def create_purchase(
    purchase: Purchase,
    shop_id: int = Depends(current_shop_id),
    user: Dict[str, Any] = Depends(require_login),
):
    """Save a purchase entry (manual, voice, or Excel)."""
    user_id = user.get("id") if user else None

    # Calculate payment status
    total = float(purchase.total_amount or 0.0)
    paid = float(purchase.paid_amount or 0.0)
    if paid >= total and total > 0:
        pay_status = "PAID"
    elif paid > 0:
        pay_status = "PARTLY_PAID"
    else:
        pay_status = "UNPAID"

    # Find supplier name if not provided
    supplier_name = purchase.supplier_name
    if not supplier_name and purchase.supplier_id:
        try:
            suppliers = db.get_suppliers(shop_id)
            matched = next((s for s in suppliers if s["id"] == purchase.supplier_id), None)
            if matched:
                supplier_name = matched.get("name")
        except Exception:
            pass

    payload = purchase.model_dump()
    payload["supplier_name"] = supplier_name or f"Supplier #{purchase.supplier_id}"
    payload["payment_status"] = pay_status

    try:
        saved = db.save_purchase(shop_id=shop_id, user_id=user_id, data=payload)
        return saved
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": f"Failed to save purchase: {str(e)}"},
        )


@router.get("/api/purchases", response_model=List[Dict[str, Any]])
def list_purchases(
    from_date: Optional[str] = Query(None, alias="from"),
    to_date: Optional[str] = Query(None, alias="to"),
    supplier_id: Optional[int] = Query(None),
    shop_id: int = Depends(current_shop_id),
):
    """Get purchases for this shop, newest first (limit 500)."""
    try:
        return db.get_purchases(
            shop_id=shop_id,
            date_from=from_date,
            date_to=to_date,
            supplier_id=supplier_id,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch purchases: {str(e)}"},
        )


@router.get("/api/activity")
def list_activity(
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    shop_id: int = Depends(current_shop_id),
):
    """Get recent activity audit trail with Hinglish sentences."""
    try:
        rows = db.get_activity(shop_id=shop_id, limit=limit, offset=offset)
        # In-memory user names map if needed, otherwise Dukaandar
        user_map: Dict[int, str] = {}
        result = []
        for r in rows:
            sentence = format_activity_sentence(r, user_map)
            created_at_raw = r.get("created_at") or ""
            time_str = ""
            if created_at_raw:
                try:
                    dt = datetime.fromisoformat(created_at_raw.replace("Z", "+00:00"))
                    time_str = dt.strftime("%d %b, %I:%M %p")
                except Exception:
                    time_str = str(created_at_raw)
            result.append(
                {
                    "id": r.get("id"),
                    "action": r.get("action"),
                    "entity_type": r.get("entity_type"),
                    "entity_id": r.get("entity_id"),
                    "sentence": sentence,
                    "time_str": time_str,
                    "created_at": created_at_raw,
                }
            )
        return result
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch activity: {str(e)}"},
        )
