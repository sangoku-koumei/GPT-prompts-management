# GPTs分類ツール 拡張機能 概要

## 説明
ChatGPTで閲覧・作成したGPTをブラウザ拡張で管理するツール。ローカルストレージ保存、Python版（`gpts_launcher`）とJSON互換、スクレイプ取り込み、検索・タグ付け・統計を備える。

## 主な機能
- 一覧管理（テーブル/カード切替）
- 検索/フィルタ/ソート
  - 全文検索（タイトル/説明/指示文/タグ/カテゴリ/ワークスペース）
  - タグAND/ORフィルタ、カテゴリ指定、テーブル指定、スター/ピン絞り込み
  - ソート（最終使用/使用回数/タイトル/ID/タグ）
- 取り込み
  - 現在のタブのGPTを単体取り込み
  - ChatGPTサイドバーのGPTを一括取り込み
  - ページ内に表示されているGPT一覧を一括取り込み（My GPTsなど）
  - 取り込み結果は新規/既存件数を表示、`extra.importedAt` と `extra.source` を付与
- 編集/削除/コピー
  - スター/ピン切替、URLコピー、編集、削除、テーブル割当
- インポート/エクスポート
  - JSONのみ（Python版と互換スキーマ）
  - 重複はURL優先で上書き、無い場合はIDで判定
- 統計
  - 総件数/スター件数/ピン件数、タグ上位
- サイドパネル対応（Chrome/Edge）
  - テーブル単位で名前ボタン表示、選択中のみ上部に表示（詳細/編集、ダブルクリックで開く）

## データスキーマ（互換）
- ルート: `version`, `settings`, `gpts[]`
- `GptEntry`:
  - 基本: `id`, `name`, `description`, `instructions`, `url`, `author`
  - 分類: `tags[]`, `category`, `workspaces[]`, `extra.table`
  - フラグ: `favorite`, `pinned`
  - 使用履歴: `usage.lastUsedAt (ISO)`, `usage.count`
  - 拡張: `extra`（`importedAt`, `source`, `table` など）
- 日付: ISO文字列 `"YYYY-MM-DDTHH:MM:SS.sssZ"`
- 設定: `settings.tables`（テーブル名の配列）

## 権限
- `storage`: ローカル保存
- `scripting` + `activeTab`: GPTページ/サイドバー/一覧のDOMスクレイプ
- `clipboardWrite`: URLコピー
- `tabs`: 新規タブオープン（`window.open`で足りれば不要だが現状許可）
- `sidePanel`: サイドパネル表示（Chrome/Edge）
- ホスト許可: `https://chat.openai.com/*`, `https://chatgpt.com/*`

## 使い方（概要）
1. 拡張を読み込み（`extension/` を「パッケージ化されていない拡張機能」で指定）。
2. 拡張アイコン → サイドパネルまたはポップアップ → 「管理画面を開く」。
3. 取り込み:
   - 単体: GPTページを開き「現在のタブを取り込み」。
   - 一括: サイドバー表示中に「サイドバー全件」、My GPTs等の一覧表示中に「このページ全件」。
4. 検索/フィルタ/ソート、スター/ピン、テーブル割当、編集/削除/コピーは管理画面で操作。
5. JSONエクスポート/インポートでPython版と相互運用。

## 留意点
- DOM構造が変わるとスクレイプが失敗する場合があります。失敗時はページを再表示して再試行してください。
- データは `storage.local` のみ。外部送信なし（権限はストア説明で理由を明記）。







