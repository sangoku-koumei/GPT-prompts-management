from __future__ import annotations

import platform
from typing import Dict, List, Optional, Tuple

try:
    import psutil
except ImportError:
    psutil = None


# Ollamaでダウンロード可能な一般的なモデル一覧
AVAILABLE_MODELS = [
    # Qwenシリーズ
    {"name": "qwen3-vl:8b", "display_name": "Qwen3-VL 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "マルチモーダル（画像+テキスト）対応", "speed": "普通", "quality": "高"},
    {"name": "qwen3-vl:4b", "display_name": "Qwen3-VL 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "軽量マルチモーダル", "speed": "高速", "quality": "良好"},
    {"name": "qwen3-vl:30b", "display_name": "Qwen3-VL 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "高精度マルチモーダル", "speed": "遅い", "quality": "最高"},
    {"name": "qwen3:30b", "display_name": "Qwen3 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "高精度テキスト生成", "speed": "遅い", "quality": "最高"},
    {"name": "qwen3:8b", "display_name": "Qwen3 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "バランス型。多言語対応", "speed": "普通", "quality": "高"},
    {"name": "qwen3:4b", "display_name": "Qwen3 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "軽量で高速", "speed": "高速", "quality": "良好"},
    {"name": "qwen3-coder:30b", "display_name": "Qwen3-Coder 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "プログラミング特化（高精度）", "speed": "遅い", "quality": "最高（コード）"},
    # DeepSeekシリーズ
    {"name": "deepseek-r1:8b", "display_name": "DeepSeek R1 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "推論能力が高い", "speed": "普通", "quality": "高"},
    # Llamaシリーズ
    {"name": "llama3", "display_name": "Llama 3（最新）", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "Meta製。最新版", "speed": "普通", "quality": "高"},
    # LLaVA（マルチモーダル）
    {"name": "llava", "display_name": "LLaVA（マルチモーダル）", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "画像理解に強い", "speed": "普通", "quality": "高（画像）"},
    # GPT-OSSシリーズ
    {"name": "gpt-oss:120b", "display_name": "GPT-OSS 120B", "min_memory_gb": 64, "recommended_memory_gb": 128, "description": "超大規模モデル", "speed": "非常に遅い", "quality": "最高"},
    {"name": "gpt-oss:20b", "display_name": "GPT-OSS 20B", "min_memory_gb": 16, "recommended_memory_gb": 32, "description": "大規模モデル", "speed": "遅い", "quality": "最高"},
    # Gemmaシリーズ
    {"name": "gemma3:27b", "display_name": "Gemma 3 27B", "min_memory_gb": 16, "recommended_memory_gb": 32, "description": "Google製。高精度", "speed": "遅い", "quality": "最高"},
    {"name": "gemma3:12b", "display_name": "Gemma 3 12B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "Google製。バランス型", "speed": "普通", "quality": "高"},
    {"name": "gemma3:4b", "display_name": "Gemma 3 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "Google製。軽量", "speed": "高速", "quality": "良好"},
    {"name": "gemma3:1b", "display_name": "Gemma 3 1B", "min_memory_gb": 2, "recommended_memory_gb": 4, "description": "Google製。最小", "speed": "最速", "quality": "基本"},
]

# Ollamaでダウンロード可能なモデル一覧（推奨選定に使用）
AVAILABLE_MODELS = [
    # Qwenシリーズ
    {"name": "qwen3-vl:8b", "display_name": "Qwen3-VL 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "マルチモーダル（画像+テキスト）対応", "speed": "普通", "quality": "高"},
    {"name": "qwen3-vl:4b", "display_name": "Qwen3-VL 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "軽量マルチモーダル", "speed": "高速", "quality": "良好"},
    {"name": "qwen3-vl:30b", "display_name": "Qwen3-VL 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "高精度マルチモーダル", "speed": "遅い", "quality": "最高"},
    {"name": "qwen3:30b", "display_name": "Qwen3 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "高精度テキスト生成", "speed": "遅い", "quality": "最高"},
    {"name": "qwen3:8b", "display_name": "Qwen3 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "バランス型。多言語対応", "speed": "普通", "quality": "高"},
    {"name": "qwen3:4b", "display_name": "Qwen3 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "軽量で高速", "speed": "高速", "quality": "良好"},
    {"name": "qwen3-coder:30b", "display_name": "Qwen3-Coder 30B", "min_memory_gb": 20, "recommended_memory_gb": 32, "description": "プログラミング特化（高精度）", "speed": "遅い", "quality": "最高（コード）"},
    # DeepSeekシリーズ
    {"name": "deepseek-r1:8b", "display_name": "DeepSeek R1 8B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "推論能力が高い", "speed": "普通", "quality": "高"},
    # Llamaシリーズ
    {"name": "llama3", "display_name": "Llama 3（最新）", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "Meta製。最新版", "speed": "普通", "quality": "高"},
    # LLaVA（マルチモーダル）
    {"name": "llava", "display_name": "LLaVA（マルチモーダル）", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "画像理解に強い", "speed": "普通", "quality": "高（画像）"},
    # GPT-OSSシリーズ
    {"name": "gpt-oss:120b", "display_name": "GPT-OSS 120B", "min_memory_gb": 64, "recommended_memory_gb": 128, "description": "超大規模モデル", "speed": "非常に遅い", "quality": "最高"},
    {"name": "gpt-oss:20b", "display_name": "GPT-OSS 20B", "min_memory_gb": 16, "recommended_memory_gb": 32, "description": "大規模モデル", "speed": "遅い", "quality": "最高"},
    # Gemmaシリーズ
    {"name": "gemma3:27b", "display_name": "Gemma 3 27B", "min_memory_gb": 16, "recommended_memory_gb": 32, "description": "Google製。高精度", "speed": "遅い", "quality": "最高"},
    {"name": "gemma3:12b", "display_name": "Gemma 3 12B", "min_memory_gb": 8, "recommended_memory_gb": 16, "description": "Google製。バランス型", "speed": "普通", "quality": "高"},
    {"name": "gemma3:4b", "display_name": "Gemma 3 4B", "min_memory_gb": 4, "recommended_memory_gb": 8, "description": "Google製。軽量", "speed": "高速", "quality": "良好"},
    {"name": "gemma3:1b", "display_name": "Gemma 3 1B", "min_memory_gb": 2, "recommended_memory_gb": 4, "description": "Google製。最小", "speed": "最速", "quality": "基本"},
]

# 一般的なOllamaモデルの推奨要件（メモリベース）
MODEL_REQUIREMENTS = [
    {
        "name": "llama3.2:1b",
        "display_name": "Llama 3.2 1B（最小）",
        "min_memory_gb": 2,
        "recommended_memory_gb": 4,
        "description": "最も軽量。低スペックPC向け。",
        "speed": "最速",
        "quality": "基本",
    },
    {
        "name": "llama3.2:3b",
        "display_name": "Llama 3.2 3B",
        "min_memory_gb": 4,
        "recommended_memory_gb": 8,
        "description": "軽量で高速。中程度の性能。",
        "speed": "高速",
        "quality": "良好",
    },
    {
        "name": "llama3.1:8b",
        "display_name": "Llama 3.1 8B",
        "min_memory_gb": 8,
        "recommended_memory_gb": 16,
        "description": "バランス型。一般的な用途に最適。",
        "speed": "普通",
        "quality": "高",
    },
    {
        "name": "llama3.1",
        "display_name": "Llama 3.1 70B（最大）",
        "min_memory_gb": 40,
        "recommended_memory_gb": 64,
        "description": "最高性能。高スペックPC向け。",
        "speed": "遅い",
        "quality": "最高",
    },
    {
        "name": "mistral:7b",
        "display_name": "Mistral 7B",
        "min_memory_gb": 8,
        "recommended_memory_gb": 16,
        "description": "Llama 3.1 8Bと同等。多言語対応が強い。",
        "speed": "普通",
        "quality": "高",
    },
    {
        "name": "codellama:7b",
        "display_name": "CodeLlama 7B",
        "min_memory_gb": 8,
        "recommended_memory_gb": 16,
        "description": "プログラミング特化。コード生成に強い。",
        "speed": "普通",
        "quality": "高（コード）",
    },
    {
        "name": "phi3:mini",
        "display_name": "Phi-3 Mini",
        "min_memory_gb": 4,
        "recommended_memory_gb": 8,
        "description": "軽量で高性能。Microsoft製。",
        "speed": "高速",
        "quality": "良好",
    },
]


def get_system_info() -> Dict[str, any]:
    """システム情報を取得する。"""
    info: Dict[str, any] = {
        "cpu": platform.processor() or "不明",
        "platform": platform.system(),
        "memory_total_gb": None,
        "memory_available_gb": None,
        "has_psutil": psutil is not None,
    }

    if psutil:
        try:
            memory = psutil.virtual_memory()
            info["memory_total_gb"] = round(memory.total / (1024**3), 1)
            info["memory_available_gb"] = round(memory.available / (1024**3), 1)
        except Exception:
            pass

    return info


def recommend_models(memory_gb: Optional[float] = None) -> Tuple[List[Dict[str, any]], str]:
    """
    PC環境に基づいて推奨モデルを返す。
    画像で確認したモデルも含めて、メモリ容量に基づいて推奨する。

    戻り値: (推奨モデルリスト, システム情報テキスト)
    """
    system_info = get_system_info()
    
    if memory_gb is None:
        memory_gb = system_info.get("memory_total_gb")
    
    # すべての利用可能なモデルを統合（重複除去）
    all_models_dict = {}
    for model in MODEL_REQUIREMENTS + AVAILABLE_MODELS:
        name = model["name"]
        if name not in all_models_dict:
            all_models_dict[name] = model
    
    # メモリ容量順にソート
    all_models = sorted(all_models_dict.values(), key=lambda m: m["min_memory_gb"])
    
    if memory_gb is None:
        # メモリ情報が取得できない場合、軽量モデルを推奨
        recommended = [m for m in all_models if m["min_memory_gb"] <= 8][:5]
        return (
            recommended,
            (
                f"システム情報:\n"
                f"CPU: {system_info['cpu']}\n"
                f"OS: {system_info['platform']}\n"
                f"メモリ: 取得できませんでした（psutilが必要）\n\n"
                f"推奨: 軽量モデルから試してください。"
            ),
        )

    # メモリ容量に基づいて推奨モデルを選ぶ
    # 実行可能なモデルの中から、バランスの良いものを選ぶ
    available_models = [m for m in all_models if memory_gb >= m["min_memory_gb"]]
    
    if not available_models:
        # メモリが足りない場合、最小モデルを推奨
        recommended = [all_models[0]]
    else:
        # メモリ容量に応じて、軽量・中規模・大規模からバランスよく選ぶ
        recommended = []
        
        # 軽量モデル（4GB以下）
        light_models = [m for m in available_models if m["min_memory_gb"] <= 4]
        if light_models:
            recommended.append(light_models[0])  # 最小のもの
        
        # 中規模モデル（8GB程度）
        medium_models = [m for m in available_models if 4 < m["min_memory_gb"] <= 16]
        if medium_models:
            # メモリ容量の50-80%程度を使えるモデルを選ぶ
            target_memory = memory_gb * 0.6
            best_medium = min(medium_models, key=lambda m: abs(m["min_memory_gb"] - target_memory))
            if best_medium not in recommended:
                recommended.append(best_medium)
        
        # 大規模モデル（16GB以上、かつメモリが32GB以上の場合）
        if memory_gb >= 32:
            large_models = [m for m in available_models if m["min_memory_gb"] > 16]
            if large_models:
                recommended.append(large_models[0])  # 最小の大規模モデル
        
        # 最低でも1つは推薦
        if not recommended:
            recommended = [available_models[0]]
        
        # 最大5つまで
        recommended = recommended[:5]

    # システム情報テキストを生成
    info_text = (
        f"システム情報:\n"
        f"CPU: {system_info['cpu']}\n"
        f"OS: {system_info['platform']}\n"
        f"総メモリ: {memory_gb} GB\n"
    )
    
    if system_info.get("memory_available_gb"):
        info_text += f"利用可能メモリ: {system_info['memory_available_gb']} GB\n"
    
    info_text += f"\n推奨モデル（メモリ容量に基づく）:\n"
    for i, model in enumerate(recommended[:5], 1):  # 最大5つまで
        status = "⭐ 最推奨" if i == 1 else ""
        info_text += (
            f"\n{i}. {model['display_name']} ({model['name']}) {status}\n"
            f"   必要メモリ: {model['min_memory_gb']}GB以上（推奨: {model['recommended_memory_gb']}GB）\n"
            f"   速度: {model['speed']} | 品質: {model['quality']}\n"
            f"   {model['description']}\n"
        )

    return recommended, info_text

