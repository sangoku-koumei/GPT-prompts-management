from __future__ import annotations

import re
from typing import Iterable, List

from .models import GptEntry


def normalize(text: str) -> str:
    """簡易的な正規化（小文字化＆前後の空白除去）。"""
    return text.lower().strip()


def simple_keyword_match(entry: GptEntry, query: str) -> bool:
    """
    名前・説明・指示文・タグを対象にしたシンプルな部分一致検索。

    v1 では「超高速検索バー」のベースとしてまずこれを利用し、
    後でインデックス構築やベクトル検索に差し替え可能な設計にする。
    """
    if not query:
        return True

    q = normalize(query)

    haystack_parts = [
        entry.name,
        entry.description,
        entry.instructions,
        " ".join(entry.tags),
        entry.category,
        " ".join(entry.workspaces),
    ]
    haystack = normalize(" ".join(haystack_parts))
    return q in haystack


def filter_gpts(
    entries: Iterable[GptEntry],
    query: str = "",
    table: str | None = None,
) -> List[GptEntry]:
    """
    検索クエリにマッチする GPT のみを返す。
    
    Args:
        entries: フィルタ対象のGPTエントリ一覧
        query: 検索クエリ（名前・説明・タグなど）
        table: テーブル名でフィルタ（Noneの場合は全テーブル）
    """
    filtered = [e for e in entries if simple_keyword_match(e, query)]
    
    # テーブルフィルタ
    if table:
        filtered = [
            e for e in filtered
            if e.extra.get("table") == table
        ]
    
    return filtered







