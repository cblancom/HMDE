#!/usr/bin/env python3
"""Generate Markdown listings for the active corpus from the read API.

Reads the running API (default http://127.0.0.1:8001) and writes:
  docs/03-data/bands-v0.3.0.md
  docs/03-data/albums-v0.3.0.md
  docs/03-data/producers-v0.3.0.md
"""

from __future__ import annotations

import json
import os
import urllib.request
from datetime import UTC, datetime

BASE = os.environ.get("HMDE_API_BASE", "http://127.0.0.1:8001")
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "docs", "03-data")
PAGE = 200


def fetch_all(path: str) -> list[dict]:
    items: list[dict] = []
    offset = 0
    while True:
        url = f"{BASE}{path}?limit={PAGE}&offset={offset}"
        with urllib.request.urlopen(url, timeout=60) as response:
            body = json.load(response)
        page = body.get("items", [])
        items.extend(page)
        total = body.get("total", 0)
        offset += len(page)
        if offset >= total or not page:
            return items


def key(name: str) -> str:
    return (name or "").casefold()


def write_table(path: str, title: str, headers: list[str], rows: list[list[str]]) -> None:
    header_row = "| " + " | ".join(headers) + " |"
    separator = "| " + " | ".join("---" for _ in headers) + " |"
    generated = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    lines = [
        f"# {title}",
        "",
        f"- **Corpus:** v0.3.0 (509 bands, 1960–2026)",
        f"- **Rows:** {len(rows)}",
        f"- **Generated:** {generated} from `GET {BASE}/api/v1`",
        "",
        header_row,
        separator,
    ]
    for row in rows:
        lines.append("| " + " | ".join(str(cell) for cell in row) + " |")
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    print(f"wrote {path} ({len(rows)} rows)")


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)

    bands = fetch_all("/api/v1/bands")
    bands.sort(key=lambda b: key(b["name"]))
    write_table(
        os.path.join(OUT_DIR, "bands-v0.3.0.md"),
        "Bands — v0.3.0",
        ["Band", "Country", "Subgenre", "Albums"],
        [[b["name"], b.get("country") or "—", b.get("subgenre") or "—", b.get("album_count", 0)]
         for b in bands],
    )

    producers = fetch_all("/api/v1/producers")
    producers.sort(key=lambda p: key(p["name"]))
    write_table(
        os.path.join(OUT_DIR, "producers-v0.3.0.md"),
        "Producers — v0.3.0",
        ["Producer", "Country", "Type", "Albums", "Bands"],
        [[p["name"], p.get("country") or "—", p.get("artist_type") or "—",
          p.get("album_count", 0), p.get("band_count", 0)]
         for p in producers],
    )

    albums = fetch_all("/api/v1/albums")
    albums.sort(key=lambda a: (key(a.get("band_name")), key(a.get("title"))))
    write_table(
        os.path.join(OUT_DIR, "albums-v0.3.0.md"),
        "Albums — v0.3.0",
        ["Band", "Album", "Year", "Subgenre", "Producers"],
        [[a.get("band_name") or "—", a.get("title") or "—", a.get("year") or "—",
          a.get("primary_subgenre") or "—", a.get("producer_count", 0)]
         for a in albums],
    )


if __name__ == "__main__":
    main()
