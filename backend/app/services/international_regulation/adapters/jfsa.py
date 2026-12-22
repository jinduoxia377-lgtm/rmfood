"""Japan Food Safety Commission (JFSA / FSCJ) food-additive adapter.

The official English page publishes an HTML table.  Rows are parsed with the
standard-library ``html.parser`` only; no third-party HTML or scraping
dependency is introduced.  If the page cannot be fetched or no complete rows
can be parsed, the bundled, cited snapshot is returned instead.
"""

from __future__ import annotations

import logging
import re
from datetime import date
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin

from ..domain import RecordType, RegulatoryRecord, SourceId
from .base import BaseHttpAdapter, jfsa_external_id

logger = logging.getLogger(__name__)

_MONTHS = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}


def _normalise_space(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def _parse_jfsa_date(text: str) -> date | None:
    """Parse the date formats used by the JFSA English table."""

    value = _normalise_space(text)
    if not value:
        return None

    match = re.search(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})", value)
    if match:
        month = _MONTHS.get(match.group(2)[:3].lower())
        if month:
            try:
                return date(int(match.group(3)), month, int(match.group(1)))
            except ValueError:
                pass

    match = re.search(r"(\d{4})-(\d{2})-(\d{2})", value)
    if match:
        try:
            return date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError:
            pass

    match = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", value)
    if match:
        try:
            return date(int(match.group(3)), int(match.group(2)), int(match.group(1)))
        except ValueError:
            pass

    return None


class _TableParser(HTMLParser):
    """Collect text and links from every table row on a page."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[dict[str, Any]]] = []
        self._row: list[dict[str, Any]] | None = None
        self._cell: dict[str, Any] | None = None

    def handle_starttag(
        self,
        tag: str,
        attrs: list[tuple[str, str | None]],
    ) -> None:
        tag = tag.lower()
        if tag == "tr":
            self._row = []
            self._cell = None
        elif tag in ("td", "th") and self._row is not None:
            self._cell = {"text": [], "links": []}
        elif tag == "a" and self._cell is not None:
            href = dict(attrs).get("href")
            if href:
                self._cell["links"].append(href)
        elif tag in ("br", "p", "div") and self._cell is not None:
            self._cell["text"].append(" ")

    def handle_data(self, data: str) -> None:
        if self._cell is not None:
            self._cell["text"].append(data)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in ("td", "th") and self._cell is not None:
            if self._row is not None:
                self._row.append(self._finish_cell(self._cell))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if self._row:
                self.rows.append(self._row)
            self._row = None
            self._cell = None

    @staticmethod
    def _finish_cell(cell: dict[str, Any]) -> dict[str, Any]:
        return {
            "text": _normalise_space(" ".join(cell.get("text", []))),
            "links": [str(link) for link in cell.get("links", []) if link],
        }


class JfsaAdapter(BaseHttpAdapter):
    source = SourceId.JFSA
    env_var = "RMFOOD_JFSA_URL"
    default_url = (
        "https://www.fsc.go.jp/english/evaluationreports/additives_e3.html"
    )
    license_note = (
        "Japanese FSCJ public risk assessment report; English summary where "
        "available"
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
            live = self._parse_live_html(text)
        except Exception as exc:  # noqa: BLE001 - snapshot fallback is intentional
            logger.warning("JFSA live fetch failed: %s", exc)

        if live:
            return self._limit(live, limit)
        return self._limit(self._load_snapshot(), limit)

    def _parse_live_html(self, text: str) -> list[RegulatoryRecord]:
        parser = _TableParser()
        try:
            parser.feed(text)
            parser.close()
        except Exception as exc:  # noqa: BLE001 - malformed HTML means no live data
            logger.warning("JFSA HTML parse failed: %s", exc)
            return []

        records: list[RegulatoryRecord] = []
        seen: set[str] = set()
        for row in parser.rows:
            if len(row) < 4:
                continue

            substance = row[0]["text"]
            request_date = _parse_jfsa_date(row[1]["text"])
            publication_date = _parse_jfsa_date(row[2]["text"])
            conclusion = row[3]["text"]
            if not substance or publication_date is None or not conclusion:
                continue

            report_url = self._report_url(row)
            external_id = jfsa_external_id(substance)
            if external_id in seen:
                external_id = jfsa_external_id(substance, publication_date)
            if external_id in seen:
                suffix = 2
                while f"{external_id}-{suffix}" in seen:
                    suffix += 1
                external_id = f"{external_id}-{suffix}"
            seen.add(external_id)

            record = RegulatoryRecord(
                source=self.source,
                external_id=external_id,
                record_type=RecordType.JFSA_RISK_ASSESSMENT,
                title=substance,
                substance=substance,
                substance_synonyms=(),
                cas_number=None,
                status="published",
                decision_date=publication_date,
                summary=conclusion,
                details={
                    "request_date": (
                        request_date.isoformat() if request_date is not None else None
                    ),
                    "publication_date": publication_date.isoformat(),
                    "conclusion": conclusion,
                    "report_url": report_url,
                },
                source_url=report_url or self.live_url,
                provenance=self._live_provenance(self.live_url),
            )
            try:
                record.validate()
            except ValueError:
                continue
            records.append(record)

        return records

    def _report_url(self, row: list[dict[str, Any]]) -> str | None:
        candidates = self._links_from_cells(row[4:] if len(row) > 4 else row)
        if not candidates and len(row) > 4:
            # Some layouts put the report link in an earlier column.
            candidates = self._links_from_cells(row)
        if not candidates:
            return None

        # Prefer the actual report/download link over a journal landing page.
        for candidate in candidates:
            lowered = candidate.lower()
            if (
                "attachedfile" in lowered
                or "download" in lowered
                or lowered.endswith(".pdf")
                or ".pdf" in lowered
            ):
                return candidate
        return candidates[0]

    def _links_from_cells(self, cells: list[dict[str, Any]]) -> list[str]:
        links: list[str] = []
        for cell in cells:
            for href in cell.get("links", []):
                absolute = urljoin(self.live_url, href)
                if absolute.startswith(("http://", "https://")):
                    links.append(absolute)
        return links


__all__ = ["JfsaAdapter"]
