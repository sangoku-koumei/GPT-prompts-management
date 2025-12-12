from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import List, Optional, Dict, Any


@dataclass
class UsageInfo:
    """GPTの使用履歴情報。"""

    last_used_at: Optional[datetime] = None
    count: int = 0


@dataclass
class GptEntry:
    """
    GPT 1件分の情報。

    この構造を JSON にシリアライズして、デスクトップアプリと拡張機能で共有することを想定。
    """

    id: str  # 互換用ID。実際の重複判定は url を優先する
    name: str
    description: str = ""
    instructions: str = ""
    url: str = ""

    # 作者情報（わかる場合のみ）
    author: str = ""

    # 分類・タグ関連
    tags: List[str] = field(default_factory=list)
    category: str = ""
    workspaces: List[str] = field(default_factory=list)  # 仕事 / 学習 / 趣味 など

    # お気に入り・ピン留め
    favorite: bool = False
    pinned: bool = False

    # 使用履歴
    usage: UsageInfo = field(default_factory=UsageInfo)

    # 拡張用の任意メタデータ
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class GptConfig:
    """GPT一覧と設定全体をまとめた構造。"""

    version: int = 1
    gpts: List[GptEntry] = field(default_factory=list)
    settings: Dict[str, Any] = field(
        default_factory=lambda: {
            "defaultSort": "lastUsed",
            "language": "ja",
            "ollamaModel": "llama3.1",
            "ollamaBaseUrl": "http://localhost:11434",
            "tables": [],  # テーブル一覧
        }
    )


