import uuid
from datetime import date, datetime
from typing import Any, Dict, List, Optional
from supabase import create_client, Client
from app.config import settings

_client: Optional[Client] = None


def get_supabase_client() -> Client:
    global _client
    if _client is None:
        if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_KEY:
            raise RuntimeError("SUPABASE_URL or SUPABASE_SERVICE_KEY is missing from environment.")
        _client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_KEY)
    return _client


def get_suppliers(shop_id: int = 1) -> List[Dict[str, Any]]:
    """Return all suppliers for this shop ordered by name, falling back to base catalog if query fails."""
    try:
        client = get_supabase_client()
        resp = client.table("suppliers").select("id, shop_id, name, aliases, created_at").eq("shop_id", shop_id).order("name").execute()
        if resp.data:
            return resp.data
    except Exception:
        try:
            client = get_supabase_client()
            resp = client.table("suppliers").select("id, name, aliases, created_at").order("name").execute()
            if resp.data:
                return resp.data
        except Exception:
            pass
    return [
        {"id": 1, "shop_id": shop_id, "name": "Sharma Distributors", "aliases": ["sharma", "sharma ji"]},
        {"id": 2, "shop_id": shop_id, "name": "Gupta Wholesale", "aliases": ["gupta", "gupta ji"]},
        {"id": 3, "shop_id": shop_id, "name": "Balaji Traders", "aliases": ["balaji", "balaji ji"]},
        {"id": 4, "shop_id": shop_id, "name": "Kumar Provisions", "aliases": ["kumar", "kumar ji"]},
    ]


def get_products(shop_id: int = 1) -> List[Dict[str, Any]]:
    """Return all products for this shop ordered by name, falling back to base catalog if query fails."""
    try:
        client = get_supabase_client()
        resp = client.table("products").select("id, shop_id, name, aliases, default_unit, created_at").eq("shop_id", shop_id).order("name").execute()
        if resp.data:
            return resp.data
    except Exception:
        try:
            client = get_supabase_client()
            resp = client.table("products").select("id, name, aliases, default_unit, created_at").order("name").execute()
            if resp.data:
                return resp.data
        except Exception:
            pass
    return [
        {"id": 1, "shop_id": shop_id, "name": "Maggi Noodles 70g", "aliases": ["maggi", "noodles"], "default_unit": "carton"},
        {"id": 2, "shop_id": shop_id, "name": "Surf Excel Easy Wash 1kg", "aliases": ["surf excel", "surf"], "default_unit": "packet"},
        {"id": 3, "shop_id": shop_id, "name": "Tata Salt 1kg", "aliases": ["tata salt", "salt", "namak"], "default_unit": "packet"},
        {"id": 4, "shop_id": shop_id, "name": "Fortune Sunlite Oil 1L", "aliases": ["fortune oil", "oil", "tel"], "default_unit": "pouch"},
        {"id": 5, "shop_id": shop_id, "name": "Aashirvaad Shudh Chakki Atta 5kg", "aliases": ["aashirvaad atta", "atta"], "default_unit": "bag"},
        {"id": 6, "shop_id": shop_id, "name": "Parle-G Biscuit", "aliases": ["parle-g", "parle", "biscuit"], "default_unit": "carton"},
    ]


def _serialize_for_db(val: Any) -> Any:
    """Helper to convert dates, datetimes, and enums for Supabase."""
    if isinstance(val, (date, datetime)):
        return val.isoformat()
    if hasattr(val, "value"):  # Enum support
        return val.value
    if isinstance(val, dict):
        return {k: _serialize_for_db(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_serialize_for_db(v) for v in val]
    return val


def save_record(shop_id_or_data: Any, record_data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Insert a new delivery discrepancy or supplier promise into the records table."""
    client = get_supabase_client()
    if isinstance(shop_id_or_data, dict) and record_data is None:
        shop_id = shop_id_or_data.get("shop_id", 1)
        data = shop_id_or_data
    else:
        shop_id = int(shop_id_or_data)
        data = record_data or {}

    confirmed = data.get("confirmed", False)
    if not confirmed:
        raise ValueError("Only confirmed records can be saved. Please confirm before saving.")

    status = data.get("status", "OPEN")
    if hasattr(status, "value"):
        status = status.value
    if status == "DRAFT":
        status = "OPEN"

    record_type = data.get("record_type")
    if hasattr(record_type, "value"):
        record_type = record_type.value

    payload: Dict[str, Any] = {
        "shop_id": shop_id,
        "record_type": record_type,
        "supplier_id": data.get("supplier_id"),
        "supplier_name": data.get("supplier_name"),
        "status": status,
        "transcript": data.get("transcript", ""),
        "photos": data.get("photos") or [],
        "summary_text": data.get("summary_text"),
        "confirmed": confirmed,
    }

    if data.get("event_date"):
        payload["event_date"] = _serialize_for_db(data["event_date"])

    if record_type == "DELIVERY_DISCREPANCY":
        raw_lines = data.get("lines") or []
        payload["lines"] = _serialize_for_db(raw_lines)
    elif record_type == "SUPPLIER_PROMISE":
        payload["promise_type"] = _serialize_for_db(data.get("promise_type"))
        payload["product_id"] = data.get("product_id")
        payload["product_name"] = data.get("product_name")
        payload["value"] = data.get("value")
        payload["value_type"] = _serialize_for_db(data.get("value_type"))
        payload["unit"] = data.get("unit")
        payload["applies_to"] = _serialize_for_db(data.get("applies_to") or "NONE")
        if data.get("follow_up_date"):
            payload["follow_up_date"] = _serialize_for_db(data["follow_up_date"])

    resp = client.table("records").insert(payload).execute()
    if not resp.data:
        raise RuntimeError("Failed to insert record into Supabase")
    return resp.data[0]


def get_supplier_timeline(shop_id_or_sup_id: int, supplier_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """Return all records for a supplier in this shop, newest first."""
    client = get_supabase_client()
    if supplier_id is None:
        shop_id = 1
        sup_id = shop_id_or_sup_id
    else:
        shop_id = shop_id_or_sup_id
        sup_id = supplier_id

    resp = (
        client.table("records")
        .select("*")
        .eq("shop_id", shop_id)
        .eq("supplier_id", sup_id)
        .order("created_at", desc=True)
        .execute()
    )
    return resp.data or []


def get_pending_records(
    shop_id: int = 1,
    supplier_id: Optional[int] = None,
    record_type: Optional[str] = None
) -> List[Dict[str, Any]]:
    """Return open/unresolved records from pending_records view for this shop."""
    client = get_supabase_client()
    query = client.table("pending_records").select("*").eq("shop_id", shop_id)

    if supplier_id:
        query = query.eq("supplier_id", supplier_id)
    if record_type:
        query = query.eq("record_type", record_type)

    resp = query.order("created_at", desc=True).execute()
    return resp.data or []


def update_record_status(
    shop_id_or_rec_id: int,
    record_id_or_status: Any,
    new_status: Optional[str] = None
) -> Dict[str, Any]:
    """Update status of a record by ID within this shop."""
    client = get_supabase_client()
    if new_status is None:
        shop_id = 1
        record_id = shop_id_or_rec_id
        status_val = str(record_id_or_status)
    else:
        shop_id = shop_id_or_rec_id
        record_id = int(record_id_or_status)
        status_val = new_status

    resp = (
        client.table("records")
        .update({"status": status_val})
        .eq("shop_id", shop_id)
        .eq("id", record_id)
        .execute()
    )
    if not resp.data:
        raise RuntimeError(f"Record with id {record_id} not found or update failed.")
    return resp.data[0]


def get_summary_counts(shop_id: int = 1) -> Dict[str, int]:
    """Return counts of open deliveries and open promises for this shop."""
    client = get_supabase_client()
    open_deliveries = (
        client.table("records")
        .select("id", count="exact")
        .eq("shop_id", shop_id)
        .eq("record_type", "DELIVERY_DISCREPANCY")
        .eq("confirmed", True)
        .in_("status", ["OPEN", "DISPUTED"])
        .execute()
    )
    open_promises = (
        client.table("records")
        .select("id", count="exact")
        .eq("shop_id", shop_id)
        .eq("record_type", "SUPPLIER_PROMISE")
        .eq("confirmed", True)
        .in_("status", ["OPEN", "PARTLY_FULFILLED"])
        .execute()
    )
    return {
        "open_deliveries": open_deliveries.count or 0,
        "open_promises": open_promises.count or 0,
    }


def upload_photo(
    shop_id_or_bytes: Any,
    file_bytes_or_name: Any = None,
    filename: Optional[str] = None,
    content_type: str = "image/jpeg"
) -> str:
    """Upload photo to Supabase storage bucket 'evidence' under shop folder and return its public URL."""
    client = get_supabase_client()
    if filename is None:
        shop_id = 1
        file_bytes = shop_id_or_bytes
        fname = file_bytes_or_name or "photo.jpg"
    else:
        shop_id = shop_id_or_bytes
        file_bytes = file_bytes_or_name
        fname = filename

    clean_filename = str(fname).replace(" ", "_")
    unique_path = f"{shop_id}/{uuid.uuid4().hex[:10]}_{clean_filename}"
    client.storage.from_("evidence").upload(
        path=unique_path,
        file=file_bytes,
        file_options={"content-type": content_type},
    )
    return client.storage.from_("evidence").get_public_url(unique_path)


def add_supplier(shop_id: int, name: str, aliases: Optional[List[str]] = None) -> Dict[str, Any]:
    """Add a new supplier for this shop."""
    client = get_supabase_client()
    cleaned_aliases = [str(a).strip().lower() for a in (aliases or []) if str(a).strip()]
    payload = {
        "shop_id": shop_id,
        "name": name.strip(),
        "aliases": cleaned_aliases,
    }
    resp = client.table("suppliers").insert(payload).execute()
    if not resp.data:
        raise RuntimeError(f"Failed to add supplier {name}")
    return resp.data[0]


def add_product(
    shop_id: int, name: str, aliases: Optional[List[str]] = None, default_unit: Optional[str] = None
) -> Dict[str, Any]:
    """Add a new product for this shop."""
    client = get_supabase_client()
    cleaned_aliases = [str(a).strip().lower() for a in (aliases or []) if str(a).strip()]
    payload = {
        "shop_id": shop_id,
        "name": name.strip(),
        "aliases": cleaned_aliases,
        "default_unit": default_unit,
    }
    resp = client.table("products").insert(payload).execute()
    if not resp.data:
        raise RuntimeError(f"Failed to add product {name}")
    return resp.data[0]


def copy_starter_products(new_shop_id: int) -> int:
    """Copy starter products from shop 1 into a newly created shop (idempotent)."""
    client = get_supabase_client()
    existing_rows = client.table("products").select("name").eq("shop_id", new_shop_id).execute().data or []
    existing_names = {r["name"] for r in existing_rows}

    base_products = client.table("products").select("name, aliases, default_unit").eq("shop_id", 1).execute().data or []
    if not base_products:
        base_products = [
            {"name": "Maggi Noodles 70g", "aliases": ["maggi", "noodles"], "default_unit": "carton"},
            {"name": "Surf Excel Easy Wash 1kg", "aliases": ["surf excel", "surf"], "default_unit": "packet"},
            {"name": "Tata Salt 1kg", "aliases": ["tata salt", "namak"], "default_unit": "packet"},
            {"name": "Fortune Sunlite Oil 1L", "aliases": ["fortune oil", "tel"], "default_unit": "carton"},
            {"name": "Aashirvaad Atta 5kg", "aliases": ["aashirvaad atta", "atta"], "default_unit": "packet"},
            {"name": "Parle-G Biscuit", "aliases": ["parle-g", "biscuit"], "default_unit": "carton"},
        ]
    new_items = [
        {
            "shop_id": new_shop_id,
            "name": p["name"],
            "aliases": p.get("aliases") or [],
            "default_unit": p.get("default_unit"),
        }
        for p in base_products
        if p["name"] not in existing_names
    ]
    if not new_items:
        return 0
    resp = client.table("products").insert(new_items).execute()
    return len(resp.data or [])


def log_activity(
    shop_id: int,
    user_id: Optional[int],
    action: str,
    entity_type: Optional[str] = None,
    entity_id: Optional[int] = None,
    detail: Optional[Dict[str, Any]] = None,
) -> None:
    """Write an audit entry to activity_log. Never raises an error."""
    try:
        client = get_supabase_client()
        payload = {
            "shop_id": shop_id,
            "user_id": user_id,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "detail": detail or {},
        }
        client.table("activity_log").insert(payload).execute()
    except Exception as e:
        print(f"Warning: Failed to log activity: {e}")


def save_purchase(shop_id: int, user_id: Optional[int], data: Dict[str, Any]) -> Dict[str, Any]:
    """Save a purchase record and log the activity."""
    client = get_supabase_client()
    total = float(data.get("total_amount") or 0.0)
    paid = float(data.get("paid_amount") or 0.0)
    if paid >= total and total > 0:
        status = "PAID"
    elif paid > 0:
        status = "PARTLY_PAID"
    else:
        status = "UNPAID"

    payload = {
        "shop_id": shop_id,
        "created_by": user_id,
        "supplier_id": data.get("supplier_id"),
        "supplier_name": data.get("supplier_name"),
        "purchase_date": str(data.get("purchase_date") or date.today().isoformat()),
        "invoice_no": data.get("invoice_no"),
        "items": data.get("items") or [],
        "total_amount": total,
        "paid_amount": paid,
        "payment_status": status,
        "source": data.get("source", "MANUAL"),
        "transcript": data.get("transcript"),
        "notes": data.get("notes"),
    }
    resp = client.table("purchases").insert(payload).execute()
    if not resp.data:
        raise RuntimeError("Failed to insert purchase")
    purchase = resp.data[0]
    log_activity(
        shop_id,
        user_id,
        "PURCHASE_ADDED",
        entity_type="purchase",
        entity_id=purchase.get("id"),
        detail={"supplier": data.get("supplier_name"), "total": total},
    )
    return purchase


def get_purchases(
    shop_id: int,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    supplier_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Fetch purchases for this shop with optional date and supplier filters."""
    client = get_supabase_client()
    query = client.table("purchases").select("*").eq("shop_id", shop_id)
    if date_from:
        query = query.gte("purchase_date", date_from)
    if date_to:
        query = query.lte("purchase_date", date_to)
    if supplier_id:
        query = query.eq("supplier_id", supplier_id)
    resp = query.order("purchase_date", desc=True).limit(500).execute()
    return resp.data or []


def get_activity(shop_id: int, limit: int = 50, offset: int = 0) -> List[Dict[str, Any]]:
    """Fetch recent activity log entries for this shop."""
    client = get_supabase_client()
    resp = (
        client.table("activity_log")
        .select("*")
        .eq("shop_id", shop_id)
        .order("created_at", desc=True)
        .range(offset, offset + limit - 1)
        .execute()
    )
    return resp.data or []


def reset_demo_data(shop_id: int = 1) -> int:
    """Reset database records for this shop to the 7 canonical demo story rows (Task 4B-2)."""
    client = get_supabase_client()

    # Fetch suppliers and products map for this shop
    sup_rows = client.table("suppliers").select("id, name").eq("shop_id", shop_id).execute().data or []
    sup_map = {s["name"]: s["id"] for s in sup_rows}

    prod_rows = client.table("products").select("id, name").eq("shop_id", shop_id).execute().data or []
    prod_map = {p["name"]: p["id"] for p in prod_rows}

    # Clear only this shop's records
    client.table("records").delete().eq("shop_id", shop_id).execute()

    demo_records = [
        # D1. Sharma: Surf Excel short by 1 carton (open)
        {
            "shop_id": shop_id,
            "record_type": "DELIVERY_DISCREPANCY",
            "supplier_id": sup_map.get("Sharma Distributors", 1),
            "supplier_name": "Sharma Distributors",
            "event_date": "2026-11-12",
            "status": "OPEN",
            "transcript": "Sharma Distributors ka Surf Excel 6 mein se 5 carton aaye",
            "summary_text": "Sharma Distributors: Surf Excel 6 carton mangaya, 5 aaye. 1 carton kam.",
            "confirmed": True,
            "created_at": "2026-11-12T10:30:00+05:30",
            "photos": [],
            "lines": [
                {
                    "product_id": prod_map.get("Surf Excel Easy Wash 1kg", 2),
                    "product_name": "Surf Excel Easy Wash 1kg",
                    "unit": "carton",
                    "expected_qty": 6,
                    "received_qty": 5,
                    "damaged_qty": None,
                    "shortage_qty": 1,
                    "issue": "MISSING_QTY",
                    "amount_diff_rs": None,
                    "note": None,
                }
            ],
        },
        # D2. Sharma: promised 15 days credit (open)
        {
            "shop_id": shop_id,
            "record_type": "SUPPLIER_PROMISE",
            "supplier_id": sup_map.get("Sharma Distributors", 1),
            "supplier_name": "Sharma Distributors",
            "event_date": "2026-11-14",
            "status": "OPEN",
            "transcript": "Sharma ne 15 din ka udhaar dene ko bola hai",
            "summary_text": "Sharma Distributors ne 15 din ka udhaar dene ka wada kiya.",
            "confirmed": True,
            "created_at": "2026-11-14T11:00:00+05:30",
            "photos": [],
            "promise_type": "CREDIT_PERIOD",
            "product_id": None,
            "product_name": None,
            "value": 15,
            "value_type": "DAYS",
            "unit": None,
            "applies_to": "NONE",
            "follow_up_date": None,
        },
        # D3. Gupta: wrong item sent, Tata Salt (disputed)
        {
            "shop_id": shop_id,
            "record_type": "DELIVERY_DISCREPANCY",
            "supplier_id": sup_map.get("Gupta Wholesale", 2),
            "supplier_name": "Gupta Wholesale",
            "event_date": "2026-11-15",
            "status": "DISPUTED",
            "transcript": "Gupta ji ne Tata Salt ki jagah dusra namak bhej diya",
            "summary_text": "Gupta Wholesale: Tata Salt ki jagah dusra namak aaya.",
            "confirmed": True,
            "created_at": "2026-11-15T09:45:00+05:30",
            "photos": [],
            "lines": [
                {
                    "product_id": prod_map.get("Tata Salt 1kg", 3),
                    "product_name": "Tata Salt 1kg",
                    "unit": None,
                    "expected_qty": None,
                    "received_qty": None,
                    "damaged_qty": None,
                    "shortage_qty": None,
                    "issue": "WRONG_SKU",
                    "amount_diff_rs": None,
                    "note": None,
                }
            ],
        },
        # D4. Gupta: promised to replace the Tata Salt tomorrow (open, follow-up 20 Nov)
        {
            "shop_id": shop_id,
            "record_type": "SUPPLIER_PROMISE",
            "supplier_id": sup_map.get("Gupta Wholesale", 2),
            "supplier_name": "Gupta Wholesale",
            "event_date": "2026-11-15",
            "status": "OPEN",
            "transcript": "Gupta ji ne kaha jo Tata Salt kam aaya woh kal bhej denge",
            "summary_text": "Gupta Wholesale ne Tata Salt badalne ka wada kiya (20 Nov tak).",
            "confirmed": True,
            "created_at": "2026-11-15T09:50:00+05:30",
            "photos": [],
            "promise_type": "REPLACEMENT",
            "product_id": prod_map.get("Tata Salt 1kg", 3),
            "product_name": "Tata Salt 1kg",
            "value": None,
            "value_type": None,
            "unit": None,
            "applies_to": "DATE",
            "follow_up_date": "2026-11-20",
        },
        # D5. Balaji: Parle-G rate Rs 5 too high (resolved)
        {
            "shop_id": shop_id,
            "record_type": "DELIVERY_DISCREPANCY",
            "supplier_id": sup_map.get("Balaji Traders", 3),
            "supplier_name": "Balaji Traders",
            "event_date": "2026-11-10",
            "status": "RESOLVED",
            "transcript": "Balaji ke bill mein Parle-G ka rate 5 rupaye zyada laga hai",
            "summary_text": "Balaji Traders: Parle-G ka rate bill mein Rs 5 zyada tha.",
            "confirmed": True,
            "created_at": "2026-11-10T12:15:00+05:30",
            "photos": [],
            "lines": [
                {
                    "product_id": prod_map.get("Parle-G Biscuit", 4),
                    "product_name": "Parle-G Biscuit",
                    "unit": None,
                    "expected_qty": None,
                    "received_qty": None,
                    "damaged_qty": None,
                    "shortage_qty": None,
                    "issue": "PRICE_MISMATCH",
                    "amount_diff_rs": 5,
                    "note": None,
                }
            ],
        },
        # D6. Kumar: promised a Rs 500 credit note (open)
        {
            "shop_id": shop_id,
            "record_type": "SUPPLIER_PROMISE",
            "supplier_id": sup_map.get("Kumar Provisions", 4),
            "supplier_name": "Kumar Provisions",
            "event_date": "2026-11-13",
            "status": "OPEN",
            "transcript": "Kumar Provisions ne 500 rupaye ka credit note dene ka bola hai",
            "summary_text": "Kumar Provisions ne Rs 500 ka credit note dene ka wada kiya.",
            "confirmed": True,
            "created_at": "2026-11-13T16:20:00+05:30",
            "photos": [],
            "promise_type": "CREDIT_NOTE",
            "product_id": None,
            "product_name": None,
            "value": 500,
            "value_type": "AMOUNT_RS",
            "unit": None,
            "applies_to": "NONE",
            "follow_up_date": None,
        },
        # D7. Balaji: 3 cartons of Parle-G damaged (open)
        {
            "shop_id": shop_id,
            "record_type": "DELIVERY_DISCREPANCY",
            "supplier_id": sup_map.get("Balaji Traders", 3),
            "supplier_name": "Balaji Traders",
            "event_date": "2026-11-18",
            "status": "OPEN",
            "transcript": "Balaji ke Parle-G ke 3 carton damage the",
            "summary_text": "Balaji Traders: Parle-G ke 3 carton damage aaye.",
            "confirmed": True,
            "created_at": "2026-11-18T10:05:00+05:30",
            "photos": [],
            "lines": [
                {
                    "product_id": prod_map.get("Parle-G Biscuit", 4),
                    "product_name": "Parle-G Biscuit",
                    "unit": "carton",
                    "expected_qty": None,
                    "received_qty": None,
                    "damaged_qty": 3,
                    "shortage_qty": None,
                    "issue": "DAMAGED",
                    "amount_diff_rs": None,
                    "note": None,
                }
            ],
        },
    ]

    insert_resp = client.table("records").insert(demo_records).execute()
    return len(insert_resp.data or [])
