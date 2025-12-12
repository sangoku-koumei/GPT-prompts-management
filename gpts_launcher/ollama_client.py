from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any, Dict, List, Optional, Tuple

import requests

from .models import GptEntry


def build_prompt(entry: GptEntry) -> str:
    """GPTエントリ1件から、カテゴリ・タグ推定用のプロンプトを生成。"""
    base = {
        "id": entry.id,
        "name": entry.name,
        "description": entry.description,
        "instructions": entry.instructions,
        "url": entry.url,
        "author": entry.author,
    }
    tool_json = json.dumps(base, ensure_ascii=False, indent=2)
    prompt = f"""
あなたはGPTツールを分類するアシスタントです。
以下のツール情報を読み、**このGPTが何をするGPTなのか**をしっかりと分析し、日本語で「用途カテゴリ」「タグ」「ワークスペース」を提案してください。

**重要な注意事項:**
1. 「AI」「GPT」「ChatGPT」「アシスタント」「ツール」などの一般的すぎるタグは絶対に使用しないでください
2. このGPTの**具体的な用途・機能**を表すタグを付けてください（例: 「英語翻訳」「メール作成」「コードレビュー」「画像生成」など）
3. 名前が日本語の場合も、その意味を理解して適切なタグを付けてください
4. タグは3〜5個程度、具体的で実用的なものにしてください

必ず次の形式のJSONだけを返してください（説明文などは書かないでください）:
{{
  "category": "文字列。例: '仕事/英語メール' など",
  "tags": ["タグ1", "タグ2", "..."],
  "workspaces": ["仕事", "学習", "趣味 などから適切なものを選ぶ（複数可）"]
}}

ツール情報:
{tool_json}
"""
    return prompt.strip()


def classify_entry_with_ollama(
    entry: GptEntry,
    model: str = "llama3.1",
    base_url: str = "http://localhost:11434",
    timeout: int = 120,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """
    Ollama に問い合わせて、カテゴリ・タグ・ワークスペースの候補を取得する。

    戻り値は (結果dict, エラーメッセージ) のタプル。
    成功時: ({"category": str, "tags": [str...], "workspaces": [str...]}, None)
    失敗時: (None, "エラーメッセージ")
    """
    # エントリに最低限の情報があるか確認
    if not entry.name and not entry.description:
        return None, "名前と説明が両方空です。分類できません。"
    
    prompt = build_prompt(entry)

    try:
        resp = requests.post(
            f"{base_url}/api/generate",
            json={"model": model, "prompt": prompt, "stream": False},
            timeout=timeout,
        )
    except requests.exceptions.ConnectionError:
        return None, f"Ollamaに接続できません。\n{base_url} が起動しているか確認してください。"
    except requests.exceptions.Timeout:
        return None, f"Ollamaへのリクエストがタイムアウトしました（{timeout}秒）。"
    except requests.exceptions.RequestException as e:
        return None, f"Ollamaへのリクエストエラー: {e}"

    if resp.status_code != 200:
        try:
            error_data = resp.json()
            error_msg = error_data.get("error", {}).get("message", "不明なエラー")
        except Exception:
            error_msg = f"HTTP {resp.status_code}"
        
        # HTTP 404の場合は、モデル名が間違っている可能性が高い
        if resp.status_code == 404:
            return (
                None,
                f"Ollama APIエラー: HTTP 404\n\n"
                f"モデル '{model}' が見つかりません。\n\n"
                f"確認方法:\n"
                f"1. コマンドプロンプトで 'ollama list' を実行してインストール済みモデルを確認\n"
                f"2. 設定画面でモデル名を正しい名前に変更\n"
                f"3. モデルがインストールされていない場合は 'ollama pull {model}' でインストール",
            )
        
        return None, f"Ollama APIエラー: HTTP {resp.status_code} - {error_msg}"

    try:
        data = resp.json()
    except Exception as e:
        return None, f"OllamaのレスポンスをJSONとして解析できませんでした: {e}"

    # Ollamaのレスポンス構造を確認
    # 通常は {"response": "テキスト"} の形式だが、場合によっては直接JSONが返ることもある
    parsed = None
    
    # まず、data自体が期待するJSON構造か確認
    if isinstance(data, dict) and ("category" in data or "tags" in data or "workspaces" in data):
        parsed = data
    else:
        # responseフィールドからテキストを取得
        text = data.get("response") or ""
        
        if not text:
            # responseがない場合、data全体を文字列として扱う
            text = json.dumps(data, ensure_ascii=False)
        
        # レスポンスから JSON 部分だけを抜き出す（モデルが前後に余計な文を付けても耐える）
        # 複数行のJSONに対応
        lines = text.split("\n")
        json_candidates = []
        
        # 方法1: {から}までを探す
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            json_str = text[start : end + 1]
            try:
                parsed = json.loads(json_str)
            except json.JSONDecodeError:
                json_candidates.append(json_str)
        
        # 方法2: 行ごとに見て、JSONらしい行を集める
        if parsed is None:
            json_lines = []
            brace_count = 0
            for line in lines:
                stripped = line.strip()
                if not stripped:
                    continue
                if stripped.startswith("{") or brace_count > 0:
                    json_lines.append(stripped)
                    brace_count += stripped.count("{") - stripped.count("}")
                    if brace_count == 0 and json_lines:
                        json_str = " ".join(json_lines)
                        try:
                            parsed = json.loads(json_str)
                            break
                        except json.JSONDecodeError:
                            json_candidates.append(json_str)
                            json_lines = []
                            brace_count = 0
        
        # 方法3: すべての行を結合して試す
        if parsed is None and json_candidates:
            for candidate in json_candidates:
                # 余計な文字を除去して再試行
                cleaned = candidate.strip()
                # 最初の{から最後の}まで
                start = cleaned.find("{")
                end = cleaned.rfind("}")
                if start != -1 and end != -1:
                    cleaned = cleaned[start : end + 1]
                    try:
                        parsed = json.loads(cleaned)
                        break
                    except json.JSONDecodeError:
                        continue
        
        if parsed is None:
            return None, (
                f"OllamaのレスポンスにJSONが見つかりませんでした。\n\n"
                f"レスポンス全体: {json.dumps(data, ensure_ascii=False, indent=2)[:1000]}"
            )

    # 型をざっくり整える
    category = str(parsed.get("category") or "").strip()
    tags_raw = parsed.get("tags") or []
    workspaces_raw = parsed.get("workspaces") or []

    tags = [str(t).strip() for t in tags_raw if str(t).strip()]
    workspaces = [str(w).strip() for w in workspaces_raw if str(w).strip()]

    # 一般的すぎるタグを除外
    EXCLUDED_TAGS = {
        "ai", "gpt", "chatgpt", "assistant", "bot", "ツール", "tool",
        "aiツール", "gptツール", "チャット", "chat", "アシスタント", "ボット"
    }
    
    def normalize_tag(tag: str) -> str:
        return tag.lower().strip()
    
    filtered_tags = [
        t for t in tags
        if normalize_tag(t) not in EXCLUDED_TAGS and len(t.strip()) > 0
    ]

    return {
        "category": category,
        "tags": filtered_tags,
        "workspaces": workspaces,
    }, None


def list_ollama_models(
    base_url: str = "http://localhost:11434",
    timeout: int = 10,
) -> Tuple[Optional[List[str]], Optional[str]]:
    """
    Ollamaにインストール済みのモデル一覧を取得する。

    戻り値: (モデル名のリスト, エラーメッセージ)
    成功時: (["llama3.1", "mistral", ...], None)
    失敗時: (None, "エラーメッセージ")
    """
    try:
        resp = requests.get(
            f"{base_url}/api/tags",
            timeout=timeout,
        )
    except requests.exceptions.ConnectionError:
        return None, f"Ollamaに接続できません。\n{base_url} が起動しているか確認してください。"
    except requests.exceptions.Timeout:
        return None, f"Ollamaへのリクエストがタイムアウトしました（{timeout}秒）。"
    except requests.exceptions.RequestException as e:
        return None, f"Ollamaへのリクエストエラー: {e}"

    if resp.status_code != 200:
        return None, f"Ollama APIエラー: HTTP {resp.status_code}"

    try:
        data = resp.json()
    except Exception as e:
        return None, f"OllamaのレスポンスをJSONとして解析できませんでした: {e}"

    models = data.get("models", [])
    model_names = [m.get("name", "") for m in models if m.get("name")]
    
    return model_names, None


def test_ollama_connection(
    base_url: str = "http://localhost:11434",
    timeout: int = 10,
) -> Optional[str]:
    """
    Ollamaへの接続をテストする。

    戻り値: エラーメッセージ（成功時はNone）
    """
    try:
        resp = requests.get(
            f"{base_url}/api/tags",
            timeout=timeout,
        )
        if resp.status_code == 200:
            return None
        else:
            return f"HTTP {resp.status_code}"
    except requests.exceptions.ConnectionError:
        return f"Ollamaに接続できません。\n{base_url} が起動しているか確認してください。"
    except requests.exceptions.Timeout:
        return f"Ollamaへのリクエストがタイムアウトしました（{timeout}秒）。"
    except requests.exceptions.RequestException as e:
        return f"Ollamaへのリクエストエラー: {e}"


