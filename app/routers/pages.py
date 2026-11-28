import os
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from app.auth import current_shop_id, current_user

public_router = APIRouter()
router = APIRouter()

templates = Jinja2Templates(directory="app/templates")
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


def _is_demo_fallback_enabled() -> bool:
    return os.getenv("DEMO_FALLBACK", "0") == "1"


FALLBACK_SUPPLIERS = [
    {"id": 1, "name": "Sharma Distributors", "aliases": ["sharma", "sharma ji"]},
    {"id": 2, "name": "Gupta Wholesale", "aliases": ["gupta", "gupta ji"]},
    {"id": 3, "name": "Balaji Traders", "aliases": ["balaji", "balaji ji"]},
    {"id": 4, "name": "Kumar Provisions", "aliases": ["kumar", "kumar ji"]},
]

FALLBACK_PENDING = [
    {
        "id": 1,
        "record_type": "DELIVERY_DISCREPANCY",
        "supplier_id": 1,
        "supplier_name": "Sharma Distributors",
        "event_date": "2026-11-19",
        "status": "OPEN",
        "issue": "MISSING_QTY",
        "detail": "Maggi Noodles 70g - 1 carton kam",
    },
    {
        "id": 2,
        "record_type": "DELIVERY_DISCREPANCY",
        "supplier_id": 2,
        "supplier_name": "Gupta Wholesale",
        "event_date": "2026-11-15",
        "status": "DISPUTED",
        "issue": "WRONG_SKU",
        "detail": "Tata Salt ki jagah dusra namak bhej diya",
    },
    {
        "id": 3,
        "record_type": "SUPPLIER_PROMISE",
        "supplier_id": 4,
        "supplier_name": "Kumar Provisions",
        "event_date": "2026-11-13",
        "status": "OPEN",
        "issue": "CREDIT_NOTE",
        "detail": "Rs 500 ka credit note dene ka wada",
    },
]


def _get_suppliers_safe(shop_id: int = 1) -> List[Dict[str, Any]]:
    try:
        from app import db
        suppliers = db.get_suppliers(shop_id)
        if suppliers:
            return suppliers
    except Exception:
        pass
    if _is_demo_fallback_enabled():
        return FALLBACK_SUPPLIERS
    return []


def _get_summary_safe(shop_id: int = 1) -> Dict[str, int]:
    try:
        from app import db
        return db.get_summary_counts(shop_id)
    except Exception:
        pass
    if _is_demo_fallback_enabled():
        return {"open_deliveries": 2, "open_promises": 1}
    return {"open_deliveries": 0, "open_promises": 0}


def _get_timeline_safe(supplier_id: int, shop_id: int = 1) -> List[Dict[str, Any]]:
    try:
        from app import db
        records = db.get_supplier_timeline(shop_id, supplier_id)
        if records:
            return records
    except Exception:
        pass
    if _is_demo_fallback_enabled():
        return [
            {
                "id": 101,
                "record_type": "DELIVERY_DISCREPANCY",
                "supplier_id": supplier_id,
                "status": "OPEN",
                "event_date": "2026-11-19",
                "title": "Maggi Noodles 70g (Short 1 carton)",
                "summary_text": "5 mangaya tha, sirf 4 aaye. 1 carton kam.",
            },
            {
                "id": 102,
                "record_type": "SUPPLIER_PROMISE",
                "supplier_id": supplier_id,
                "status": "OPEN",
                "event_date": "2026-11-14",
                "title": "15 Din Ka Udhaar (Credit Period)",
                "summary_text": "Wada: Next order par 15 din ka udhaar milega.",
            },
        ]
    return []


def _get_pending_safe(shop_id: int = 1) -> List[Dict[str, Any]]:
    try:
        from app import db
        records = db.get_pending_records(shop_id)
        if records:
            return records
    except Exception:
        pass
    if _is_demo_fallback_enabled():
        return FALLBACK_PENDING
    return []


def _get_purchases_safe(shop_id: int = 1) -> List[Dict[str, Any]]:
    try:
        from app import db
        return db.get_purchases(shop_id)
    except Exception:
        return []


def _get_shop_display_name(request: Request) -> str:
    try:
        user = current_user(request)
        if user and user.get("name"):
            return user["name"]
    except Exception:
        pass
    return "Demo Kirana"


# =========================================================================
# PUBLIC ROUTES (Unprotected)
# =========================================================================

@public_router.get("/login")
def login_page(request: Request):
    if request.session.get("user_id"):
        return RedirectResponse(url="/", status_code=303)
    return templates.TemplateResponse(request=request, name="login.html")


@public_router.get("/signup")
def signup_page(request: Request):
    if request.session.get("user_id"):
        return RedirectResponse(url="/", status_code=303)
    return templates.TemplateResponse(request=request, name="signup.html")


@public_router.get("/reset-pin")
def reset_pin_page(request: Request):
    return templates.TemplateResponse(request=request, name="reset_pin.html")


@public_router.get("/sw.js")
def service_worker():
    return FileResponse(STATIC_DIR / "sw.js", media_type="application/javascript")


@public_router.get("/manifest.json")
def pwa_manifest():
    return FileResponse(STATIC_DIR / "manifest.json", media_type="application/manifest+json")


# =========================================================================
# PROTECTED ROUTES (Requires Login)
# =========================================================================

@router.get("/")
def home_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    counts = _get_summary_safe(sid)
    open_del = counts.get("open_deliveries", 0)
    open_prom = counts.get("open_promises", 0)
    total_open = open_del + open_prom
    suppliers = _get_suppliers_safe(sid)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="home.html",
        context={
            "active_page": "home",
            "shop_name": shop_name,
            "open_count": total_open,
            "open_deliveries": open_del,
            "open_promises": open_prom,
            "total_suppliers": len(suppliers),
            "suppliers": suppliers,
        },
    )


@router.get("/delivery")
def delivery_check_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    suppliers = _get_suppliers_safe(sid)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="delivery.html",
        context={
            "active_page": "delivery",
            "shop_name": shop_name,
            "suppliers": suppliers,
        },
    )


@router.get("/promise")
def promise_note_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    suppliers = _get_suppliers_safe(sid)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="promise.html",
        context={
            "active_page": "promise",
            "shop_name": shop_name,
            "suppliers": suppliers,
        },
    )


@router.get("/confirmation")
def confirmation_page(request: Request, shop_id: int = Depends(current_shop_id)):
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="confirmation.html",
        context={
            "active_page": "confirmation",
            "shop_name": shop_name,
        },
    )


@router.get("/suppliers")
def suppliers_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    suppliers = _get_suppliers_safe(sid)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="suppliers.html",
        context={
            "active_page": "suppliers",
            "shop_name": shop_name,
            "suppliers": suppliers,
        },
    )


@router.get("/timeline/{supplier_id}")
def timeline_page(request: Request, supplier_id: int, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    suppliers = _get_suppliers_safe(sid)
    matched = next((s for s in suppliers if s["id"] == supplier_id), None)
    supplier_name = matched["name"] if matched else f"Supplier #{supplier_id}"
    records = _get_timeline_safe(supplier_id, sid)
    sample_wa = f"Supplier Saarthi Hisaab: {supplier_name} - {len(records)} active records."
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="timeline.html",
        context={
            "active_page": "suppliers",
            "shop_name": shop_name,
            "supplier_id": supplier_id,
            "supplier_name": supplier_name,
            "records": records,
            "whatsapp_text": sample_wa,
        },
    )


@router.get("/pending")
def pending_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    records = _get_pending_safe(sid)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="pending.html",
        context={
            "active_page": "pending",
            "shop_name": shop_name,
            "records": records,
        },
    )


@router.get("/setup")
def setup_page(request: Request, shop_id: int = Depends(current_shop_id)):
    if not request.session.get("user_id"):
        return RedirectResponse(url="/login", status_code=303)
    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="setup.html",
        context={"shop_name": shop_name},
    )


@router.get("/history")
def history_page(request: Request, shop_id: int = Depends(current_shop_id)):
    sid = shop_id if isinstance(shop_id, int) else 1
    suppliers = _get_suppliers_safe(sid)
    purchases = _get_purchases_safe(sid)

    today = date.today()
    current_month_prefix = today.strftime("%Y-%m")

    month_total = 0.0
    unpaid_total = 0.0

    for p in purchases:
        p_total = float(p.get("total_amount") or 0.0)
        p_paid = float(p.get("paid_amount") or 0.0)
        p_date = str(p.get("purchase_date") or "")

        if p_date.startswith(current_month_prefix):
            month_total += p_total

        if p.get("payment_status") != "PAID":
            unpaid_total += max(0.0, p_total - p_paid)

    shop_name = _get_shop_display_name(request)
    return templates.TemplateResponse(
        request=request,
        name="history.html",
        context={
            "active_page": "history",
            "shop_name": shop_name,
            "suppliers": suppliers,
            "purchases": purchases,
            "month_total": month_total,
            "unpaid_total": unpaid_total,
            "today_date": today.isoformat(),
        },
    )
