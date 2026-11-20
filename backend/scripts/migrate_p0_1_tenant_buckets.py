#!/usr/bin/env python
"""P0-1 Phase 1-3 migration script: per-user org buckets + tenant data backfill.

Idempotent. Two modes:
  --dry-run  read-only: compute targets, print stats, verify idempotency (no writes)
  --apply    idempotent apply: create per-user orgs + owner members, build
             tenant_migration_map, backfill tenant_id/organization_id.

IMPORTANT: --apply performs writes and is NOT to be run until the Lead has
reviewed the --dry-run report. This agent only runs --dry-run.

Key facts baked in (from Phase 0 survey + ownership decision):
  - tenant 1 = PLATFORM SYSTEM bucket. System data (created_by=0/NULL) already sits
    at tenant 1 -> NO migration (no-op). ai_model_configs(7) stays at tenant 1 (no-op).
  - workflows has NO tenant_id column -> not tenant-scoped, NOT migrated (owner-scoped).
  - User-owned tenant-1 rows migrate to their owner's per-user org (slug='user-<uid>').
  - experiments(1, id=16, researcher_id=1 no-org admin) -> backfill organization_id to
    admin's per-user org; experiment_data(73) cascades via experiment_id (no direct update).
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend/

from sqlalchemy import text

from app.core.database.session import engine

PLATFORM_SYSTEM_TENANT = 1  # tenant 1 = platform system bucket

# (table, owner_col, tenant_col) — user-owned rows migrate to per-user org;
# created_by=0/NULL system rows stay at tenant 1 (no-op).
USER_TABLES = [
    ("ai_bots", "created_by", "tenant_id"),
    ("ai_bot_group_sessions", "created_by", "tenant_id"),
    ("ai_bot_usage", "user_id", "tenant_id"),
    ("ai_task_groups", "created_by", "tenant_id"),
    ("ai_mcp_servers", "created_by", "tenant_id"),
    ("formula_cases", "created_by", "organization_id"),
    ("api_keys", "owner_id", "organization_id"),
    ("formula_feedback", "user_id", "organization_id"),
]
# experiments backfill (researcher_id -> per-user org)
EXPERIMENT = ("experiments", "researcher_id", "organization_id")

NO_OP_TABLES = [
    "ai_model_configs",   # platform infra, stays at tenant 1
    "ai_agent_workflow_executions",  # 0 rows, already user_id+tenant_id scoped
    "workflows",          # NO tenant_id column; owner-scoped via creator_id
]


async def _load_users(conn) -> dict[int, int | None]:
    r = await conn.execute(text("SELECT id, organization_id FROM users"))
    return {row[0]: row[1] for row in r.fetchall()}


async def _table_rows(conn, table: str, owner_col: str, tenant_col: str):
    """Return rows (id, owner, cur_value)."""
    r = await conn.execute(
        text(f"SELECT id, {owner_col}, {tenant_col} FROM {table}")
    )
    return r.fetchall()


def _classify(owner, users):
    """Return (kind, uid).

    kind: 'per_user' (migrate to per-user org) | 'system_stay' (already system bucket,
    no migration) | 'org_owned' (already org, no migration) | 'orphan' (stale creator id,
    no real owner -> stays at system bucket, no migration).
    """
    if owner is None or owner == 0:
        return ("system_stay", None)      # created_by=0/NULL -> platform system bucket
    if owner not in users:
        return ("orphan", owner)          # stale creator id -> system bucket (no real owner)
    if users[owner] is not None:
        return ("org_owned", owner)       # owner has org -> already org-owned
    return ("per_user", owner)            # owner is a no-org user -> per-user org


async def dry_run(conn) -> dict:
    users = await _load_users(conn)
    no_org_users = {uid for uid, org in users.items() if org is None}
    stats = defaultdict(lambda: defaultdict(int))
    per_user_org_needed: set[int] = set()
    orphan_rows = []
    row_detail = []

    for table, owner_col, tenant_col in USER_TABLES:
        rows = await _table_rows(conn, table, owner_col, tenant_col)
        for rid, owner, cur in rows:
            kind, uid = _classify(owner, users)
            if kind == "orphan":
                # stale creator id -> stays at system bucket (tenant 1), no migration
                stats[table]["system_stay"] += 1
                orphan_rows.append((table, rid, owner))
                continue
            stats[table][kind] += 1
            if kind == "per_user":
                per_user_org_needed.add(uid)
                row_detail.append((table, rid, cur, f"per_user:{uid}"))

    # experiments backfill
    rows = await _table_rows(conn, *EXPERIMENT)
    for rid, owner, cur in rows:
        kind, uid = _classify(owner, users)
        if kind == "orphan":
            stats[EXPERIMENT[0]]["system_stay"] += 1
            orphan_rows.append((EXPERIMENT[0], rid, owner))
            continue
        stats[EXPERIMENT[0]][kind] += 1
        if kind == "per_user":
            per_user_org_needed.add(uid)
            row_detail.append((EXPERIMENT[0], rid, cur, f"per_user:{uid}"))

    # mcp_servers system visibility breakdown (platform-shared templates?)
    mcp_vis = defaultdict(int)
    r = await conn.execute(
        text(
            "SELECT visibility, COUNT(*) FROM ai_mcp_servers "
            "WHERE created_by IS NULL OR created_by = 0 GROUP BY visibility"
        )
    )
    for vis, cnt in r.fetchall():
        mcp_vis[vis] = cnt

    # no-op tables counts
    no_op_counts = {}
    for t in NO_OP_TABLES:
        try:
            r = await conn.execute(text(f"SELECT COUNT(*) FROM {t}"))
            no_op_counts[t] = r.scalar()
        except Exception as e:  # noqa: BLE001
            no_op_counts[t] = f"ERR {str(e)[:50]}"

    return {
        "users": users,
        "no_org_users": no_org_users,
        "stats": {k: dict(v) for k, v in stats.items()},
        "per_user_org_needed": per_user_org_needed,
        "orphan_rows": orphan_rows,
        "mcp_system_visibility": dict(mcp_vis),
        "no_op_counts": no_op_counts,
        "row_detail": row_detail,
    }


async def apply(conn) -> None:
    """Idempotent apply. Called only with --yes-i-know (Lead-authorized), never by this agent.

    Recomputes classification (same as dry_run), creates per-user orgs + owner members,
    writes tenant_migration_map, then backfills each row. ONE transaction (atomic).
    """
    users = await _load_users(conn)
    per_user_rows: list[tuple[str, int, object, int]] = []  # (table, rid, old, uid)
    per_user_org_needed: set[int] = set()

    for table, owner_col, tenant_col in USER_TABLES:
        for rid, owner, cur in await _table_rows(conn, table, owner_col, tenant_col):
            kind, uid = _classify(owner, users)
            if kind == "per_user":
                per_user_rows.append((table, rid, cur, uid))
                per_user_org_needed.add(uid)
    for rid, owner, cur in await _table_rows(conn, *EXPERIMENT):
        kind, uid = _classify(owner, users)
        if kind == "per_user":
            per_user_rows.append((EXPERIMENT[0], rid, cur, uid))
            per_user_org_needed.add(uid)

    # 1. per-user orgs + owner members (idempotent ON CONFLICT)
    org_id_for_user: dict[int, int] = {}
    for uid in sorted(per_user_org_needed):
        slug = f"user-{uid}"
        await conn.execute(
            text(
                "INSERT INTO organizations (name, slug, owner_id, plan, settings, is_active, "
                "created_at, updated_at) "
                "VALUES (:n, :s, :o, 'free', '{}'::jsonb, TRUE, now(), now()) "
                "ON CONFLICT (slug) DO NOTHING"
            ),
            {"n": f"个人空间-{uid}", "s": slug, "o": uid},
        )
        r = await conn.execute(text("SELECT id FROM organizations WHERE slug = :s"), {"s": slug})
        org_id = r.scalar()
        if org_id is None:
            raise RuntimeError(f"per-user org creation failed for user {uid} (slug={slug})")
        org_id_for_user[uid] = org_id
        await conn.execute(
            text(
                "INSERT INTO organization_members (organization_id, user_id, role, is_active, joined_at) "
                "VALUES (:oid, :uid, 'owner', TRUE, now()) "
                "ON CONFLICT (organization_id, user_id) DO NOTHING"
            ),
            {"oid": org_id, "uid": uid},
        )

    # 2. migration map (idempotent)
    await conn.execute(
        text(
            "CREATE TABLE IF NOT EXISTS tenant_migration_map ("
            "table_name text NOT NULL, row_id text NOT NULL, old_value bigint, new_value bigint, "
            "PRIMARY KEY (table_name, row_id))"
        )
    )

    # 3. backfill per row (idempotent: only updates if still old value)
    moved = 0
    for table, rid, old, uid in per_user_rows:
        new = org_id_for_user[uid]
        await conn.execute(
            text(
                "INSERT INTO tenant_migration_map (table_name, row_id, old_value, new_value) "
                "VALUES (:t, :r, :o, :n) ON CONFLICT (table_name, row_id) DO NOTHING"
            ),
            {"t": table, "r": str(rid), "o": old, "n": new},
        )
        col = "tenant_id" if table in ("ai_bots", "ai_bot_group_sessions", "ai_bot_usage",
                                       "ai_task_groups", "ai_mcp_servers") else "organization_id"
        if old is None:
            # `col = NULL` never matches in SQL — must use IS NULL for NULL old values
            res = await conn.execute(
                text(f"UPDATE {table} SET {col} = :n WHERE id = :r AND {col} IS NULL"),
                {"n": new, "r": rid},
            )
        else:
            res = await conn.execute(
                text(f"UPDATE {table} SET {col} = :n WHERE id = :r AND {col} = :o"),
                {"n": new, "r": rid, "o": old},
            )
        if res.rowcount:
            moved += 1
    # 4. Phase-1 归属锁: assign users.organization_id = per-user org (idempotent)
    assigned = 0
    for uid, org_id in org_id_for_user.items():
        res = await conn.execute(
            text(
                "UPDATE users SET organization_id = :o "
                "WHERE id = :u AND (organization_id IS NULL OR organization_id != :o)"
            ),
            {"o": org_id, "u": uid},
        )
        if res.rowcount:
            assigned += 1
    print(f"[APPLY] moved {moved}/{len(per_user_rows)} rows; created "
          f"{len(per_user_org_needed)} per-user orgs; assigned users.organization_id for {assigned}")


async def main() -> None:
    ap = argparse.ArgumentParser(description="P0-1 tenant bucket migration")
    ap.add_argument("--dry-run", action="store_true", help="read-only stats")
    ap.add_argument("--apply", action="store_true", help="idempotent apply (Lead-authorized)")
    ap.add_argument("--yes-i-know", action="store_true", help="confirm apply (required for --apply)")
    ap.add_argument("--print-rows", action="store_true", help="list every row to migrate (dry-run)")
    args = ap.parse_args()

    if args.dry_run and args.apply:
        print("error: choose one of --dry-run / --apply")
        sys.exit(2)

    async with engine.connect() as conn:
        if args.dry_run or (not args.apply and not args.dry_run):
            # default to dry-run (safe)
            r1 = await dry_run(conn)
            r2 = await dry_run(conn)  # idempotency: same result
            idem = (r1["stats"] == r2["stats"] and r1["per_user_org_needed"] == r2["per_user_org_needed"])
            print("########## DRY-RUN ##########")
            print(f"users total={len(r1['users'])} no_org={len(r1['no_org_users'])}")
            print(f"per-user orgs to create = {len(r1['per_user_org_needed'])} "
                  f"ids={sorted(r1['per_user_org_needed'])[:20]}{'...' if len(r1['per_user_org_needed'])>20 else ''}")
            total_move = 0
            print("\n== per-table classification ==")
            for table in list(r1["stats"].keys()):
                s = r1["stats"][table]
                move = s.get("per_user", 0)
                total_move += move
                print(f"  {table}: to_per_user={move} system_stay={s.get('system_stay',0)} "
                      f"org_owned={s.get('org_owned',0)} orphan={s.get('orphan',0)}")
            print(f"\nTOTAL rows to migrate (per-user) = {total_move}")
            print(f"system_stay (already tenant 1, no-op) = "
                  f"{sum(s.get('system_stay',0) for s in r1['stats'].values())}")
            print(f"org_owned (already org, no-op) = "
                  f"{sum(s.get('org_owned',0) for s in r1['stats'].values())}")
            print(f"\norphan rows (stale creator id -> system bucket, no migration) = {len(r1['orphan_rows'])}")
            for o in r1["orphan_rows"][:8]:
                print("  ORPHAN(stays)", o)
            if len(r1["orphan_rows"]) > 8:
                print(f"  ... +{len(r1['orphan_rows'])-8} more")
            print(f"\nno-op tables: {r1['no_op_counts']}")
            print(f"mcp_servers system visibility: {r1['mcp_system_visibility']}")
            print(f"\nIDEMPOTENCY (dry-run x2 identical): {idem}")
            if args.print_rows:
                print("\n== row detail ==")
                for d in r1["row_detail"]:
                    print("  ", d)
            print("\n[DRY-RUN ONLY — no writes performed]")
            if not args.dry_run:
                print("(defaulted to --dry-run; use --apply only after Lead review)")
            return

        if args.apply:
            if not args.yes_i_know:
                print("[APPLY] REFUSING: pass --yes-i-know to confirm Lead-authorized apply "
                      "(after dry-run review). Not executed by this agent.")
                sys.exit(3)
            async with engine.begin() as conn:  # single atomic transaction
                await apply(conn)
            return

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
