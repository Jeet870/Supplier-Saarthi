"""Preload and seed demo shops for Supplier Saarthi (Task 2B-6).

Creates / verifies:
1. Shop 1 (Demo Kirana Store):
   - Owner: Raju Sharma (Phone: 9000000001, PIN: 1234, Recovery: ganesh)
2. Shop 2 (Sharma General Store):
   - Owner: Meena Gupta (Phone: 9000000002, PIN: 5678, Recovery: laxmi)
   - Distinct suppliers: Kisan Agro, Vikas Provisions
   - 3 confirmed records (2 deliveries, 1 promise)

Idempotent: safe to run multiple times without duplicating data.
"""
from datetime import date, timedelta
import os
import sys

# Ensure project root is in sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.auth import hash_secret, normalize_phone
from app.db import copy_starter_products, get_supabase_client


def setup_demo_shops():
    client = get_supabase_client()
    today = date.today().isoformat()
    yesterday = (date.today() - timedelta(days=1)).isoformat()

    print("--- [1/2] Setting up Shop 1: Raju Kirana Store ---")
    # Check or create Shop 1
    resp_shop1 = client.table("shops").select("*").eq("id", 1).execute()
    if resp_shop1.data:
        shop1 = resp_shop1.data[0]
        shop1_id = shop1["id"]
        print(f"Found existing Shop 1 (ID: {shop1_id}, Name: {shop1['name']})")
    else:
        shop1_res = client.table("shops").insert({"name": "Demo Kirana Store"}).execute()
        shop1_id = shop1_res.data[0]["id"]
        print(f"Created Shop 1 (ID: {shop1_id})")

    # Check or create Owner for Shop 1 (Raju Sharma)
    phone1 = normalize_phone("9000000001")
    user1_resp = client.table("users").select("*").eq("phone", phone1).execute()
    if user1_resp.data:
        print(f"Owner Raju Sharma already exists ({phone1})")
    else:
        client.table("users").insert({
            "shop_id": shop1_id,
            "name": "Raju Sharma",
            "phone": phone1,
            "pin_hash": hash_secret("1234"),
            "recovery_hash": hash_secret("ganesh"),
        }).execute()
        print(f"Created Owner Raju Sharma ({phone1}) with PIN 1234")

    # Ensure Shop 1 has starter products
    copy_starter_products(shop1_id)

    print("\n--- [2/2] Setting up Shop 2: Sharma General Store ---")
    phone2 = normalize_phone("9000000002")
    user2_resp = client.table("users").select("*").eq("phone", phone2).execute()

    if user2_resp.data:
        user2 = user2_resp.data[0]
        shop2_id = user2["shop_id"]
        print(f"Owner Meena Gupta already exists (Shop ID: {shop2_id}, Phone: {phone2})")
    else:
        # Create shop 2
        shop2_res = client.table("shops").insert({"name": "Sharma General Store"}).execute()
        shop2_id = shop2_res.data[0]["id"]
        print(f"Created Shop 2 (ID: {shop2_id}, Name: Sharma General Store)")

        # Create user 2
        client.table("users").insert({
            "shop_id": shop2_id,
            "name": "Meena Gupta",
            "phone": phone2,
            "pin_hash": hash_secret("5678"),
            "recovery_hash": hash_secret("laxmi"),
        }).execute()
        print(f"Created Owner Meena Gupta ({phone2}) with PIN 5678")

    # Ensure Shop 2 has starter products
    copy_starter_products(shop2_id)

    # Check or create Shop 2's suppliers
    sup2_resp = client.table("suppliers").select("*").eq("shop_id", shop2_id).execute()
    existing_sups = {s["name"]: s["id"] for s in (sup2_resp.data or [])}

    if "Kisan Agro" not in existing_sups:
        res = client.table("suppliers").insert({
            "shop_id": shop2_id,
            "name": "Kisan Agro",
            "aliases": ["kisan", "kisan agro", "kisan ji"],
        }).execute()
        existing_sups["Kisan Agro"] = res.data[0]["id"]
        print("Added supplier Kisan Agro to Shop 2")

    if "Vikas Provisions" not in existing_sups:
        res = client.table("suppliers").insert({
            "shop_id": shop2_id,
            "name": "Vikas Provisions",
            "aliases": ["vikas", "vikas provisions", "vikas ji"],
        }).execute()
        existing_sups["Vikas Provisions"] = res.data[0]["id"]
        print("Added supplier Vikas Provisions to Shop 2")

    # Check or create 3 confirmed records for Shop 2
    rec2_resp = client.table("records").select("id").eq("shop_id", shop2_id).execute()
    if not rec2_resp.data or len(rec2_resp.data) < 3:
        records_to_insert = [
            {
                "shop_id": shop2_id,
                "record_type": "DELIVERY_DISCREPANCY",
                "supplier_id": existing_sups.get("Kisan Agro"),
                "supplier_name": "Kisan Agro",
                "event_date": today,
                "transcript": "Kisan Agro se Tata Salt 10 packet mangwaya tha, sirf 8 packet aaye, 2 packet kam.",
                "confirmed": True,
                "status": "OPEN",
                "lines": [
                    {
                        "product_name": "Tata Salt 1kg",
                        "unit": "packet",
                        "expected_qty": 10.0,
                        "received_qty": 8.0,
                        "shortage_qty": 2.0,
                        "issue": "MISSING_QTY",
                        "issues": [{"type": "MISSING_QTY", "qty": 2.0, "detail": "2 packet kam", "custom": False}],
                    }
                ],
                "summary_text": "Kisan Agro: Tata Salt 1kg - 2 packet kam. Supporting evidence, not legal proof.",
            },
            {
                "shop_id": shop2_id,
                "record_type": "DELIVERY_DISCREPANCY",
                "supplier_id": existing_sups.get("Vikas Provisions"),
                "supplier_name": "Vikas Provisions",
                "event_date": yesterday,
                "transcript": "Vikas Provisions se Fortune Oil 5 pouch aaye the, 2 pouch phate huye the.",
                "confirmed": True,
                "status": "DISPUTED",
                "lines": [
                    {
                        "product_name": "Fortune Oil 1L",
                        "unit": "pouch",
                        "expected_qty": 5.0,
                        "received_qty": 3.0,
                        "damaged_qty": 2.0,
                        "issue": "DAMAGED",
                        "issues": [{"type": "DAMAGED", "qty": 2.0, "detail": "2 pouch phate huye", "custom": False}],
                    }
                ],
                "summary_text": "Vikas Provisions: Fortune Oil 1L - 2 pouch kharab/phate huye. Supporting evidence, not legal proof.",
            },
            {
                "shop_id": shop2_id,
                "record_type": "SUPPLIER_PROMISE",
                "supplier_id": existing_sups.get("Kisan Agro"),
                "supplier_name": "Kisan Agro",
                "event_date": today,
                "transcript": "Kisan ne bola agle order par Tata Salt par 10 percent discount milega.",
                "confirmed": True,
                "status": "OPEN",
                "promise_type": "DISCOUNT",
                "product_name": "Tata Salt 1kg",
                "value": 10.0,
                "value_type": "PERCENT",
                "applies_to": "NEXT_ORDER",
                "summary_text": "Kisan Agro wada: Tata Salt 1kg par 10% discount agle order par.",
            },
        ]
        client.table("records").insert(records_to_insert).execute()
        print("Added 3 demo records for Shop 2")

    print("\n✅ Demo shops successfully configured!")
    print("Shop 1: Raju Sharma | Phone: 9000000001 | PIN: 1234")
    print("Shop 2: Meena Gupta | Phone: 9000000002 | PIN: 5678")


if __name__ == "__main__":
    setup_demo_shops()
