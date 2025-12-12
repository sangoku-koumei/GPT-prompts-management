from __future__ import annotations

import json
from dataclasses import asdict
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from .models import GptConfig, GptEntry, UsageInfo

ISO_FORMAT = "%Y-%m-%dT%H:%M:%S.%fZ"


def _usage_to_dict(usage: UsageInfo) -> Dict[str, Any]:
    return {
        "lastUsedAt": usage.last_used_at.strftime(ISO_FORMAT) if usage.last_used_at else None,
        "count": usage.count,
    }


def _usage_from_dict(data: Dict[str, Any]) -> UsageInfo:
    last_used_raw = data.get("lastUsedAt")
    if last_used_raw:
        try:
            last_used_at = datetime.strptime(last_used_raw, ISO_FORMAT)
        except ValueError:
            last_used_at = None
    else:
        last_used_at = None
    return UsageInfo(last_used_at=last_used_at, count=int(data.get("count", 0)))


def config_to_dict(config: GptConfig) -> Dict[str, Any]:
    """GptConfig を JSON シリアライズしやすい dict に変換。"""
    return {
        "version": config.version,
        "settings": config.settings,
        "gpts": [
            {
                "id": g.id,
                "name": g.name,
                "description": g.description,
                "instructions": g.instructions,
                "url": g.url,
                "author": g.author,
                "tags": g.tags,
                "category": g.category,
                "workspaces": g.workspaces,
                "favorite": g.favorite,
                "pinned": g.pinned,
                "usage": _usage_to_dict(g.usage),
                "extra": g.extra,
            }
            for g in config.gpts
        ],
    }


def config_from_dict(data: Dict[str, Any]) -> GptConfig:
    """dict から GptConfig を復元。"""
    version = int(data.get("version", 1))
    settings = data.get("settings", {}) or {}
    # 互換性: tables が無い場合は空配列で初期化
    if "tables" not in settings:
        settings["tables"] = []
    elif not isinstance(settings.get("tables"), list):
        settings["tables"] = []
    gpts_raw: List[Dict[str, Any]] = data.get("gpts", []) or []

    gpts: List[GptEntry] = []
    for item in gpts_raw:
        usage_data = item.get("usage") or {}
        gpts.append(
            GptEntry(
                id=str(item.get("id", "")),
                name=str(item.get("name", "")),
                description=str(item.get("description", "")),
                instructions=str(item.get("instructions", "")),
                url=str(item.get("url", "")),
                author=str(item.get("author", "")),
                tags=list(item.get("tags") or []),
                category=str(item.get("category", "")),
                workspaces=list(item.get("workspaces") or []),
                favorite=bool(item.get("favorite", False)),
                pinned=bool(item.get("pinned", False)),
                usage=_usage_from_dict(usage_data),
                extra=dict(item.get("extra") or {}),
            )
        )

    return GptConfig(version=version, gpts=gpts, settings=settings)


def merge_configs(existing: GptConfig, imported: GptConfig) -> None:
    """
    既存の設定にインポートした設定をマージする。
    テーブル情報も含めてマージする。
    """
    # settings.tables を重複除去してマージ
    existing_tables = set(existing.settings.get("tables", []) or [])
    imported_tables = set(imported.settings.get("tables", []) or [])
    existing.settings["tables"] = sorted(list(existing_tables | imported_tables))
    
    # GPTエントリのマージ（URL優先）
    def key_of(e: GptEntry) -> str:
        return e.url or e.id
    
    existing_by_key = {key_of(g): g for g in existing.gpts}
    for g in imported.gpts:
        k = key_of(g)
        if k in existing_by_key:
            # 既存エントリとマージ
            existing_entry = existing_by_key[k]
            existing_entry.name = g.name or existing_entry.name
            existing_entry.description = g.description or existing_entry.description
            existing_entry.instructions = g.instructions or existing_entry.instructions
            existing_entry.url = g.url or existing_entry.url
            existing_entry.author = g.author or existing_entry.author
            
            # お気に入り・ピン留めはインポート側の値で上書き
            existing_entry.favorite = g.favorite
            existing_entry.pinned = g.pinned
            
            # extra.table はインポート側に値があれば上書き
            if g.extra.get("table"):
                existing_entry.extra["table"] = g.extra["table"]
            
            # その他のextraフィールドもマージ（インポート側を優先）
            for key, value in g.extra.items():
                existing_entry.extra[key] = value
            
            # タグなどは和集合
            merged_tags = set(existing_entry.tags) | set(g.tags)
            existing_entry.tags = sorted(merged_tags)
            merged_workspaces = set(existing_entry.workspaces) | set(g.workspaces)
            existing_entry.workspaces = sorted(merged_workspaces)
            if not existing_entry.category and g.category:
                existing_entry.category = g.category
            
            # 使用履歴はより新しい方を優先
            if g.usage.last_used_at and existing_entry.usage.last_used_at:
                if g.usage.last_used_at > existing_entry.usage.last_used_at:
                    existing_entry.usage.last_used_at = g.usage.last_used_at
                    existing_entry.usage.count = g.usage.count
                elif g.usage.last_used_at == existing_entry.usage.last_used_at:
                    existing_entry.usage.count = max(existing_entry.usage.count, g.usage.count)
            elif g.usage.last_used_at:
                existing_entry.usage.last_used_at = g.usage.last_used_at
                existing_entry.usage.count = g.usage.count
        else:
            # 新規追加
            existing.gpts.append(g)


def load_config(path: Path) -> GptConfig:
    """JSONファイルから設定を読み込む。ファイルがなければ空の設定を返す。"""
    if not path.exists():
        return GptConfig()
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    return config_from_dict(data)


def save_config(path: Path, config: GptConfig) -> None:
    """設定を JSON として保存する（バックアップファイルも作成）。"""
    if path.exists():
        backup = path.with_suffix(path.suffix + ".bak")
        backup.write_text(path.read_text(encoding="utf-8"), encoding="utf-8")
    data = config_to_dict(config)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


