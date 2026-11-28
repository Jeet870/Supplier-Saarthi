from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel

from app import db
from app.auth import current_shop_id
from app.models import Record

router = APIRouter()


class StatusUpdate(BaseModel):
    status: str


class SupplierCreate(BaseModel):
    name: str
    aliases: Optional[List[str]] = []


@router.get("/api/suppliers", response_model=List[Dict[str, Any]])
def list_suppliers(shop_id: int = Depends(current_shop_id)):
    try:
        return db.get_suppliers(shop_id)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch suppliers: {str(e)}"},
        )


@router.post("/api/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(body: SupplierCreate, shop_id: int = Depends(current_shop_id)):
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": "Supplier name cannot be empty."},
        )
    try:
        return db.add_supplier(shop_id, name, body.aliases)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": f"Failed to add supplier: {str(e)}"},
        )


@router.get("/api/products", response_model=List[Dict[str, Any]])
def list_products(shop_id: int = Depends(current_shop_id)):
    try:
        return db.get_products(shop_id)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch products: {str(e)}"},
        )


@router.post("/api/records", status_code=status.HTTP_201_CREATED)
def create_record(record: Record, shop_id: int = Depends(current_shop_id)):
    """Save a confirmed delivery discrepancy or supplier promise."""
    if not record.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": "Only confirmed records can be saved. Please confirm before saving."},
        )
    try:
        data = record.model_dump()
        saved = db.save_record(shop_id, data)
        # Log activity
        db.log_activity(
            shop_id=shop_id,
            user_id=None,
            action="RECORD_CREATED",
            entity_type="record",
            entity_id=saved.get("id"),
            detail={"supplier": saved.get("supplier_name"), "type": saved.get("record_type")},
        )
        return saved
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": f"Failed to save record: {str(e)}"},
        )


@router.get("/api/timeline/{supplier_id}")
def supplier_timeline(supplier_id: int, shop_id: int = Depends(current_shop_id)):
    """Get all records for a supplier, newest first."""
    try:
        return db.get_supplier_timeline(shop_id, supplier_id)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch timeline: {str(e)}"},
        )


@router.get("/api/pending")
def list_pending(
    supplier_id: Optional[int] = Query(None, description="Filter by supplier ID"),
    record_type: Optional[str] = Query(None, description="Filter by record type"),
    shop_id: int = Depends(current_shop_id),
):
    """Get open/pending records across suppliers for this shop."""
    try:
        return db.get_pending_records(shop_id, supplier_id=supplier_id, record_type=record_type)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch pending records: {str(e)}"},
        )


@router.patch("/api/records/{record_id}/status")
def update_status(record_id: int, body: StatusUpdate, shop_id: int = Depends(current_shop_id)):
    """Update status of a record (e.g. RESOLVED, FULFILLED)."""
    try:
        updated = db.update_record_status(shop_id, record_id, body.status)
        db.log_activity(
            shop_id=shop_id,
            user_id=None,
            action="RECORD_STATUS_CHANGED",
            entity_type="record",
            entity_id=record_id,
            detail={"status": body.status},
        )
        return updated
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": f"Failed to update status: {str(e)}"},
        )


@router.get("/api/summary")
def get_summary(shop_id: int = Depends(current_shop_id)):
    """Get counts of open deliveries and open promises for the Home dashboard."""
    try:
        return db.get_summary_counts(shop_id)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to fetch summary: {str(e)}"},
        )


@router.post("/api/photos")
async def upload_photo(file: UploadFile = File(...), shop_id: int = Depends(current_shop_id)):
    """Upload an evidence photo to Supabase storage and return its public URL."""
    try:
        content = await file.read()
        url = db.upload_photo(
            shop_id=shop_id,
            file_bytes=content,
            filename=file.filename or "photo.jpg",
            content_type=file.content_type or "image/jpeg",
        )
        return {"url": url}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"error": f"Failed to upload photo: {str(e)}"},
        )


@router.post("/api/demo/reset")
def demo_reset(shop_id: int = Depends(current_shop_id)):
    """Reset database records for this shop to the 7 canonical demo story rows (Task 4B-2)."""
    try:
        count = db.reset_demo_data(shop_id)
        return {"ok": True, "count": count}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": f"Failed to reset demo data: {str(e)}"},
        )
