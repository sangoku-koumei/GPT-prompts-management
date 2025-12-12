from __future__ import annotations

from typing import Iterable, List, Dict, Any
from pathlib import Path
import json

from .models import GptConfig, GptEntry


# デフォルトのキーワードルール（外部ファイルが無い場合に使用）
DEFAULT_KEYWORD_RULES = [
    {
        "keywords": ["英語", "英訳"],
        "tags": ["英語", "翻訳"],
        "category": "言語/英語",
        "workspaces": ["仕事", "学習"],
    },
    {
        "keywords": ["翻訳"],
        "tags": ["翻訳"],
        "category": "言語/翻訳",
        "workspaces": ["仕事", "学習"],
    },
    {
        "keywords": ["メール"],
        "tags": ["メール", "ビジネス"],
        "category": "仕事/メール",
        "workspaces": ["仕事"],
    },
    {
        "keywords": ["プログラミング", "コード"],
        "tags": ["プログラミング", "コード"],
        "category": "開発/一般",
        "workspaces": ["仕事", "学習"],
    },
    {
        "keywords": ["python"],
        "tags": ["Python", "プログラミング"],
        "category": "開発/Python",
        "workspaces": ["仕事", "学習"],
    },
    {
        "keywords": ["画像", "生成"],
        "tags": ["画像生成", "クリエイティブ"],
        "category": "クリエイティブ/画像",
        "workspaces": ["趣味", "仕事"],
    },
    {
        "keywords": ["企画", "アイデア"],
        "tags": ["企画", "アイデア出し"],
        "category": "発想/企画",
        "workspaces": ["仕事"],
    },
    {
        "keywords": ["学習", "勉強"],
        "tags": ["学習", "勉強"],
        "category": "学習/一般",
        "workspaces": ["学習"],
    },
]

_loaded_rules: List[Dict[str, Any]] | None = None


def _load_keyword_rules() -> List[Dict[str, Any]]:
    """
    キーワードルールを読み込む。

    優先順位:
    1. ユーザー設定: ~/.gpts_launcher/rules.json
    2. 組み込みデフォルト: DEFAULT_KEYWORD_RULES
    """
    global _loaded_rules
    if _loaded_rules is not None:
        return _loaded_rules

    config_dir = Path.home() / ".gpts_launcher"
    rules_path = config_dir / "rules.json"
    if rules_path.exists():
        try:
            with rules_path.open("r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                _loaded_rules = data
                return _loaded_rules
        except Exception:
            # 壊れている場合などはデフォルトにフォールバック
            pass

    _loaded_rules = DEFAULT_KEYWORD_RULES
    return _loaded_rules


def _normalize(text: str) -> str:
    return text.lower().strip()


# 除外するタグ（一般的すぎて分類に使えないタグ）
EXCLUDED_TAGS = {
    "ai", "gpt", "chatgpt", "assistant", "assistant", "bot", "ツール", "tool",
    "aiツール", "gptツール", "チャット", "chat", "アシスタント", "ボット"
}

def _filter_tags(tags: List[str]) -> List[str]:
    """一般的すぎるタグを除外。"""
    filtered = []
    for tag in tags:
        tag_lower = _normalize(tag)
        if tag_lower not in EXCLUDED_TAGS and len(tag.strip()) > 0:
            filtered.append(tag)
    return filtered


def classify_entry_by_keywords(entry: GptEntry) -> None:
    """1件の GPT に対して、キーワードベースでタグ・カテゴリ・ワークスペースを付与。"""
    # 名前、説明、指示文を結合（日本語対応）
    text = " ".join([entry.name, entry.description, entry.instructions])
    norm = _normalize(text)

    tags = set(entry.tags)
    workspaces = set(entry.workspaces)
    category = entry.category

    rules = _load_keyword_rules()
    for rule in rules:
        # すべてのキーワードが含まれている場合にマッチ（AND 条件）
        if all(_normalize(k) in norm for k in rule.get("keywords", [])):
            for t in rule.get("tags", []):
                tags.add(t)
            for w in rule.get("workspaces", []):
                workspaces.add(w)
            # まだカテゴリが設定されていない場合のみ付与（上書きはしない）
            if not category and rule.get("category"):
                category = rule["category"]

    # 一般的すぎるタグを除外
    tags = set(_filter_tags(list(tags)))
    
    entry.tags = sorted(tags)
    entry.workspaces = sorted(workspaces)
    entry.category = category


def classify_config_by_keywords(config: GptConfig) -> None:
    """設定全体に対してキーワード分類を再実行する。"""
    for entry in config.gpts:
        classify_entry_by_keywords(entry)


