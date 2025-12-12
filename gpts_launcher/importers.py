from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .models import GptEntry


def _split_field(value: str | None) -> list[str]:
    if not value:
        return []
    # カンマまたはセミコロン区切りを想定
    parts = [p.strip() for p in value.replace("；", ";").replace("、", ",").split(",")]
    # セミコロンもあればさらに分割
    result: list[str] = []
    for p in parts:
        for q in p.split(";"):
            q = q.strip()
            if q:
                result.append(q)
    return result


def _find_column(row: dict, candidates: list[str]) -> str:
    """
    辞書から、候補カラム名のいずれかを探して値を返す。
    大文字小文字・スペースを無視して柔軟にマッチング。
    """
    # まず完全一致を試す
    for candidate in candidates:
        if candidate in row:
            return str(row[candidate] or "")
    
    # 大文字小文字・スペースを無視して探す
    row_lower = {k.lower().replace(" ", "").replace("_", ""): v for k, v in row.items()}
    for candidate in candidates:
        candidate_norm = candidate.lower().replace(" ", "").replace("_", "")
        if candidate_norm in row_lower:
            return str(row_lower[candidate_norm] or "")
    
    return ""


def get_csv_columns(path: Path) -> List[str]:
    """CSVファイルのカラム名一覧を取得する。"""
    try:
        with path.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            return list(reader.fieldnames or [])
    except Exception:
        return []


def load_from_csv_with_mapping(
    path: Path, mapping: Dict[str, str]
) -> Tuple[List[GptEntry], List[str]]:
    """
    マッピング情報を使ってCSVからGPTエントリ一覧を読み込む。

    mapping: {CSVカラム名: フィールド名} の辞書
    フィールド名は: "name", "url", "author", "description", "instructions", "tags", "category", "workspaces"
    """
    entries: List[GptEntry] = []
    actual_columns: List[str] = []

    try:
        with path.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            actual_columns = list(reader.fieldnames or [])
            
            for row in reader:
                # マッピングに基づいて値を取得
                name = str(row.get(mapping.get("name", ""), "") or "").strip()
                url = str(row.get(mapping.get("url", ""), "") or "").strip()
                author = str(row.get(mapping.get("author", ""), "") or "").strip()
                description = str(row.get(mapping.get("description", ""), "") or "").strip()
                instructions = str(row.get(mapping.get("instructions", ""), "") or "").strip()
                category = str(row.get(mapping.get("category", ""), "") or "").strip()
                
                # タグとワークスペースはカンマ区切りで分割
                tags_str = str(row.get(mapping.get("tags", ""), "") or "").strip()
                tags = _split_field(tags_str)
                workspaces_str = str(row.get(mapping.get("workspaces", ""), "") or "").strip()
                workspaces = _split_field(workspaces_str)
                
                # IDはURLがあればURL、なければname
                entry_id = url or name or ""
                if not entry_id:
                    continue
                
                entries.append(
                    GptEntry(
                        id=entry_id,
                        name=name or entry_id,
                        description=description,
                        instructions=instructions,
                        url=url,
                        author=author,
                        tags=tags,
                        category=category,
                        workspaces=workspaces,
                    )
                )
    except Exception as e:
        raise ValueError(f"CSVの読み込みエラー: {e}") from e

    return entries, actual_columns


def load_from_csv(path: Path) -> Tuple[List[GptEntry], List[str]]:
    """
    CSV から GPT エントリ一覧を読み込む。

    想定カラム（Notionのエクスポートも含め柔軟に対応）:
    - id / ID
    - name / 名前 / Name
    - description / 説明 / Description
    - instructions / 指示文 / Instructions
    - url / URL / Link / URL Link
    - author / 作者 / Author / Created by / 作成者
    - tags / タグ （カンマ区切り）
    - category / カテゴリ / Category
    - workspaces / ワークスペース （カンマ区切り）
    """
    entries: List[GptEntry] = []

    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        # デバッグ用: 実際のカラム名を確認
        actual_columns = list(reader.fieldnames or [])
        
        for row in reader:
            # より柔軟なカラム名マッピング
            url = (
                _find_column(row, ["url", "URL", "Link", "URL Link", "リンク", "URLリンク"])
                or ""
            )
            raw_id = (
                _find_column(row, ["id", "ID", "Id"])
                or url
                or ""
            )
            name = (
                _find_column(row, ["name", "名前", "Name", "タイトル", "Title"])
                or ""
            )
            if not raw_id and not name:
                # id も name もない行はスキップ
                continue

            entry_id = str(raw_id or name)
            description = (
                _find_column(row, ["description", "説明", "Description", "説明文", "概要"])
                or ""
            )
            instructions = (
                _find_column(row, ["instructions", "指示文", "Instructions", "指示", "プロンプト"])
                or ""
            )
            author = (
                _find_column(row, ["author", "作者", "Author", "Created by", "作成者", "作成者名"])
                or ""
            )
            tags = _split_field(
                _find_column(row, ["tags", "タグ", "Tags", "タグ一覧"])
            )
            category = (
                _find_column(row, ["category", "カテゴリ", "Category", "カテゴリー"])
                or ""
            )
            workspaces = _split_field(
                _find_column(row, ["workspaces", "ワークスペース", "Workspaces", "ワークスペース一覧"])
            )

            entries.append(
                GptEntry(
                    id=entry_id,
                    name=name or entry_id,
                    description=description,
                    instructions=instructions,
                    url=url,
                    author=author,
                    tags=tags,
                    category=category,
                    workspaces=workspaces,
                )
            )

    return entries, actual_columns


def save_csv_mapping(csv_filename: str, mapping: Dict[str, str]) -> None:
    """CSVマッピング情報を保存する。"""
    config_dir = Path.home() / ".gpts_launcher"
    config_dir.mkdir(exist_ok=True)
    mapping_file = config_dir / "csv_mappings.json"
    
    mappings: Dict[str, Dict[str, str]] = {}
    if mapping_file.exists():
        try:
            with mapping_file.open("r", encoding="utf-8") as f:
                mappings = json.load(f)
        except Exception:
            pass
    
    mappings[csv_filename] = mapping
    
    with mapping_file.open("w", encoding="utf-8") as f:
        json.dump(mappings, f, ensure_ascii=False, indent=2)


def load_csv_mapping(csv_filename: str) -> Optional[Dict[str, str]]:
    """保存されたCSVマッピング情報を読み込む。"""
    mapping_file = Path.home() / ".gpts_launcher" / "csv_mappings.json"
    if not mapping_file.exists():
        return None
    
    try:
        with mapping_file.open("r", encoding="utf-8") as f:
            mappings = json.load(f)
        return mappings.get(csv_filename)
    except Exception:
        return None


