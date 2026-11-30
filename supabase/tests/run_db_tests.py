#!/usr/bin/env python3
"""
ShopFlow database tests: tenant isolation, role enforcement and the POS /
udhaar RPCs, run against a throwaway PostgreSQL database.

Requires `psql` on PATH and a PostgreSQL 15+ server you can create databases
on. Connection settings come from the usual PG* variables, e.g.

    PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres \
        python3 supabase/tests/run_db_tests.py

The database named by SHOPFLOW_TEST_DB (default: shopflow_test) is dropped
and recreated. Never point this at a real Supabase project.
"""
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MIGRATIONS = HERE.parent / "migrations"
DB = os.environ.get("SHOPFLOW_TEST_DB", "shopflow_test")

OA = "a0000000-0000-0000-0000-000000000001"  # owner, shop A
CA = "a0000000-0000-0000-0000-000000000002"  # cashier, shop A
MA = "a0000000-0000-0000-0000-000000000003"  # manager, shop A
OB = "b0000000-0000-0000-0000-000000000001"  # owner, shop B
ADM = "c0000000-0000-0000-0000-000000000001"  # super admin
LONER = "d0000000-0000-0000-0000-000000000001"  # no shop
SA = "aaaaaaaa-0000-0000-0000-000000000000"
SB = "bbbbbbbb-0000-0000-0000-000000000000"
PA = "aaaa0000-0000-0000-0000-00000000000a"  # product in A, Rs 10,000, stock 10
PB = "bbbb0000-0000-0000-0000-00000000000b"
CUA = "aaaacccc-0000-0000-0000-000000000001"  # customer in A
IMEI = "aaaa1111-0000-0000-0000-000000000001"


def psql(sql, db=DB, stop_on_error=True):
    args = ["psql", "-X", "-q", "-At", "-d", db]
    if stop_on_error:
        args += ["-v", "ON_ERROR_STOP=1"]
    return subprocess.run(args, input=sql, capture_output=True, text=True)


def as_role(role, uid):
    return (
        f"SELECT set_config('request.jwt.claim.sub', '{uid or ''}', false),"
        f" set_config('request.jwt.claim.role', '{role}', false) \\g /dev/null\n"
        f"SET ROLE {role};\n"
    )


def setup():
    r = psql(f'DROP DATABASE IF EXISTS "{DB}";\nCREATE DATABASE "{DB}";', db="postgres")
    if r.returncode:
        sys.exit(f"could not create test database:\n{r.stderr}")
    files = [HERE / "supabase_stub.sql", *sorted(MIGRATIONS.glob("*.sql")), HERE / "fixtures.sql"]
    for f in files:
        r = psql(f.read_text())
        if r.returncode:
            sys.exit(f"FAILED applying {f.name}:\n{r.stderr}")
    print(f"applied {len(files) - 2} migrations + fixtures")


# ---------------------------------------------------------------------------
# 1. Access control: each statement runs in a rolled-back transaction.
#    ALLOWED = it ran and touched at least one row; BLOCKED = error or 0 rows.
# ---------------------------------------------------------------------------
ACCESS_CASES = [
    ("anon cannot change another shop's stock", "anon", None, f"PERFORM increment_product_stock('{SB}','{PB}',100)", "BLOCKED"),
    ("owner A cannot change shop B stock", "authenticated", OA, f"PERFORM decrement_product_stock('{SB}','{PB}',5)", "BLOCKED"),
    ("stock RPCs work for the caller's own shop (used by main's purchase/cancel code)", "authenticated", CA, f"PERFORM increment_product_stock('{SA}','{PA}',5)", "ALLOWED"),
    ("owner A cannot sell into shop B via process_sale (app form)", "authenticated", OA, f"PERFORM process_sale('{SB}','{OA}',NULL,'[{{\"product_id\":\"{PB}\",\"quantity\":1,\"unit_price\":1000000}}]'::jsonb,0,'cash',1000000,NULL,NULL)", "BLOCKED"),
    ("cashier cannot save a payment under the owner's name", "authenticated", CA, f"INSERT INTO payments(shop_id,amount,payment_method,payment_type,created_by) VALUES ('{SA}',100,'cash','udhaar_payment','{OA}')", "BLOCKED"),
    ("cashier can sell in own shop via process_sale (app form)", "authenticated", CA, f"PERFORM process_sale('{SA}','{CA}',NULL,'[{{\"product_id\":\"{PA}\",\"quantity\":1,\"unit_price\":1000000}}]'::jsonb,0,'cash',1000000,NULL,NULL)", "ALLOWED"),
    ("anon cannot call process_sale", "anon", None, "PERFORM process_sale(NULL, '[]'::jsonb)", "BLOCKED"),
    ("shop owner cannot generate platform bills", "authenticated", OA, "PERFORM generate_monthly_shop_subscriptions('2026-12','Dec','2026-12-10')", "BLOCKED"),
    ("super admin can generate platform bills", "authenticated", ADM, "PERFORM generate_monthly_shop_subscriptions('2026-12','Dec','2026-12-10')", "ALLOWED"),
    ("owner A cannot seed shop B categories", "authenticated", OA, f"PERFORM seed_default_expense_categories('{SB}')", "BLOCKED"),
    ("owner A cannot bump shop B invoice counter", "authenticated", OA, f"PERFORM generate_invoice_number('{SB}')", "BLOCKED"),
    ("owner cannot promote staff to super_admin", "authenticated", OA, f"UPDATE shop_users SET role='super_admin' WHERE user_id='{CA}'", "BLOCKED"),
    ("owner cannot insert a super_admin membership", "authenticated", OA, f"INSERT INTO shop_users(shop_id,user_id,role) VALUES ('{SA}','{LONER}','super_admin')", "BLOCKED"),
    ("owner cannot add a second owner", "authenticated", OA, f"INSERT INTO shop_users(shop_id,user_id,role) VALUES ('{SA}','{LONER}','shop_owner')", "BLOCKED"),
    ("owner can add a cashier", "authenticated", OA, f"INSERT INTO shop_users(shop_id,user_id,role) VALUES ('{SA}','{LONER}','cashier')", "ALLOWED"),
    ("owner cannot add another shop's member", "authenticated", OA, f"INSERT INTO shop_users(shop_id,user_id,role) VALUES ('{SA}','{OB}','cashier')", "BLOCKED"),
    ("owner can change cashier to manager", "authenticated", OA, f"UPDATE shop_users SET role='manager' WHERE user_id='{CA}'", "ALLOWED"),
    ("owner cannot modify own membership", "authenticated", OA, f"UPDATE shop_users SET is_active=false WHERE user_id='{OA}'", "BLOCKED"),
    ("manager cannot manage staff", "authenticated", MA, f"UPDATE shop_users SET role='manager' WHERE user_id='{CA}'", "BLOCKED"),
    ("user cannot change profile email", "authenticated", CA, f"UPDATE profiles SET email='victim@x.com' WHERE id='{CA}'", "BLOCKED"),
    ("user can change profile name", "authenticated", CA, f"UPDATE profiles SET full_name='New Name' WHERE id='{CA}'", "ALLOWED"),
    ("cashier cannot add products", "authenticated", CA, f"INSERT INTO products(shop_id,name,sale_price,purchase_price,stock_quantity) VALUES ('{SA}','Fake',1,1,99)", "BLOCKED"),
    ("cashier cannot delete products", "authenticated", CA, f"DELETE FROM products WHERE id='{PA}'", "BLOCKED"),
    ("cashier cannot edit product prices", "authenticated", CA, f"UPDATE products SET sale_price=1 WHERE id='{PA}'", "BLOCKED"),
    # main's udhaar screen writes these rows directly for cashiers
    ("cashier can record an udhaar payment row in own shop", "authenticated", CA, f"INSERT INTO payments(shop_id,amount,payment_method,payment_type,created_by) VALUES ('{SA}',100,'cash','udhaar_payment','{CA}')", "ALLOWED"),
    ("owner B cannot write udhaar into shop A", "authenticated", OB, f"INSERT INTO udhaar_ledger(shop_id,customer_id,type,amount,balance_after) VALUES ('{SA}','{CUA}','debit',100,0)", "BLOCKED"),
    ("cashier can add customers", "authenticated", CA, f"INSERT INTO customers(shop_id,name,phone) VALUES ('{SA}','Walk in','03111111111')", "ALLOWED"),
    ("cashier cannot delete customers", "authenticated", CA, f"DELETE FROM customers WHERE id='{CUA}'", "BLOCKED"),
    ("manager can edit product prices", "authenticated", MA, f"UPDATE products SET sale_price=999 WHERE id='{PA}'", "ALLOWED"),
    ("manager cannot delete products", "authenticated", MA, f"DELETE FROM products WHERE id='{PA}'", "BLOCKED"),
    ("owner A cannot read shop B products", "authenticated", OA, f"PERFORM 1 FROM products WHERE id='{PB}'", "BLOCKED"),
    ("owner A cannot forge shop B audit logs", "authenticated", OA, f"INSERT INTO audit_logs(shop_id,user_id,action,entity_type) VALUES ('{SB}','{OA}','x','y')", "BLOCKED"),
    ("owner can write own shop audit logs", "authenticated", OA, f"INSERT INTO audit_logs(shop_id,user_id,action,entity_type) VALUES ('{SA}','{OA}','x','y')", "ALLOWED"),
    ("owner can update shop contact details", "authenticated", OA, f"UPDATE shops SET name='Shop A2' WHERE id='{SA}'", "ALLOWED"),
    ("owner cannot change shop status/billing", "authenticated", OA, f"UPDATE shops SET status='active', subscription_expires_at=now()+interval '10 years' WHERE id='{SA}'", "BLOCKED"),
    ("manager cannot update shop details", "authenticated", MA, f"UPDATE shops SET name='x' WHERE id='{SA}'", "BLOCKED"),
    ("super admin can change shop status", "authenticated", ADM, f"UPDATE shops SET status='suspended' WHERE id='{SA}'", "ALLOWED"),
    ("owner can look up a profile by email", "authenticated", OA, "PERFORM find_profile_id_by_email('loner@x.com')", "ALLOWED"),
    ("cashier cannot look up profiles by email", "authenticated", CA, "PERFORM find_profile_id_by_email('loner@x.com')", "BLOCKED"),
    ("owner B cannot add credit to shop A customer", "authenticated", OB, f"PERFORM add_udhaar_credit('{CUA}', 500, 'x')", "BLOCKED"),
]


def run_access_cases():
    failures = 0
    for name, role, uid, stmt, expected in ACCESS_CASES:
        sql = (
            "BEGIN;\n" + as_role(role, uid).replace("false)", "true)")
            + f"""DO $t$ DECLARE n int; BEGIN
  {stmt}; GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'RESULT %', CASE WHEN n > 0 THEN 'ALLOWED' ELSE 'BLOCKED (0 rows)' END;
EXCEPTION WHEN others THEN RAISE NOTICE 'RESULT BLOCKED: %', SQLERRM; END $t$;
ROLLBACK;"""
        )
        r = psql(sql, stop_on_error=False)
        lines = [l for l in (r.stderr + r.stdout).splitlines() if "RESULT" in l]
        result = lines[0].split("RESULT ", 1)[1] if lines else "NO RESULT: " + r.stderr.strip()
        ok = result.startswith(expected)
        failures += not ok
        print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"  (expected {expected}, got: {result})"))
    return failures


# ---------------------------------------------------------------------------
# 2. Checkout / cancel / udhaar behaviour. Steps run in order and commit.
#    expect: "ok" or a substring of the expected error message.
# ---------------------------------------------------------------------------
def item(qty, price, imei=None, product=PA):
    imei_part = f',"imei_record_id":"{imei}"' if imei else ""
    return f'{{"product_id":"{product}","quantity":{qty},"unit_price":{price}{imei_part}}}'


SALE_ID = "(SELECT id FROM sales WHERE idempotency_key='key-1')"
FLOW_STEPS = [
    ("cashier: udhaar sale with IMEI", CA,
     f"SELECT process_sale('{CUA}', '[{item(1, 1000000, IMEI)}]', 0, 'cash', 400000, NULL, 'key-1')", "ok"),
    ("cashier: replay with same idempotency key is a no-op", CA,
     f"SELECT process_sale('{CUA}', '[{item(1, 1000000)}]', 0, 'cash', 400000, NULL, 'key-1')", "ok"),
    ("cashier: below list price is refused", CA,
     f"SELECT process_sale(NULL, '[{item(1, 500)}]', 0, 'cash', 500)", "below its listed price"),
    ("cashier: sold IMEI cannot be sold again", CA,
     f"SELECT process_sale(NULL, '[{item(1, 1000000, IMEI)}]', 0, 'cash', 1000000)", "already sold"),
    ("cashier: oversell across duplicate lines is refused", CA,
     f"SELECT process_sale(NULL, '[{item(5, 1000000)},{item(5, 1000000)}]', 0, 'cash', 10000000)", "Insufficient stock"),
    ("cashier: negative quantity is refused", CA,
     f"SELECT process_sale(NULL, '[{item(-3, 1000000)}]', 0, 'cash', 0)", "greater than zero"),
    ("cashier: product from another shop is refused", CA,
     f"SELECT process_sale(NULL, '[{item(1, 1000000, product=PB)}]', 0, 'cash', 1000000)", "do not belong"),
    ("cashier: partial payment without customer is refused", CA,
     f"SELECT process_sale(NULL, '[{item(1, 1000000)}]', 0, 'cash', 100)", "Customer must be selected"),
    ("cashier: cash change is not booked as revenue", CA,
     f"SELECT process_sale(NULL, '[{item(1, 1200000)}]', 0, 'cash', 1500000)", "ok"),
    ("cashier: udhaar overpayment is refused", CA,
     f"SELECT record_udhaar_payment('{CUA}', 700000, 'cash')", "cannot exceed"),
    ("cashier: udhaar payment", CA, f"SELECT record_udhaar_payment('{CUA}', 200000, 'easypaisa')", "ok"),
    ("cashier: manual udhaar credit", CA, f"SELECT add_udhaar_credit('{CUA}', 50000, 'old balance')", "ok"),
    ("cashier: cannot cancel sales", CA, f"SELECT cancel_sale({SALE_ID})", "permission"),
    ("manager: cancel udhaar sale", MA, f"SELECT cancel_sale({SALE_ID})", "ok"),
    ("manager: second cancel is refused", MA, f"SELECT cancel_sale({SALE_ID})", "already been cancelled"),
    ("manager: may sell below list price", MA,
     f"SELECT process_sale(NULL, '[{item(1, 900000)}]', 0, 'cash', 900000)", "ok"),
    ("owner B: cannot cancel shop A sales", OB, f"SELECT cancel_sale({SALE_ID})", "not found"),
]

FLOW_CHECKS = [
    # stock 10 - 1 (sale 1) - 1 (change sale) + 1 (cancel) - 1 (manager sale) = 8
    ("stock reflects sales and the cancellation", f"SELECT stock_quantity FROM products WHERE id='{PA}'", "8"),
    ("cancelled sale returned its IMEI to stock", f"SELECT status FROM imei_records WHERE id='{IMEI}'", "in_stock"),
    ("idempotent replay created no duplicate sale", "SELECT count(*) FROM sales WHERE idempotency_key='key-1'", "1"),
    ("invoice numbers are unique and use the INV- prefix",
     f"SELECT count(DISTINCT invoice_number) || '/' || count(*) || '/' || bool_and(invoice_number LIKE 'INV-%') FROM sales WHERE shop_id='{SA}'",
     "3/3/true"),
    ("cash change: paid amount capped at total",
     f"SELECT amount_paid || '/' || amount_due FROM sales WHERE shop_id='{SA}' AND total_amount = 1200000", "1200000/0"),
    ("udhaar ledger running balance",
     f"SELECT string_agg(type || ':' || amount || '->' || balance_after, ' ' ORDER BY created_at, id) FROM udhaar_ledger WHERE customer_id='{CUA}'",
     "credit:600000->600000 debit:200000->400000 credit:50000->450000 debit:450000->0"),
    ("every sale wrote an audit entry", "SELECT count(*) FROM audit_logs WHERE action='sale_create'", "3"),
    ("sales are recorded under the real signed-in user",
     f"SELECT count(*) FROM sales WHERE shop_id='{SA}' AND created_by NOT IN ('{CA}','{MA}')", "0"),
]


def run_flow():
    r = psql(f"INSERT INTO imei_records(id,shop_id,product_id,imei_number,status) VALUES ('{IMEI}','{SA}','{PA}','356938035643809','in_stock');")
    if r.returncode:
        sys.exit(r.stderr)
    failures = 0
    for name, uid, stmt, expect in FLOW_STEPS:
        r = psql(as_role("authenticated", uid) + stmt + ";")
        if expect == "ok":
            ok = r.returncode == 0
            detail = r.stderr.strip()
        else:
            ok = r.returncode != 0 and expect.lower() in r.stderr.lower()
            detail = r.stderr.strip() or "statement succeeded"
        failures += not ok
        print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"  ({detail})"))
    for name, query, expected in FLOW_CHECKS:
        r = psql(query + ";")
        got = r.stdout.strip()
        ok = got == expected
        failures += not ok
        print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"  (expected {expected!r}, got {got!r} {r.stderr.strip()})"))
    return failures


# ---------------------------------------------------------------------------
# 3. sales_period_summary(): PKT day boundaries and tenant isolation.
#    Bills are inserted directly (as the DB owner) at exact instants.
#    PKT = UTC+5, so 2026-11-14 19:00 UTC is 00:00 PKT on 15 Nov.
# ---------------------------------------------------------------------------
SUMMARY_SETUP = f"""
INSERT INTO sales (shop_id, invoice_number, subtotal, discount, total_amount, amount_paid, amount_due, payment_method, status, created_by, created_at) VALUES
  ('{SA}', 'T-1', 1000, 0, 1000, 1000, 0,   'cash',      'completed', '{OA}', '2026-11-14 18:59:00+00'), -- 14 Nov 23:59 PKT
  ('{SA}', 'T-2', 2000, 0, 2000, 1500, 500, 'cash',      'completed', '{OA}', '2026-11-14 19:01:00+00'), -- 15 Nov 00:01 PKT
  ('{SA}', 'T-3', 3000, 0, 3000, 3000, 0,   'easypaisa', 'completed', '{OA}', '2026-11-15 18:59:00+00'), -- 15 Nov 23:59 PKT
  ('{SA}', 'T-4', 9000, 0, 9000, 9000, 0,   'cash',      'cancelled', '{OA}', '2026-11-15 10:00:00+00'), -- 15 Nov, cancelled
  ('{SB}', 'T-B', 7777, 0, 7777, 7777, 0,   'cash',      'completed', '{OB}', '2026-11-15 10:00:00+00'); -- shop B, 15 Nov
"""
DAY15 = "'2026-11-14 19:00:00+00', '2026-11-15 19:00:00+00'"
SUMMARY_CASES = [
    # name, user, call, expected "bills|cancelled|total|paid|due|cash|online"
    ("15 Nov PKT: excludes 23:59 on the 14th, includes 00:01 and 23:59 on the 15th", OA,
     f"SELECT concat_ws('|', bills, cancelled, total_sales, amount_paid, amount_due, cash_received, online_received) FROM sales_period_summary({DAY15})",
     "2|1|5000|4500|500|1500|3000"),
    ("14 Nov PKT contains only the 23:59 bill", OA,
     "SELECT concat_ws('|', bills, total_sales) FROM sales_period_summary('2026-11-13 19:00:00+00', '2026-11-14 19:00:00+00')", "1|1000"),
    ("shop B owner sees only shop B on the same day", OB,
     f"SELECT concat_ws('|', bills, total_sales) FROM sales_period_summary({DAY15})", "1|7777"),
    ("cashier sees own shop's totals", CA,
     f"SELECT concat_ws('|', bills, total_sales) FROM sales_period_summary({DAY15})", "2|5000"),
    ("user with no shop sees nothing", LONER,
     f"SELECT concat_ws('|', bills, total_sales) FROM sales_period_summary({DAY15})", "0|0"),
]


def run_summary_cases():
    r = psql(SUMMARY_SETUP)
    if r.returncode:
        sys.exit(r.stderr)
    failures = 0
    for name, uid, sql, expected in SUMMARY_CASES:
        r = psql(as_role("authenticated", uid) + sql + ";")
        got = r.stdout.strip()
        ok = got == expected
        failures += not ok
        print(f"  {'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"  (expected {expected!r}, got {got!r} {r.stderr.strip()})"))
    r = psql(as_role("anon", None) + "SELECT * FROM sales_period_summary();")
    ok = r.returncode != 0 and "permission denied" in r.stderr
    failures += not ok
    print(f"  {'ok  ' if ok else 'FAIL'} anon cannot call sales_period_summary" + ("" if ok else f"  ({r.stderr.strip() or r.stdout.strip()})"))
    return failures


def run_idempotent_reapply():
    failures = 0
    for name in ("018_production_sync.sql", "019_role_and_attribution_guards.sql", "020_sales_period_summary.sql"):
        r = psql((MIGRATIONS / name).read_text())
        ok = r.returncode == 0
        failures += not ok
        print(f"  {'ok  ' if ok else 'FAIL'} {name} can be re-applied" + ("" if ok else f"  ({r.stderr.strip()})"))
    return failures


def main():
    setup()
    failures = 0
    print("access control:")
    failures += run_access_cases()
    print("checkout, cancellation and udhaar:")
    failures += run_flow()
    print("sales period summary:")
    failures += run_summary_cases()
    print("migrations:")
    failures += run_idempotent_reapply()
    print(f"\n{'FAILED: ' + str(failures) + ' check(s)' if failures else 'all database checks passed'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
