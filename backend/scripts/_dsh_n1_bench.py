"""Temp QA probe: measure the N+1 vs batched SELECT cost for DFBP sync.

Read-only. Compares, on the same DB and the same 7540 KB sequences:
  A) the old shape: one SELECT per KB record (N+1)
  B) the new shape: chunked SELECT ... IN (...) + in-memory dict
Deleted after use.
"""
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import app.models  # noqa: F401
from app.core.database.session import get_engine
from app.models.external_data import BioactivePeptide
from app.services.data_sources.dfbp_client import DFBP_PEPTIDE_DATABASE


async def main() -> None:
    engine = get_engine()
    seqs = [p["sequence"] for p in DFBP_PEPTIDE_DATABASE]

    # A) N+1: 每条 KB 记录一次 SELECT（旧实现，含 order_by+limit）
    t0 = time.perf_counter()
    async with AsyncSession(bind=engine) as db:
        hits = 0
        for seq in seqs:
            row = (await db.execute(
                select(BioactivePeptide)
                .where(BioactivePeptide.sequence == seq)
                .order_by(BioactivePeptide.id)
                .limit(1)
            )).scalars().first()
            if row is not None:
                hits += 1
    t_n1 = time.perf_counter() - t0
    print(f"A) N+1 per-record SELECT: {t_n1:.1f}s  (rows found: {hits})")

    # B) batched: 分块 IN 查询
    unique = list(dict.fromkeys(seqs))
    t0 = time.perf_counter()
    async with AsyncSession(bind=engine) as db:
        pep_map = {}
        for start in range(0, len(unique), 2000):
            chunk = unique[start:start + 2000]
            rows = (await db.execute(
                select(BioactivePeptide)
                .where(BioactivePeptide.sequence.in_(chunk))
                .order_by(BioactivePeptide.id)
            )).scalars().all()
            for r in rows:
                if r.sequence and r.sequence not in pep_map:
                    pep_map[r.sequence] = r
    t_batch = time.perf_counter() - t0
    print(f"B) batched IN (...)      : {t_batch:.1f}s  (rows mapped: {len(pep_map)})")
    print(f"   speedup: {t_n1 / t_batch:.1f}x   (queries: {len(seqs)} -> {(len(unique) + 1999) // 2000})")

    await engine.dispose()


asyncio.run(main())
