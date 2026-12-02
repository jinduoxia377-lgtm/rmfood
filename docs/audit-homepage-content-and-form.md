# Read-Only Feasibility Audit — RMFOODFP Homepage #2 精选故事 & #3 合作转化表单

Scope: read-only investigation. Nothing was modified. DB queried read-only against
`postgresql://postgres:password@localhost:5432/rmfood` via `backend/venv/Scripts/python.exe` + asyncpg.
Date: 2026-12-02.

---

## #2 精选故事 (Featured Stories) — VERDICT: a REAL content source exists

### YES — `FormulaCase` / `formula_cases` table

- Model: `backend/app/models/formula_case.py:14` — class `FormulaCase`, `__tablename__ = "formula_cases"`.
  Fields map almost 1:1 to a story card:
  - `title` (String 200, :32)
  - `category` (String 100) — usable as the card **tag** (:33)
  - `tags` (JSON list, :36)
  - `cover_image` (String 500, :37)
  - `summary` (Text, :38) — usable as the card **desc**
  - `content` (Text, Markdown, :39)
  - `is_featured` (Boolean, :45) — the exact flag for "featured stories"
  - `views`/`likes`/`bookmarks` (:42-44), `created_at` (:52)
- Public GET endpoint (anonymous OK): `backend/app/api/v1/formula_cases.py:166` — `GET /formulas/cases`
  (router prefix `/formulas/cases`, :19). Supports `?featured_only=true` (:175), `category`, `tag`,
  `keyword`, `sort_by`, pagination. Returns `CaseListResponse { cases, total, featured }` (:89-99).
  - Anonymous access is intentional: `_build_base_query` (:123-138) does NOT filter by
    organization when there's no tenant context; comment at :132-134 says the case library is
    "面向公开访客展示" (shown to public visitors).
  - Test-fixture guard: `_build_base_query` excludes cases whose joined `formula.name LIKE 'audit-%'` (:137).

### Actual DB rows (queried, not invented)

- `formula_cases` total = **8**
- After the public `audit-%` filter (JOIN formulas WHERE name NOT LIKE 'audit-%') = **2**
- Both survivors are `is_featured = true`:
  - id 20 — `CN113142574A 药食同源免疫营养配方（23味压片）——专利循证建模案例`
  - id 13 — `枸杞桑椹决明明目饮——用眼过度·肝血不足型眼干视疲劳循证配方（旗舰案例）`
- `case_likes` = 0, `case_comments` = 0.

Honest caveat: the homepage currently renders **3** cards (`frontend/src/pages/home/HomePage.tsx:623-627`
builds a hardcoded 3-item array from i18n keys `pages.home.stories.items.{0,1,2}`), but only **2 real
featured case studies** exist today. So a real-data version would render **2 cards** (not 3) with a
graceful state for the third slot, OR fetch top-N featured and render however many are real. Do NOT
pad to 3 with fabricated content.

### TRAP — do NOT use `/articles` as the "content source"

`backend/app/api/articles.py` looks like an articles endpoint (`GET /articles`, router :14) but it is a
**hardcoded stub**: `SAMPLE_ARTICLES` (:18) with the comment "模拟文章数据（实际应从数据库获取）"
("mock article data — should actually come from the DB"). 3 fabricated articles with fake
`views`/`likes`. There is **no `Article` model, no `articles` table**. Using it would violate the
no-fabrication rule. Avoid.

### Recommended honest architecture for #2

`formula_cases` already IS the content-ready system — no new backend needed for a first cut:
1. Frontend `Stories` fetches `GET /api/v1/formulas/cases?featured_only=true&page_size=3`
   (public, anonymous). Use **plain `fetch` to the relative path** `/api/v1/...`, NOT the shared axios
   client — the shared client attaches CSRF + runs a 401→refresh interceptor that is wrong for a
   guest homepage call (see memory: use plain fetch for public/guest calls).
2. Map each row → card: `category`→tag, `title`→title, `summary`→desc, `cover_image`→figure (fall
   back to the existing `StoryMotif` SVG when `cover_image` is null), link to case detail.
3. **Graceful empty/short state**: if fewer than 3 rows return (today: 2), render only the real rows;
   if 0, render the section with a neutral "内容筹备中" placeholder — never fabricate.
4. Optional polish (later): a thin public "featured stories" projection endpoint if we want a curated
   ordering distinct from raw `is_featured`, but `formula_cases` is sufficient to start.

What the user must supply to fully populate: more real case studies marked `is_featured=true` (entered
through the existing case-study feature), OR real news/announcement articles. No fake seeding.

---

## #3 合作转化表单 (Collaboration form) — BLUEPRINT

There is **no existing contact/feedback/collaboration inquiry endpoint**; this is net-new. Follow the
`pre_register_requests` pattern — it is the closest analog (public form → persisted queue with spam
guards, no auth).

### Model convention (template: `backend/app/models/pre_register.py`)
- Inherit `from .base import Base`; class attr `__tablename__ = "collaboration_inquiries"` (:48 pattern).
- Columns via `Mapped[...] = mapped_column(...)`, `BigInteger` PK autoincrement (:50).
- Timestamps: `created_at`/`updated_at` `DateTime(timezone=True)` with `default=now_utc_mapped`
  (import from `app.models.utils`) (:91-96).
- Add `__table_args__` indexes, incl. a **partial unique index** for idempotency / anti-dup
  (`postgresql_where=`, :101-104).
- Anti-spam columns already pioneered here: `cooldown_until` (:71), `attempt_count` (:72),
  `ip_address` (:90). Copy these.

### POST endpoint convention (template: `backend/app/api/pre_register.py:38`)
- `@router.post(..., status_code=201)`; request body = Pydantic model with `EmailStr` + `Field`
  bounds (`PreRegisterRequestModel`, :25-28); response = plain Pydantic model
  (`PreRegisterResponse`, :31-35). **No universal envelope** — both `pre_register.py` and
  `formula_cases.py` return plain Pydantic `response_model`s.
- Capture IP: `request.client.host` (:61). Idempotency + cooldown branches (:74-101). Audit log
  lines (:103-110). Optional service-layer split (`whitelist_service.create_application`, :63).
- Register the router in `backend/app/api/__init__.py` (see `'pre_register'` at :57) and include it
  in `backend/app/main.py` via `app.include_router(...)` (see the `pre_register`/`articles_router`
  includes at main.py:935-961).

### How the NEW TABLE actually gets created — the critical bit
Two mechanisms exist; only one is production-correct:
1. **Alembic migration (REQUIRED for production).** `backend/alembic/versions/20261008_000000_add_pre_register_requests.py`
   is the template: `op.create_table(...)` (:31-50) + `op.create_index(...)` (:51-58), with
   `revision`/`down_revision` (:24-25) chained to the then-head. A new migration must set
   `down_revision` = **current head** (discover via `cd backend && alembic heads`). Apply with
   `alembic upgrade head`. `env.py` is wired to the shared metadata
   (`backend/alembic/env.py:49` imports `Base`, `:53` `from app.models import *`,
   `:63` `target_metadata = Base.metadata`), so the new model is picked up by autogenerate too.
2. **create_all fallback (DEV ONLY).** Startup runs `init_db()` (`main.py:151`) → `init_database()`
   (`core/database/session.py:671`) → `Base.metadata.create_all` (:692). BUT `init_database()`
   **raises RuntimeError in production** (:682-688: "生产环境中不允许使用 create_all，请使用
   Alembic 迁移"). So create_all only auto-creates tables in non-production.
   → **Bottom line: a new `collaboration_inquiries` table must ship as an Alembic migration to
   appear in production; in dev it would also auto-appear via create_all.**

### Spam / rate-limiting pattern (reuse, don't reinvent)
- Reusable per-IP sliding-window dependency, no third-party: `rate_limit_dependency(bucket,
  max_requests, window_seconds)` in `backend/app/services/public_read_rate_limit.py:98`, returns 429
  + `Retry-After` (:115-119). Attach via `Depends(rate_limit_dependency("collab_form", ...))`.
  Existing usage example: `backend/app/api/db_modules/food_materials.py:54`.
- Layered defense for a public POST: (a) `rate_limit_dependency` at the endpoint, (b) DB
  `cooldown_until` + `attempt_count` (pre_register model), (c) optional idempotency partial-unique
  index, (d) audit log. Email-notification on submit is NOT currently implemented for any form
  (pre_register only inserts + queues for admin review) — adding an outbound email would be new
  work and should follow whatever mailer the platform has, but that's out of scope for the audit.

---

## Summary
- **#2**: Real source EXISTS — `formula_cases` (2 real featured rows today). Reuse it via the public
  `GET /formulas/cases?featured_only=true` with plain-fetch + empty/short state. Do NOT use the
  fabricated `/articles` stub. Only 2 real stories exist, not 3.
- **#3**: No existing inquiry endpoint. Build `collaboration_inquiries` modeled on
  `pre_register.py`, POST endpoint on `pre_register.py:38` conventions (Pydantic in/out, 201, IP,
  cooldown), rate-limit via `public_read_rate_limit.rate_limit_dependency`, and **create the table
  with an Alembic migration** (production blocks create_all).
