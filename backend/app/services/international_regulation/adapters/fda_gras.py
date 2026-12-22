"""FDA GRAS notice inventory adapter.

The public inventory page is HTML.  A live JSON endpoint can be supplied via
``RMFOOD_FDA_GRAS_URL``; only a top-level JSON list is accepted.  HTML is never
scraped speculatively, so a non-JSON response falls back to the bundled
snapshot rather than inventing records.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from ..domain import RecordType, RegulatoryRecord, SourceId
from .base import (
    BaseHttpAdapter,
    _as_synonyms,
    _as_text,
    _first_text,
    _parse_date,
)

logger = logging.getLogger(__name__)


class FdaGrasAdapter(BaseHttpAdapter):
    source = SourceId.FDA_GRAS
    env_var = "RMFOOD_FDA_GRAS_URL"
    default_url = (
        "https://www.fda.gov/food/generally-recognized-safe-gras/"
        "gras-notice-inventory"
    )
    license_note = (
        "U.S. FDA public GRAS notice inventory; U.S. Government work, "
        "not subject to copyright in the United States."
    )

    async def fetch(
        self,
        *,
        query: str | None = None,
        limit: int | None = None,
    ) -> list[RegulatoryRecord]:
        live: list[RegulatoryRecord] = []
        try:
            text = await self._get_text(self.live_url)
            live = self._parse_live_json(text)
        except Exception as exc:  # noqa: BLE001 - snapshot fallback is intentional
            logger.warning("FDA GRAS live fetch failed: %s", exc)

        if live:
            return self._limit(live, limit)
        return self._limit(self._load_snapshot(), limit)

    def _parse_live_json(self, text: str) -> list[RegulatoryRecord]:
        try:
            payload = json.loads(text)
        except (TypeError, ValueError):
            return []
        if not isinstance(payload, list):
            return []

        records: list[RegulatoryRecord] = []
        for item in payload:
            if not isinstance(item, dict):
                continue
            record = self._record_from_mapping(item)
            if record is None:
                continue
            try:
                record.validate()
            except ValueError:
                continue
            records.append(record)
        return records

    def _record_from_mapping(self, item: dict[str, Any]) -> RegulatoryRecord | None:
        external_id = _first_text(
            item,
            ("external_id", "gras_notice_id", "notice_id", "notice_number", "id"),
        )
        title = _first_text(item, ("title", "substance", "substance_name", "name"))
        if not external_id or not title:
            return None

        substance = _first_text(item, ("substance", "substance_name", "name"))
        source_url = _first_text(item, ("source_url", "url", "link")) or self.live_url
        status = _first_text(item, ("status", "disposition", "decision")) or ""
        summary = _first_text(
            item,
            ("summary", "conclusion", "abstract", "description"),
        ) or ""
        decision_date = _parse_date(
            item.get("decision_date") or item.get("date") or item.get("closed_date")
        )

        return RegulatoryRecord(
            source=self.source,
            external_id=external_id,
            record_type=RecordType.GRAS_NOTICE,
            title=title,
            substance=substance,
            substance_synonyms=_as_synonyms(
                item.get("substance_synonyms") or item.get("synonyms")
            ),
            cas_number=_as_text(item.get("cas_number") or item.get("cas")),
            status=status,
            decision_date=decision_date,
            summary=summary,
            details=dict(item),
            source_url=source_url,
            provenance=self._live_provenance(self.live_url),
        )


__all__ = ["FdaGrasAdapter"]
