from __future__ import annotations

import json
import webbrowser
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PySide6.QtCore import Qt, QObject, QEvent
from PySide6.QtGui import QColor
from PySide6.QtGui import QAction, QKeySequence
from PySide6.QtWidgets import (
    QAbstractItemView,
    QApplication,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFormLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMainWindow,
    QMessageBox,
    QProgressDialog,
    QPushButton,
    QScrollArea,
    QSplitter,
    QTabWidget,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from .classification import classify_config_by_keywords, classify_entry_by_keywords
from .importers import (
    get_csv_columns,
    load_csv_mapping,
    load_from_csv_with_mapping,
    save_csv_mapping,
)
from .models import GptConfig, GptEntry
from .ollama_client import (
    classify_entry_with_ollama,
    list_ollama_models,
    test_ollama_connection,
)
from .search import filter_gpts, simple_keyword_match
from .storage import load_config, merge_configs, save_config
from .system_info import get_system_info, recommend_models


class CsvMappingDialog(QDialog):
    """CSVカラムマッピング用のダイアログ。"""

    def __init__(self, csv_columns: List[str], saved_mapping: Optional[Dict[str, str]] = None, parent=None):
        super().__init__(parent)
        self.setWindowTitle("CSVカラムマッピング")
        self.setMinimumWidth(500)
        
        layout = QVBoxLayout(self)
        
        info = QLabel("CSVの各カラムを、GPTのどのフィールドに対応させるか選択してください。")
        layout.addWidget(info)
        
        form = QFormLayout()
        self.mappings: Dict[str, QComboBox] = {}
        
        field_names = ["name", "url", "author", "description", "instructions", "tags", "category", "workspaces"]
        field_labels = {
            "name": "名前",
            "url": "URL",
            "author": "作者",
            "description": "説明",
            "instructions": "指示文",
            "tags": "タグ",
            "category": "カテゴリ",
            "workspaces": "ワークスペース",
        }
        
        for field in field_names:
            combo = QComboBox()
            combo.addItem("（未選択）", "")
            for col in csv_columns:
                combo.addItem(col, col)
            form.addRow(field_labels[field] + ":", combo)
            self.mappings[field] = combo
            
            # 保存済みマッピングがあれば適用
            if saved_mapping and field in saved_mapping:
                csv_col = saved_mapping[field]
                for i in range(combo.count()):
                    if combo.itemData(i) == csv_col:
                        combo.setCurrentIndex(i)
                        break
        
        layout.addLayout(form)
        
        buttons = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addWidget(buttons)
    
    def get_mapping(self) -> Dict[str, str]:
        """マッピング結果を返す。"""
        result = {}
        for field, combo in self.mappings.items():
            csv_col = combo.currentData()
            if csv_col:
                result[field] = csv_col
        return result


class OllamaModelSelectionDialog(QDialog):
    """Ollamaモデル選択・推薦表示用のダイアログ。"""

    def __init__(self, recommended_models: List[Dict[str, Any]], installed_models: List[str], parent=None):
        super().__init__(parent)
        self.setWindowTitle("Ollamaモデル推薦")
        self.setMinimumWidth(600)
        
        layout = QVBoxLayout(self)
        
        info = QLabel("PC環境に適したモデルを推薦します。")
        layout.addWidget(info)
        
        text = QLabel()
        text.setWordWrap(True)
        text.setTextFormat(Qt.RichText)
        
        lines = ["<h3>推奨モデル:</h3>"]
        for i, model in enumerate(recommended_models[:5], 1):
            status = "⭐ 最推奨" if i == 1 else ""
            lines.append(
                f"<b>{i}. {model['display_name']} ({model['name']}) {status}</b><br>"
                f"必要メモリ: {model['min_memory_gb']}GB以上（推奨: {model['recommended_memory_gb']}GB）<br>"
                f"速度: {model['speed']} | 品質: {model['quality']}<br>"
                f"{model['description']}<br><br>"
            )
        
        if installed_models:
            lines.append("<h3>インストール済みモデル:</h3>")
            for model in installed_models:
                lines.append(f"• {model}<br>")
        
        text.setText("".join(lines))
        layout.addWidget(text)
        
        buttons = QDialogButtonBox(QDialogButtonBox.Ok)
        buttons.accepted.connect(self.accept)
        layout.addWidget(buttons)


class TableManagementDialog(QDialog):
    """テーブル管理用のダイアログ。"""

    def __init__(self, tables: List[str], parent=None):
        super().__init__(parent)
        self.setWindowTitle("テーブル管理")
        self.setMinimumWidth(400)
        
        layout = QVBoxLayout(self)
        
        info = QLabel("テーブル一覧（削除すると、そのテーブルに割り当てられたGPTのテーブル情報も削除されます）:")
        layout.addWidget(info)
        
        self.table_list = QListWidget()
        self.table_list.addItems(tables)
        layout.addWidget(self.table_list)
        
        button_layout = QHBoxLayout()
        self.add_button = QPushButton("追加")
        self.add_button.clicked.connect(self._add_table)
        self.remove_button = QPushButton("削除")
        self.remove_button.clicked.connect(self._remove_table)
        button_layout.addWidget(self.add_button)
        button_layout.addWidget(self.remove_button)
        layout.addLayout(button_layout)
        
        buttons = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addWidget(buttons)
        
        self.result_tables = tables.copy()
    
    def _add_table(self):
        text, ok = QInputDialog.getText(self, "テーブル名を入力", "テーブル名:")
        if ok and text.strip():
            name = text.strip()
            if name not in self.result_tables:
                self.result_tables.append(name)
                self.table_list.addItem(name)
    
    def _remove_table(self):
        current = self.table_list.currentItem()
        if current:
            name = current.text()
            self.result_tables.remove(name)
            self.table_list.takeItem(self.table_list.row(current))
    
    def get_tables(self) -> List[str]:
        return self.result_tables.copy()


class MainWindow(QMainWindow):
    """GPTランチャーのメインウィンドウ。"""

    def __init__(self, config_path: Path) -> None:
        super().__init__()
        self.setWindowTitle("GPTs分類ランチャー")
        self.resize(1000, 600)

        self._config_path = config_path
        self._config: GptConfig = load_config(config_path)
        self.entries: List[GptEntry] = self._config.gpts.copy()
        self._filtered_entries: List[GptEntry] = []  # フィルタ後のリストを保持
        self._current_selected_tag: Optional[str] = None
        self._selected_table_name: Optional[str] = None  # クイックアクセスで選択中のテーブル
        self._current_quick_entry: Optional[GptEntry] = None  # クイックアクセスで編集中のエントリ
        self._quick_access_mode: bool = True  # クイックアクセスモード（お気に入り・ピン留めのみ）

        self._create_widgets()
        self._create_menu()
        self._refresh_table_filter()
        self._refresh_quick_access()  # デフォルトはクイックアクセス

    # region UI 構築
    def _create_widgets(self) -> None:
        central = QWidget()
        self.setCentralWidget(central)

        main_layout = QVBoxLayout(central)

        # 検索バー
        search_layout = QHBoxLayout()
        self.search_edit = QLineEdit()
        self.search_edit.setPlaceholderText("キーワードで検索（名前・説明・タグなど）...")
        self.search_edit.textChanged.connect(self._on_search_changed)
        search_layout.addWidget(QLabel("検索:"))
        search_layout.addWidget(self.search_edit)
        
        # テーブルフィルタ
        search_layout.addWidget(QLabel("テーブル:"))
        self.table_filter_combo = QComboBox()
        self.table_filter_combo.addItem("すべて", "")
        self.table_filter_combo.currentIndexChanged.connect(self._on_search_changed)
        search_layout.addWidget(self.table_filter_combo)

        # タグごとの優先ソート用コンボボックス
        self.tag_priority_combo = QComboBox()
        self.tag_priority_combo.addItem("なし", None)
        self.tag_priority_combo.currentIndexChanged.connect(self._on_tag_priority_changed)
        search_layout.addWidget(QLabel("タグ優先:"))
        search_layout.addWidget(self.tag_priority_combo)

        main_layout.addLayout(search_layout)

        # モード切り替えボタン
        mode_layout = QHBoxLayout()
        self.quick_access_button = QPushButton("⭐ クイックアクセス")
        self.quick_access_button.setCheckable(True)
        self.quick_access_button.setChecked(True)
        self.quick_access_button.clicked.connect(self._switch_to_quick_access)
        self.all_gpts_button = QPushButton("📋 全GPTs一覧")
        self.all_gpts_button.setCheckable(True)
        self.all_gpts_button.clicked.connect(self._switch_to_all_gpts)
        mode_layout.addWidget(self.quick_access_button)
        mode_layout.addWidget(self.all_gpts_button)
        mode_layout.addStretch()
        main_layout.addLayout(mode_layout)

        # タブウィジェットで2つのモードを分ける
        self.tab_widget = QTabWidget()
        self.tab_widget.currentChanged.connect(self._on_tab_changed)
        main_layout.addWidget(self.tab_widget)

        # タブ1: クイックアクセス（お気に入り・ピン留めのみ、シンプル表示）
        self.quick_access_tab = self._create_quick_access_tab()
        self.tab_widget.addTab(self.quick_access_tab, "⭐ クイックアクセス")

        # タブ2: 全GPTs一覧（編集機能付き）
        self.all_gpts_tab = self._create_all_gpts_tab()
        self.tab_widget.addTab(self.all_gpts_tab, "📋 全GPTs一覧")

        # デフォルトはクイックアクセス
        self.tab_widget.setCurrentIndex(0)
        self._quick_access_mode = True

    def _create_quick_access_tab(self) -> QWidget:
        """クイックアクセスタブを作成（テーブル別表示）。"""
        tab = QWidget()
        main_layout = QHBoxLayout(tab)
        main_layout.setContentsMargins(5, 5, 5, 5)
        main_layout.setSpacing(5)

        # 左：詳細表示エリア（上部）
        left_widget = QWidget()
        left_widget.setFixedWidth(300)
        left_layout = QVBoxLayout(left_widget)
        left_layout.setContentsMargins(0, 0, 0, 0)

        # 詳細表示（編集可能）
        left_layout.addWidget(QLabel("名前:"))
        self.quick_detail_name_edit = QLineEdit()
        self.quick_detail_name_edit.setStyleSheet("font-weight: bold; font-size: 11pt;")
        left_layout.addWidget(self.quick_detail_name_edit)
        
        left_layout.addWidget(QLabel("説明:"))
        from PySide6.QtWidgets import QTextEdit
        self.quick_detail_desc_edit = QTextEdit()
        self.quick_detail_desc_edit.setMaximumHeight(80)
        left_layout.addWidget(self.quick_detail_desc_edit)
        
        left_layout.addWidget(QLabel("作者:"))
        self.quick_detail_author_edit = QLineEdit()
        left_layout.addWidget(self.quick_detail_author_edit)
        
        left_layout.addWidget(QLabel("URL:"))
        self.quick_detail_url_label = QLabel("-")
        self.quick_detail_url_label.setWordWrap(True)
        self.quick_detail_url_label.setOpenExternalLinks(True)
        left_layout.addWidget(self.quick_detail_url_label)
        
        # テーブル選択
        table_select_layout = QHBoxLayout()
        table_select_layout.addWidget(QLabel("テーブル:"))
        self.quick_detail_table_combo = QComboBox()
        self.quick_detail_table_combo.setEditable(True)
        self.quick_detail_table_combo.setInsertPolicy(QComboBox.NoInsert)
        table_select_layout.addWidget(self.quick_detail_table_combo)
        self.quick_detail_table_clear_button = QPushButton("解除")
        self.quick_detail_table_clear_button.clicked.connect(self._clear_quick_table)
        table_select_layout.addWidget(self.quick_detail_table_clear_button)
        left_layout.addLayout(table_select_layout)
        
        # タグ編集（ドラッグアンドドロップ対応）
        left_layout.addWidget(QLabel("タグ:"))
        self.quick_detail_tags_list = QListWidget()
        self.quick_detail_tags_list.setDragDropMode(QAbstractItemView.InternalMove)
        self.quick_detail_tags_list.setDefaultDropAction(Qt.MoveAction)
        self.quick_detail_tags_list.setSelectionMode(QAbstractItemView.SingleSelection)
        self.quick_detail_tags_list.setFlow(QListWidget.LeftToRight)
        self.quick_detail_tags_list.setWrapping(True)
        self.quick_detail_tags_list.setFixedHeight(80)
        self.quick_detail_tags_list.setEditTriggers(
            QAbstractItemView.DoubleClicked | QAbstractItemView.EditKeyPressed
        )
        left_layout.addWidget(self.quick_detail_tags_list)
        
        # タグ追加エリア
        tag_add_layout = QHBoxLayout()
        self.quick_detail_tag_combo = QComboBox()
        self.quick_detail_tag_combo.setEditable(True)
        self.quick_detail_tag_combo.setInsertPolicy(QComboBox.NoInsert)
        self.quick_detail_tag_combo.setPlaceholderText("タグを選択または入力")
        self.quick_detail_tag_combo.installEventFilter(self)
        tag_add_layout.addWidget(self.quick_detail_tag_combo)
        self.quick_detail_tag_add_button = QPushButton("追加")
        self.quick_detail_tag_add_button.clicked.connect(self._add_quick_tag)
        tag_add_layout.addWidget(self.quick_detail_tag_add_button)
        self.quick_detail_tag_remove_button = QPushButton("削除")
        self.quick_detail_tag_remove_button.clicked.connect(self._remove_quick_tag)
        tag_add_layout.addWidget(self.quick_detail_tag_remove_button)
        left_layout.addLayout(tag_add_layout)
        
        # 保存ボタン
        self.quick_save_button = QPushButton("保存")
        self.quick_save_button.clicked.connect(self._save_quick_detail)
        left_layout.addWidget(self.quick_save_button)
        
        left_layout.addStretch()

        # 中央：選択したテーブルのGPTs一覧
        center_widget = QWidget()
        center_layout = QVBoxLayout(center_widget)
        center_layout.setContentsMargins(0, 0, 0, 0)

        # GPTs一覧（リスト形式、複数選択可能）
        self.quick_gpts_list = QListWidget()
        self.quick_gpts_list.setAlternatingRowColors(True)
        self.quick_gpts_list.setSelectionMode(QAbstractItemView.ExtendedSelection)  # 複数選択可能
        self.quick_gpts_list.itemDoubleClicked.connect(self._on_quick_gpt_double_clicked)
        self.quick_gpts_list.itemSelectionChanged.connect(self._on_quick_gpt_selection_changed)
        # Enterキーで選択中のGPTを開く
        self.quick_gpts_list.installEventFilter(self)
        center_layout.addWidget(self.quick_gpts_list)

        # 右：テーブル一覧（縦一列、色分け）
        right_widget = QWidget()
        right_widget.setFixedWidth(150)
        right_layout = QVBoxLayout(right_widget)
        right_layout.setContentsMargins(0, 0, 0, 0)

        right_label = QLabel("テーブル")
        right_label.setStyleSheet("font-weight: bold; font-size: 12pt; padding: 5px;")
        right_layout.addWidget(right_label)

        self.quick_table_list = QListWidget()
        self.quick_table_list.setSelectionMode(QAbstractItemView.SingleSelection)
        self.quick_table_list.itemClicked.connect(self._on_quick_table_selected)
        right_layout.addWidget(self.quick_table_list)

        # レイアウトに追加
        main_layout.addWidget(left_widget, 0)  # 左：詳細（固定幅）
        main_layout.addWidget(center_widget, 1)  # 中央：GPTs一覧（拡張）
        main_layout.addWidget(right_widget, 0)  # 右：テーブル一覧（固定幅）

        return tab

    def _create_all_gpts_tab(self) -> QWidget:
        """全GPTs一覧タブを作成（編集機能付き）。"""
        tab = QWidget()
        layout = QVBoxLayout(tab)

        # 上: 詳細ビュー（コンパクト、編集可能）
        detail_widget = QWidget()
        detail_widget.setMaximumHeight(180)  # 高さを制限
        detail_layout = QVBoxLayout(detail_widget)
        detail_layout.setContentsMargins(5, 5, 5, 5)
        detail_layout.setSpacing(3)

        # 1行目: 名前・説明（横並び）
        row1_layout = QHBoxLayout()
        row1_layout.addWidget(QLabel("名前:"))
        self.detail_name_edit = QLineEdit()
        self.detail_name_edit.setStyleSheet("font-weight: bold;")
        row1_layout.addWidget(self.detail_name_edit, 1)
        row1_layout.addWidget(QLabel("説明:"))
        from PySide6.QtWidgets import QTextEdit
        self.detail_desc_edit = QTextEdit()
        self.detail_desc_edit.setMaximumHeight(35)
        row1_layout.addWidget(self.detail_desc_edit, 2)
        detail_layout.addLayout(row1_layout)

        # 2行目: 作者・URL・テーブル（横並び）
        row2_layout = QHBoxLayout()
        row2_layout.addWidget(QLabel("作者:"))
        self.detail_author_edit = QLineEdit()
        row2_layout.addWidget(self.detail_author_edit, 1)
        row2_layout.addWidget(QLabel("URL:"))
        self.detail_url_label = QLabel("-")
        self.detail_url_label.setOpenExternalLinks(True)
        row2_layout.addWidget(self.detail_url_label, 1)
        row2_layout.addWidget(QLabel("テーブル:"))
        self.table_combo = QComboBox()
        self.table_combo.setEditable(True)
        self.table_combo.setInsertPolicy(QComboBox.NoInsert)
        self.table_combo.setMaximumWidth(120)
        row2_layout.addWidget(self.table_combo)
        self.clear_table_button = QPushButton("解除")
        self.clear_table_button.setMaximumWidth(50)
        self.clear_table_button.clicked.connect(self._clear_table)
        row2_layout.addWidget(self.clear_table_button)
        detail_layout.addLayout(row2_layout)

        # 3行目: タグ編集（コンパクト）
        row3_layout = QHBoxLayout()
        row3_layout.addWidget(QLabel("タグ:"))
        self.tags_list = QListWidget()
        self.tags_list.setDragDropMode(QAbstractItemView.InternalMove)
        self.tags_list.setDefaultDropAction(Qt.MoveAction)
        self.tags_list.setSelectionMode(QAbstractItemView.SingleSelection)
        self.tags_list.setFlow(QListWidget.LeftToRight)
        self.tags_list.setWrapping(True)
        self.tags_list.setMaximumHeight(45)
        self.tags_list.setEditTriggers(
            QAbstractItemView.DoubleClicked | QAbstractItemView.EditKeyPressed
        )
        row3_layout.addWidget(self.tags_list, 2)
        
        # タグ追加用ComboBoxとボタン
        self.tag_combo = QComboBox()
        self.tag_combo.setEditable(True)
        self.tag_combo.setInsertPolicy(QComboBox.NoInsert)
        self.tag_combo.setMaximumWidth(100)
        self.tag_combo.installEventFilter(self)
        row3_layout.addWidget(self.tag_combo)
        self.add_tag_button = QPushButton("+")
        self.add_tag_button.setMaximumWidth(25)
        self.add_tag_button.clicked.connect(self._add_tag_from_combo)
        row3_layout.addWidget(self.add_tag_button)
        self.remove_tag_button = QPushButton("-")
        self.remove_tag_button.setMaximumWidth(25)
        self.remove_tag_button.clicked.connect(self._remove_selected_tag)
        row3_layout.addWidget(self.remove_tag_button)
        detail_layout.addLayout(row3_layout)

        # 4行目: アクションボタン（横並び、コンパクト）
        row4_layout = QHBoxLayout()
        self.toggle_fav_button = QPushButton("★")
        self.toggle_fav_button.setMaximumWidth(35)
        self.toggle_fav_button.setToolTip("お気に入り切替")
        self.toggle_fav_button.clicked.connect(self._toggle_favorite)
        row4_layout.addWidget(self.toggle_fav_button)
        
        self.toggle_pin_button = QPushButton("📌")
        self.toggle_pin_button.setMaximumWidth(35)
        self.toggle_pin_button.setToolTip("ピン留め切替")
        self.toggle_pin_button.clicked.connect(self._toggle_pinned)
        row4_layout.addWidget(self.toggle_pin_button)
        
        self.ollama_button = QPushButton("🤖")
        self.ollama_button.setMaximumWidth(35)
        self.ollama_button.setToolTip("Ollamaで自動分類")
        self.ollama_button.clicked.connect(self._run_ollama_for_selected)
        row4_layout.addWidget(self.ollama_button)
        
        self.open_button = QPushButton("🌐")
        self.open_button.setMaximumWidth(35)
        self.open_button.setToolTip("ブラウザで開く")
        self.open_button.clicked.connect(self._open_in_browser)
        row4_layout.addWidget(self.open_button)
        
        self.save_button = QPushButton("💾")
        self.save_button.setMaximumWidth(35)
        self.save_button.setToolTip("保存")
        self.save_button.clicked.connect(self._save_all_detail)
        row4_layout.addWidget(self.save_button)
        
        row4_layout.addStretch()
        detail_layout.addLayout(row4_layout)

        layout.addWidget(detail_widget)

        # 下: GPT一覧テーブル（大きく表示、ソート機能付き）
        self.table = QTableWidget()
        self.table.setColumnCount(6)
        self.table.setHorizontalHeaderLabels(["名前", "タグ1", "タグ2", "タグ3", "タグ4", "タグ5"])
        self.table.setSelectionBehavior(QTableWidget.SelectRows)
        self.table.setSelectionMode(QTableWidget.SingleSelection)
        self.table.cellClicked.connect(self._on_table_cell_clicked)
        self.table.itemSelectionChanged.connect(self._on_table_selection_changed)
        # ソート機能を有効化（ヘッダークリックでソート）
        self.table.setSortingEnabled(True)
        layout.addWidget(self.table, 1)  # 残りのスペースをすべて使用
        
        return tab

    def _create_menu(self) -> None:
        menubar = self.menuBar()

        file_menu = menubar.addMenu("ファイル")

        import_action = QAction("JSONインポート...", self)
        import_action.triggered.connect(self._import_json)
        file_menu.addAction(import_action)

        csv_import_action = QAction("CSVインポート...", self)
        csv_import_action.triggered.connect(self._import_csv)
        file_menu.addAction(csv_import_action)

        export_action = QAction("JSONエクスポート...", self)
        export_action.triggered.connect(self._export_json)
        file_menu.addAction(export_action)

        save_action = QAction("保存", self)
        save_action.setShortcut(QKeySequence("Ctrl+S"))
        save_action.triggered.connect(self._save_config)
        file_menu.addAction(save_action)

        settings_menu = menubar.addMenu("設定")
        settings_action = QAction("設定...", self)
        settings_action.triggered.connect(self._show_settings)
        settings_menu.addAction(settings_action)

        # ツールメニュー: キーワード分類の再実行
        tools_menu = menubar.addMenu("ツール")
        classify_action = QAction("キーワード分類を再実行", self)
        classify_action.triggered.connect(self._run_keyword_classification)
        tools_menu.addAction(classify_action)

        ollama_all_action = QAction("Ollamaで全件を分類", self)
        ollama_all_action.triggered.connect(self._run_ollama_for_all)
        tools_menu.addAction(ollama_all_action)

        tools_menu.addSeparator()

        table_manage_action = QAction("テーブル管理...", self)
        table_manage_action.triggered.connect(self._manage_tables)
        tools_menu.addAction(table_manage_action)

        remove_no_url_action = QAction("URLがないGPTを一括削除", self)
        remove_no_url_action.triggered.connect(self._remove_entries_without_url)
        tools_menu.addAction(remove_no_url_action)

        help_menu = menubar.addMenu("ヘルプ")
        help_action = QAction("使い方", self)
        help_action.triggered.connect(self._show_help)
        help_menu.addAction(help_action)

    # endregion

    # region イベントハンドラ
    def eventFilter(self, obj, event) -> bool:
        """Enterキーで選択中のGPTを開く、またはタグを追加。"""
        from PySide6.QtGui import QKeyEvent
        if obj == self.quick_gpts_list and event.type() == QEvent.KeyPress:
            key_event = QKeyEvent(event)
            if key_event.key() == Qt.Key_Return or key_event.key() == Qt.Key_Enter:
                current_item = self.quick_gpts_list.currentItem()
                if current_item:
                    self._on_quick_gpt_double_clicked(current_item)
                    return True
        elif obj == self.quick_detail_tag_combo and event.type() == QEvent.KeyPress:
            key_event = QKeyEvent(event)
            if key_event.key() == Qt.Key_Return or key_event.key() == Qt.Key_Enter:
                self._add_quick_tag()
                return True
        elif obj == self.tag_combo and event.type() == QEvent.KeyPress:
            key_event = QKeyEvent(event)
            if key_event.key() == Qt.Key_Return or key_event.key() == Qt.Key_Enter:
                self._add_tag_from_combo()
                return True
        return super().eventFilter(obj, event)
    def _on_tab_changed(self, index: int) -> None:
        """タブが変更されたときの処理。"""
        if index == 0:
            self._quick_access_mode = True
            self.quick_access_button.setChecked(True)
            self.all_gpts_button.setChecked(False)
            self._refresh_quick_access()
        else:
            self._quick_access_mode = False
            self.quick_access_button.setChecked(False)
            self.all_gpts_button.setChecked(True)
            self._refresh_list()

    def _switch_to_quick_access(self) -> None:
        """クイックアクセスモードに切り替え。"""
        self.tab_widget.setCurrentIndex(0)

    def _switch_to_all_gpts(self) -> None:
        """全GPTs一覧モードに切り替え。"""
        self.tab_widget.setCurrentIndex(1)

    def _on_search_changed(self) -> None:
        if self._quick_access_mode:
            self._refresh_quick_access()
        else:
            self._refresh_list()

    def _on_tag_priority_changed(self) -> None:
        self._current_selected_tag = self.tag_priority_combo.currentData()
        self._refresh_list()

    def _on_quick_table_selected(self, item: QListWidgetItem) -> None:
        """テーブルが選択されたとき、そのテーブルのGPTsを表示。"""
        table_name = item.data(Qt.UserRole)
        self._selected_table_name = table_name  # Noneの場合は"すべて"
        self._refresh_quick_access_gpts()

    def _on_quick_gpt_selection_changed(self) -> None:
        """GPTが選択されたとき、詳細を表示。"""
        current_item = self.quick_gpts_list.currentItem()
        if current_item:
            entry = current_item.data(Qt.UserRole)
            if entry:
                self._show_quick_detail(entry)

    def _on_quick_gpt_double_clicked(self, item: QListWidgetItem) -> None:
        """GPTがダブルクリックされたとき、複数タブで開く。"""
        entry = item.data(Qt.UserRole)
        if entry and entry.url:
            # 複数選択されている場合はすべて開く
            selected_items = self.quick_gpts_list.selectedItems()
            if len(selected_items) > 1:
                # 複数選択時はすべて開く
                for selected_item in selected_items:
                    selected_entry = selected_item.data(Qt.UserRole)
                    if selected_entry and selected_entry.url:
                        webbrowser.open_new_tab(selected_entry.url)
                        self._mark_used(selected_entry)
            else:
                # 単一選択時は通常通り開く
                webbrowser.open(entry.url)
                self._mark_used(entry)

    def _on_table_cell_clicked(self, row: int, col: int) -> None:
        if 0 <= row < len(self._filtered_entries):
            entry = self._filtered_entries[row]
            self._show_entry_detail(entry)
    
    def _on_table_selection_changed(self) -> None:
        """テーブルの行選択が変更されたときの処理。"""
        entry = self._current_entry()
        if entry:
            self._show_entry_detail(entry)

    def _on_table_changed(self, text: str) -> None:
        """テーブルが変更されたときの処理（保存は手動で行う）。"""
        entry = self._current_entry()
        if not entry:
            return
        if text.strip():
            entry.extra["table"] = text.strip()
        else:
            entry.extra.pop("table", None)

    # endregion

    # region データ操作
    def _current_entry(self) -> Optional[GptEntry]:
        """現在選択中のGPTエントリを返す。"""
        current_row = self.table.currentRow()
        if 0 <= current_row < len(self._filtered_entries):
            return self._filtered_entries[current_row]
        return None

    def _refresh_quick_access(self) -> None:
        """クイックアクセス用のUIを更新（テーブル一覧とGPTs一覧）。"""
        self._refresh_quick_table_list()
        self._refresh_quick_access_gpts()

    def _refresh_quick_table_list(self) -> None:
        """テーブル一覧を更新（右側のリスト）。"""
        self.quick_table_list.clear()
        
        # すべてのテーブルを取得
        tables = self._config.settings.get("tables", []) or []
        
        # テーブルごとの色を定義（最大10色）
        colors = [
            "#FFE5E5", "#E5F3FF", "#E5FFE5", "#FFF5E5", "#F0E5FF",
            "#FFE5F0", "#E5FFFF", "#FFFFE5", "#E5E5FF", "#FFE5FF"
        ]
        
        # "すべて"を追加
        all_item = QListWidgetItem("すべて")
        all_item.setData(Qt.UserRole, None)
        self.quick_table_list.addItem(all_item)
        
        # 各テーブルを追加（色分け）
        for i, table_name in enumerate(tables):
            item = QListWidgetItem(table_name)
            item.setData(Qt.UserRole, table_name)
            # 色を設定
            color = colors[i % len(colors)]
            item.setBackground(QColor(color))
            self.quick_table_list.addItem(item)
        
        # 最初のテーブルを選択（なければ"すべて"）
        if len(tables) > 0:
            self.quick_table_list.setCurrentRow(1)  # "すべて"の次
            self._selected_table_name = tables[0]
        else:
            self.quick_table_list.setCurrentRow(0)  # "すべて"
            self._selected_table_name = None

    def _refresh_quick_access_gpts(self) -> None:
        """選択中のテーブルのGPTsを表示（中央のリスト）。"""
        query = self.search_edit.text()
        
        # 選択中のテーブルのGPTsをフィルタ
        if self._selected_table_name:
            filtered = [e for e in self.entries if e.extra.get("table") == self._selected_table_name]
        else:
            # "すべて"が選択されている場合は、テーブルが割り当てられているGPTsを表示
            tables = self._config.settings.get("tables", []) or []
            filtered = [e for e in self.entries if e.extra.get("table") in tables]
        
        # 検索クエリでフィルタ
        if query:
            filtered = [e for e in filtered if simple_keyword_match(e, query)]
        
        # ソート: ピン留め > お気に入り > 使用回数 > 名前
        def sort_key(e: GptEntry) -> tuple:
            pinned = 0 if e.pinned else 1
            favorite = 0 if e.favorite else 1
            usage_count = -e.usage.count
            name = e.name.lower()
            return (pinned, favorite, usage_count, name)
        
        filtered.sort(key=sort_key)
        
        # リストを更新
        self.quick_gpts_list.clear()
        for entry in filtered:
            item = QListWidgetItem(entry.name)
            item.setData(Qt.UserRole, entry)
            # ピン留め・お気に入りの表示
            display_text = entry.name
            if entry.pinned:
                display_text = "📌 " + display_text
            if entry.favorite:
                display_text = "★ " + display_text
            item.setText(display_text)
            self.quick_gpts_list.addItem(item)
        
        # 最初のGPTを選択して詳細表示
        if len(filtered) > 0:
            self.quick_gpts_list.setCurrentRow(0)
            self._show_quick_detail(filtered[0])

    def _show_quick_detail(self, entry: GptEntry) -> None:
        """クイックアクセス用の詳細表示を更新。"""
        self._current_quick_entry = entry  # 現在編集中のエントリを保存
        self.quick_detail_name_edit.setText(entry.name)
        self.quick_detail_desc_edit.setPlainText(entry.description or "")
        self.quick_detail_author_edit.setText(entry.author or "")
        if entry.url:
            self.quick_detail_url_label.setText(f'<a href="{entry.url}">{entry.url}</a>')
        else:
            self.quick_detail_url_label.setText("-")
        
        # テーブル選択を更新
        self._refresh_quick_table_combo()
        current_table = entry.extra.get("table", "")
        if current_table:
            for i in range(self.quick_detail_table_combo.count()):
                if self.quick_detail_table_combo.itemText(i) == current_table:
                    self.quick_detail_table_combo.setCurrentIndex(i)
                    break
            else:
                self.quick_detail_table_combo.setEditText(current_table)
        else:
            self.quick_detail_table_combo.setEditText("")
        
        # タグリストを更新
        self.quick_detail_tags_list.clear()
        for tag in entry.tags:
            item = QListWidgetItem(tag)
            self.quick_detail_tags_list.addItem(item)
        
        # タグ選択ComboBoxを更新
        self._refresh_quick_tag_combo()

    def _refresh_quick_table_combo(self) -> None:
        """クイックアクセス用のテーブルComboBoxを更新。"""
        current_text = self.quick_detail_table_combo.currentText()
        self.quick_detail_table_combo.clear()
        tables = self._config.settings.get("tables", []) or []
        for table in tables:
            self.quick_detail_table_combo.addItem(table, table)
        # 現在のテキストを復元（編集可能なので）
        if current_text:
            self.quick_detail_table_combo.setEditText(current_text)

    def _refresh_quick_tag_combo(self) -> None:
        """クイックアクセス用のタグ選択ComboBoxを更新。"""
        # 既存のタグ一覧を取得
        all_tags = set()
        for e in self.entries:
            all_tags.update(e.tags)
        sorted_tags = sorted(all_tags)
        
        current_text = self.quick_detail_tag_combo.currentText()
        self.quick_detail_tag_combo.clear()
        self.quick_detail_tag_combo.addItem("（新規タグを入力）", "")
        for tag in sorted_tags:
            self.quick_detail_tag_combo.addItem(tag, tag)
        
        # 現在のテキストを復元（編集可能なので）
        if current_text:
            self.quick_detail_tag_combo.setEditText(current_text)

    def _add_quick_tag(self) -> None:
        """タグを追加。"""
        tag_text = self.quick_detail_tag_combo.currentText().strip()
        if not tag_text or tag_text == "（新規タグを入力）":
            return
        
        # 既に存在するかチェック
        for i in range(self.quick_detail_tags_list.count()):
            if self.quick_detail_tags_list.item(i).text() == tag_text:
                return  # 既に存在する
        
        item = QListWidgetItem(tag_text)
        self.quick_detail_tags_list.addItem(item)

    def _remove_quick_tag(self) -> None:
        """選択中のタグを削除。"""
        current = self.quick_detail_tags_list.currentItem()
        if current:
            self.quick_detail_tags_list.takeItem(self.quick_detail_tags_list.row(current))

    def _clear_quick_table(self) -> None:
        """テーブルを解除。"""
        self.quick_detail_table_combo.setEditText("")

    def _save_quick_detail(self) -> None:
        """クイックアクセスの詳細を保存。"""
        if not hasattr(self, '_current_quick_entry') or not self._current_quick_entry:
            return
        
        entry = self._current_quick_entry
        
        # 値を更新
        entry.name = self.quick_detail_name_edit.text().strip()
        entry.description = self.quick_detail_desc_edit.toPlainText().strip()
        entry.author = self.quick_detail_author_edit.text().strip()
        
        # タグを更新（リストから取得）
        tags = []
        for i in range(self.quick_detail_tags_list.count()):
            item = self.quick_detail_tags_list.item(i)
            tag_text = item.text().strip()
            if tag_text:
                tags.append(tag_text)
        entry.tags = tags
        
        # テーブルを更新
        table_text = self.quick_detail_table_combo.currentText().strip()
        if table_text:
            entry.extra["table"] = table_text
            # テーブルが設定に存在しない場合は追加
            tables = self._config.settings.get("tables", []) or []
            if table_text not in tables:
                tables.append(table_text)
                self._config.settings["tables"] = sorted(tables)
                self._refresh_quick_table_list()
                self._refresh_table_filter()  # 検索バーのテーブルフィルタも更新
        else:
            entry.extra.pop("table", None)
        
        # 保存
        try:
            save_config(self._config_path, self._config)
            # リストを更新
            self._refresh_quick_access_gpts()
            QMessageBox.information(self, "保存完了", "詳細情報を保存しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"保存に失敗しました: {e}")

    def _refresh_list(self) -> None:
        """現在の検索条件に合わせてリストを再描画（全GPTs一覧用）。"""
        query = self.search_edit.text()
        selected_table = self.table_filter_combo.currentData() or None
        filtered = filter_gpts(self.entries, query, table=selected_table)

        # ソート: ピン留め > お気に入り > タグ優先位置 > 使用回数 > 名前
        def sort_key(e: GptEntry) -> tuple:
            pinned = 0 if e.pinned else 1
            favorite = 0 if e.favorite else 1
            tag_pos = 999
            if self._current_selected_tag:
                if self._current_selected_tag in e.tags:
                    tag_pos = e.tags.index(self._current_selected_tag)
            usage_count = -e.usage.count
            name = e.name.lower()
            return (pinned, favorite, tag_pos, usage_count, name)

        filtered.sort(key=sort_key)

        # フィルタ後のリストを保持
        self._filtered_entries = filtered

        # ソート機能を一時的に無効化（データ設定中）
        was_sorting_enabled = self.table.isSortingEnabled()
        self.table.setSortingEnabled(False)
        
        self.table.setRowCount(len(filtered))
        for i, entry in enumerate(filtered):
            self.table.setItem(i, 0, QTableWidgetItem(entry.name))
            for j in range(5):
                tag = entry.tags[j] if j < len(entry.tags) else ""
                self.table.setItem(i, j + 1, QTableWidgetItem(tag))
        
        # ソート機能を再有効化
        self.table.setSortingEnabled(was_sorting_enabled)

        # タグ優先コンボボックスを更新
        self._update_tag_priority_combo()
        
        # 行選択変更時にも詳細表示を更新
        if len(filtered) > 0 and self.table.currentRow() < 0:
            self.table.selectRow(0)
            if filtered:
                self._show_entry_detail(filtered[0])

    def _update_tag_priority_combo(self) -> None:
        """タグ優先コンボボックスの選択肢を更新。"""
        all_tags = set()
        for e in self.entries:
            all_tags.update(e.tags)
        sorted_tags = sorted(all_tags)

        current_selected = self.tag_priority_combo.currentData()
        # シグナルを一時的にブロックして再帰を防ぐ
        self.tag_priority_combo.blockSignals(True)
        try:
            self.tag_priority_combo.clear()
            self.tag_priority_combo.addItem("なし", None)
            for tag in sorted_tags:
                self.tag_priority_combo.addItem(tag, tag)
                if tag == current_selected:
                    self.tag_priority_combo.setCurrentIndex(self.tag_priority_combo.count() - 1)
        finally:
            self.tag_priority_combo.blockSignals(False)

    def _show_entry_detail(self, entry: GptEntry) -> None:
        """エントリの詳細を表示エリアに表示（編集可能）。"""
        self._current_all_entry = entry  # 現在編集中のエントリを保存
        
        # 編集可能なフィールドに値を設定
        self.detail_name_edit.setText(entry.name)
        self.detail_desc_edit.setPlainText(entry.description or "")
        self.detail_author_edit.setText(entry.author or "")
        if entry.url:
            self.detail_url_label.setText(f'<a href="{entry.url}">{entry.url}</a>')
        else:
            self.detail_url_label.setText("-")

        # タグリストを更新
        self.tags_list.clear()
        for tag in entry.tags:
            item = QListWidgetItem(tag)
            self.tags_list.addItem(item)

        # タグ選択ComboBoxを更新
        self._refresh_all_tag_combo()

        # テーブルComboBoxを更新
        self._refresh_table_combo()
        current_table = entry.extra.get("table", "")
        if current_table:
            for i in range(self.table_combo.count()):
                if self.table_combo.itemText(i) == current_table:
                    self.table_combo.setCurrentIndex(i)
                    break
            else:
                self.table_combo.setEditText(current_table)
        else:
            self.table_combo.setEditText("")

    def _refresh_table_combo(self) -> None:
        """テーブルComboBoxの選択肢を更新（設定から取得）。"""
        self.table_combo.clear()
        tables = self._config.settings.get("tables", []) or []
        for table in tables:
            self.table_combo.addItem(table, table)

    def _refresh_table_filter(self) -> None:
        """テーブルフィルタComboBoxの選択肢を更新。"""
        self.table_filter_combo.clear()
        self.table_filter_combo.addItem("すべて", "")
        tables = self._config.settings.get("tables", []) or []
        for table in tables:
            self.table_filter_combo.addItem(table, table)

    def _refresh_all_tag_combo(self) -> None:
        """全GPT一覧用のタグ選択ComboBoxを更新。"""
        # 既存のタグ一覧を取得
        all_tags = set()
        for e in self.entries:
            all_tags.update(e.tags)
        sorted_tags = sorted(all_tags)
        
        current_text = self.tag_combo.currentText()
        self.tag_combo.clear()
        self.tag_combo.addItem("（新規タグを入力）", "")
        for tag in sorted_tags:
            self.tag_combo.addItem(tag, tag)
        
        # 現在のテキストを復元（編集可能なので）
        if current_text:
            self.tag_combo.setEditText(current_text)

    def _add_tag_from_combo(self) -> None:
        """タグ選択ComboBoxからタグを追加。"""
        tag_text = self.tag_combo.currentText().strip()
        if not tag_text or tag_text == "（新規タグを入力）":
            return
        
        # 既に存在するかチェック
        for i in range(self.tags_list.count()):
            if self.tags_list.item(i).text() == tag_text:
                return  # 既に存在する
        
        item = QListWidgetItem(tag_text)
        self.tags_list.addItem(item)

    def _save_all_detail(self) -> None:
        """全GPT一覧の詳細を保存。"""
        if not hasattr(self, '_current_all_entry') or not self._current_all_entry:
            return
        
        entry = self._current_all_entry
        
        # 値を更新
        entry.name = self.detail_name_edit.text().strip()
        entry.description = self.detail_desc_edit.toPlainText().strip()
        entry.author = self.detail_author_edit.text().strip()
        
        # タグを更新（リストから取得）
        tags = []
        for i in range(self.tags_list.count()):
            item = self.tags_list.item(i)
            tag_text = item.text().strip()
            if tag_text:
                tags.append(tag_text)
        entry.tags = tags
        
        # テーブルを更新
        table_text = self.table_combo.currentText().strip()
        if table_text:
            entry.extra["table"] = table_text
            # テーブルが設定に存在しない場合は追加
            tables = self._config.settings.get("tables", []) or []
            if table_text not in tables:
                tables.append(table_text)
                self._config.settings["tables"] = sorted(tables)
                self._refresh_table_filter()
        else:
            entry.extra.pop("table", None)
        
        # 保存
        try:
            save_config(self._config_path, self._config)
            # リストを更新
            self._refresh_list()
            QMessageBox.information(self, "保存完了", "詳細情報を保存しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"保存に失敗しました: {e}")

    def _remove_selected_tag(self) -> None:
        """選択中のタグを削除。"""
        current = self.tags_list.currentItem()
        if current:
            self.tags_list.takeItem(self.tags_list.row(current))

    def _toggle_favorite(self) -> None:
        entry = self._current_entry()
        if entry:
            entry.favorite = not entry.favorite
            if self._quick_access_mode:
                self._refresh_quick_access()
            else:
                self._refresh_list()
            try:
                save_config(self._config_path, self._config)
            except Exception:
                pass

    def _toggle_pinned(self) -> None:
        entry = self._current_entry()
        if entry:
            entry.pinned = not entry.pinned
            if self._quick_access_mode:
                self._refresh_quick_access()
            else:
                self._refresh_list()
            try:
                save_config(self._config_path, self._config)
            except Exception:
                pass

    def _clear_table(self) -> None:
        """選択中のGPTからテーブルを解除。"""
        entry = self._current_entry()
        if not entry:
            return
        entry.extra.pop("table", None)
        self.table_combo.setEditText("")
        try:
            save_config(self._config_path, self._config)
        except Exception:
            pass

    def _mark_used(self, entry: GptEntry) -> None:
        """使用履歴を更新。"""
        entry.usage.count += 1
        entry.usage.last_used_at = datetime.now()
        try:
            save_config(self._config_path, self._config)
        except Exception:
            pass

    def _open_in_browser(self) -> None:
        """選択中のGPTをブラウザで開く。"""
        entry = self._current_entry()
        if not entry or not entry.url:
            QMessageBox.warning(self, "エラー", "URLが設定されていません。")
            return
        webbrowser.open(entry.url)
        self._mark_used(entry)


    # endregion

    # region インポート/エクスポート
    def _import_json(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "JSONファイルを選択", "", "JSON (*.json)")
        if not path:
            return

        try:
            imported_config = load_config(Path(path))
            merge_configs(self._config, imported_config)
            self.entries = self._config.gpts.copy()
            self._refresh_table_filter()
            self._refresh_list()
            save_config(self._config_path, self._config)
            QMessageBox.information(self, "インポート完了", f"{len(imported_config.gpts)}件のGPTをインポートしました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"インポートに失敗しました: {e}")

    def _import_csv(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "CSVファイルを選択", "", "CSV (*.csv)")
        if not path:
            return

        csv_path = Path(path)
        csv_filename = csv_path.name

        # CSVカラムを取得
        csv_columns = get_csv_columns(csv_path)
        if not csv_columns:
            QMessageBox.warning(self, "エラー", "CSVファイルのカラムを読み取れませんでした。")
            return

        # 保存済みマッピングを読み込み
        saved_mapping = load_csv_mapping(csv_filename)

        # マッピングダイアログを表示
        dialog = CsvMappingDialog(csv_columns, saved_mapping, self)
        if dialog.exec() != QDialog.Accepted:
            return

        mapping = dialog.get_mapping()
        if not mapping.get("name"):
            QMessageBox.warning(self, "エラー", "「名前」カラムのマッピングが必須です。")
            return

        # マッピングを保存
        save_csv_mapping(csv_filename, mapping)

        # CSVを読み込み
        try:
            imported_entries, actual_columns = load_from_csv_with_mapping(csv_path, mapping)
            
            # 一時的なGptConfigを作成してマージ
            imported_config = GptConfig(gpts=imported_entries)
            merge_configs(self._config, imported_config)
            self.entries = self._config.gpts.copy()
            self._refresh_table_filter()
            self._refresh_list()
            save_config(self._config_path, self._config)
            
            # インポート結果サマリー
            url_count = sum(1 for e in imported_entries if e.url)
            author_count = sum(1 for e in imported_entries if e.author)
            desc_count = sum(1 for e in imported_entries if e.description)
            inst_count = sum(1 for e in imported_entries if e.instructions)
            
            msg = (
                f"インポート完了:\n"
                f"新規/マージ: {len(imported_entries)}件\n"
                f"URLあり: {url_count}件\n"
                f"作者あり: {author_count}件\n"
                f"説明あり: {desc_count}件\n"
                f"指示文あり: {inst_count}件"
            )
            QMessageBox.information(self, "インポート完了", msg)
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"CSVインポートに失敗しました: {e}")

    def _export_json(self) -> None:
        path, _ = QFileDialog.getSaveFileName(self, "JSONファイルを保存", "", "JSON (*.json)")
        if not path:
            return

        try:
            save_config(Path(path), self._config)
            QMessageBox.information(self, "エクスポート完了", f"{path} に保存しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"エクスポートに失敗しました: {e}")

    def _save_config(self) -> None:
        try:
            save_config(self._config_path, self._config)
            QMessageBox.information(self, "保存完了", "設定を保存しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"保存に失敗しました: {e}")

    # endregion

    # region Ollama
    def _run_ollama_for_selected(self) -> None:
        """選択中のGPTに対してOllama分類を実行。"""
        entry = self._current_entry()
        if not entry:
            QMessageBox.warning(self, "エラー", "GPTを選択してください。")
            return

        self._apply_ollama_to_entry(entry)
        self._refresh_list()
        self._show_entry_detail(entry)

    def _run_ollama_for_all(self) -> None:
        """全GPTに対してOllama分類を実行（プログレスバー付き）。"""
        if not self.entries:
            QMessageBox.information(self, "情報", "分類するGPTがありません。")
            return

        # 前処理: 1件だけテストして接続確認
        test_entry = self.entries[0]
        settings = self._config.settings or {}
        model = str(settings.get("ollamaModel", "llama3.1"))
        base_url = str(settings.get("ollamaBaseUrl", "http://localhost:11434"))
        timeout = int(settings.get("ollamaTimeout", "120"))

        result, error = classify_entry_with_ollama(test_entry, model, base_url, timeout)
        if error:
            QMessageBox.critical(
                self,
                "Ollama接続エラー",
                f"Ollamaへの接続テストに失敗しました:\n\n{error}\n\n"
                "Ollamaが起動しているか、設定が正しいか確認してください。",
            )
            return

        # プログレスバーを表示
        progress = QProgressDialog("Ollamaで分類中...", "キャンセル", 0, len(self.entries), self)
        progress.setWindowModality(Qt.WindowModal)
        progress.setMinimumDuration(0)

        success_count = 0
        total = len(self.entries)
        for i, entry in enumerate(self.entries):
            if progress.wasCanceled():
                break
            progress.setValue(i)
            percent = int((i + 1) / total * 100) if total > 0 else 0
            progress.setLabelText(f"Ollamaで分類中... ({i+1}/{total}, {percent}%) - {entry.name}")
            QApplication.processEvents()

            result, error = self._apply_ollama_to_entry(entry)
            if result:
                success_count += 1

        progress.setValue(len(self.entries))
        self._refresh_list()

        QMessageBox.information(
            self,
            "分類完了",
            f"全{len(self.entries)}件中、{success_count}件の分類が完了しました。",
        )

    def _apply_ollama_to_entry(self, entry: GptEntry) -> Tuple[bool, Optional[str]]:
        """1件のエントリにOllama分類を適用。"""
        settings = self._config.settings or {}
        model = str(settings.get("ollamaModel", "llama3.1"))
        base_url = str(settings.get("ollamaBaseUrl", "http://localhost:11434"))
        timeout = int(settings.get("ollamaTimeout", "120"))

        result, error = classify_entry_with_ollama(entry, model, base_url, timeout)
        if error:
            return False, error

        # タグ1-3は空欄のみ補完、タグ4-5は上書き
        current_tags = entry.tags[:5] if len(entry.tags) >= 5 else entry.tags + [""] * (5 - len(entry.tags))
        ollama_tags = result.get("tags", [])[:5]

        new_tags = []
        for i in range(5):
            if i < 3:
                # タグ1-3: 空欄のみOllamaで補完
                if current_tags[i]:
                    new_tags.append(current_tags[i])
                elif ollama_tags:
                    new_tags.append(ollama_tags.pop(0))
                else:
                    new_tags.append("")
            else:
                # タグ4-5: Ollamaで上書き
                if ollama_tags:
                    new_tags.append(ollama_tags.pop(0))
                else:
                    new_tags.append("")

        entry.tags = [t for t in new_tags if t]  # 空文字を除去

        if result.get("category") and not entry.category:
            entry.category = result["category"]

        if result.get("workspaces"):
            entry.workspaces = sorted(set(entry.workspaces) | set(result["workspaces"]))

        try:
            save_config(self._config_path, self._config)
        except Exception:
            pass

        return True, None

    # endregion

    # region 設定・その他
    def _show_settings(self) -> None:
        """設定ダイアログを表示。"""
        dialog = QDialog(self)
        dialog.setWindowTitle("設定")
        dialog.setMinimumWidth(500)

        layout = QVBoxLayout(dialog)

        form = QFormLayout()

        settings = self._config.settings or {}

        # Ollamaモデル選択（ComboBox）
        ollama_model_combo = QComboBox()
        ollama_model_combo.setEditable(True)
        ollama_model_combo.setInsertPolicy(QComboBox.NoInsert)

        # 推奨モデルを追加
        try:
            system_info = get_system_info()
            recommended, _ = recommend_models(system_info)
            if recommended:
                ollama_model_combo.addItem("💡 推奨モデル", "")
                for model in recommended[:5]:
                    ollama_model_combo.addItem(f"  {model['display_name']} ({model['name']})", model["name"])
        except Exception:
            pass

        # インストール済みモデルも取得して追加
        base_url = str(settings.get("ollamaBaseUrl", "http://localhost:11434"))
        installed_models, _ = list_ollama_models(base_url=base_url)
        if installed_models:
            ollama_model_combo.addItem("📦 インストール済みモデル", "")
            for model_name in installed_models:
                ollama_model_combo.addItem(f"  {model_name}", model_name)

        # 現在の設定値を設定
        current_model = str(settings.get("ollamaModel", "llama3.1"))
        found = False
        for i in range(ollama_model_combo.count()):
            if ollama_model_combo.itemData(i) == current_model:
                ollama_model_combo.setCurrentIndex(i)
                found = True
                break
        if not found:
            ollama_model_combo.setEditText(current_model)

        ollama_base_url_edit = QLineEdit()
        ollama_timeout_edit = QLineEdit()

        ollama_base_url_edit.setText(str(settings.get("ollamaBaseUrl", "http://localhost:11434")))
        ollama_timeout_edit.setText(str(settings.get("ollamaTimeout", "120")))

        form.addRow("Ollamaモデル名:", ollama_model_combo)
        form.addRow("OllamaベースURL:", ollama_base_url_edit)
        form.addRow("タイムアウト（秒）:", ollama_timeout_edit)

        layout.addLayout(form)

        # ボタンレイアウト
        button_layout = QVBoxLayout()

        recommend_button = QPushButton("PC環境に適したモデルを推薦")
        recommend_button.clicked.connect(
            lambda: self._show_recommended_models(ollama_model_combo)
        )
        button_layout.addWidget(recommend_button)

        button_row = QHBoxLayout()

        list_models_button = QPushButton("インストール済みモデル一覧を更新")
        list_models_button.clicked.connect(
            lambda: self._refresh_model_combo(ollama_model_combo, ollama_base_url_edit)
        )
        button_row.addWidget(list_models_button)

        test_button = QPushButton("Ollama接続確認")
        test_button.clicked.connect(
            lambda: self._test_ollama_connection(
                ollama_model_combo.currentData() or ollama_model_combo.currentText(),
                ollama_base_url_edit.text(),
                ollama_timeout_edit.text(),
            )
        )
        button_row.addWidget(test_button)

        button_layout.addLayout(button_row)
        layout.addLayout(button_layout)

        buttons = QDialogButtonBox(QDialogButtonBox.Ok | QDialogButtonBox.Cancel)
        buttons.accepted.connect(dialog.accept)
        buttons.rejected.connect(dialog.reject)
        layout.addWidget(buttons)

        if dialog.exec() == QDialog.Accepted:
            model_value = ollama_model_combo.currentData() or ollama_model_combo.currentText()
            self._config.settings["ollamaModel"] = model_value
            self._config.settings["ollamaBaseUrl"] = ollama_base_url_edit.text()
            try:
                self._config.settings["ollamaTimeout"] = int(ollama_timeout_edit.text())
            except ValueError:
                self._config.settings["ollamaTimeout"] = 120
            try:
                save_config(self._config_path, self._config)
                QMessageBox.information(self, "設定保存", "設定を保存しました。")
            except Exception as e:
                QMessageBox.critical(self, "エラー", f"設定の保存に失敗しました: {e}")

    def _refresh_model_combo(self, combo: QComboBox, base_url_edit: QLineEdit) -> None:
        """モデルComboBoxを更新（インストール済みモデルを取得）。"""
        base_url = base_url_edit.text() or "http://localhost:11434"
        installed_models, error = list_ollama_models(base_url=base_url)
        if error:
            QMessageBox.warning(self, "エラー", f"モデル一覧の取得に失敗しました:\n{error}")
        elif installed_models:
            # 既存の「インストール済み」セクションを削除して再追加
            current_text = combo.currentText()
            current_data = combo.currentData()
            
            # 「インストール済み」セクションの最初のインデックスを探す
            start_idx = -1
            for i in range(combo.count()):
                if combo.itemText(i) == "📦 インストール済みモデル":
                    start_idx = i
                    break
            
            if start_idx >= 0:
                # セパレータから次のセパレータまで削除
                end_idx = start_idx + 1
                while end_idx < combo.count() and not combo.itemText(end_idx).startswith("📦"):
                    if combo.itemText(end_idx).startswith("💡") or combo.itemText(end_idx) == "":
                        break
                    end_idx += 1
                for _ in range(end_idx - start_idx):
                    combo.removeItem(start_idx)
            
            # 再追加
            combo.addItem("📦 インストール済みモデル", "")
            for model_name in installed_models:
                combo.addItem(f"  {model_name}", model_name)
            
            # 元の選択を復元
            if current_data:
                for i in range(combo.count()):
                    if combo.itemData(i) == current_data:
                        combo.setCurrentIndex(i)
                        break
            elif current_text:
                combo.setEditText(current_text)
            
            QMessageBox.information(self, "更新完了", f"{len(installed_models)}個のモデルを取得しました。")
        else:
            QMessageBox.information(self, "情報", "インストール済みモデルが見つかりませんでした。")

    def _show_recommended_models(self, combo: QComboBox) -> None:
        """推奨モデルダイアログを表示。"""
        try:
            system_info = get_system_info()
            recommended, info_text = recommend_models(system_info)
            
            base_url = str(self._config.settings.get("ollamaBaseUrl", "http://localhost:11434"))
            installed_models, _ = list_ollama_models(base_url=base_url)
            
            dialog = OllamaModelSelectionDialog(recommended, installed_models or [], self)
            dialog.exec()
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"推奨モデルの取得に失敗しました: {e}")

    def _test_ollama_connection(self, model: str, base_url: str, timeout_str: str) -> None:
        """Ollama接続テスト。"""
        try:
            timeout = int(timeout_str)
        except ValueError:
            timeout = 120

        error = test_ollama_connection(base_url=base_url, timeout=timeout)
        if error:
            QMessageBox.critical(self, "接続エラー", f"Ollamaに接続できません:\n\n{error}")
        else:
            QMessageBox.information(self, "接続成功", f"Ollama ({base_url}) への接続に成功しました。")

    def _run_keyword_classification(self) -> None:
        """キーワード分類を再実行。"""
        classify_config_by_keywords(self._config)
        self.entries = self._config.gpts.copy()
        self._refresh_list()
        try:
            save_config(self._config_path, self._config)
            QMessageBox.information(self, "分類完了", "キーワード分類を再実行しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"分類の保存に失敗しました: {e}")

    def _manage_tables(self) -> None:
        """テーブル管理ダイアログを表示。"""
        tables = self._config.settings.get("tables", []) or []
        dialog = TableManagementDialog(tables, self)
        if dialog.exec() == QDialog.Accepted:
            new_tables = dialog.get_tables()
            self._config.settings["tables"] = new_tables
            
            # 削除されたテーブルに割り当てられていたGPTのextra.tableをクリア
            deleted_tables = set(tables) - set(new_tables)
            if deleted_tables:
                for entry in self._config.gpts:
                    if entry.extra.get("table") in deleted_tables:
                        entry.extra.pop("table", None)
                self.entries = self._config.gpts.copy()
            
            self._refresh_table_filter()
            self._refresh_list()
            try:
                save_config(self._config_path, self._config)
                QMessageBox.information(self, "保存完了", "テーブル設定を保存しました。")
            except Exception as e:
                QMessageBox.critical(self, "エラー", f"テーブル設定の保存に失敗しました: {e}")

    def _remove_entries_without_url(self) -> None:
        """URLがないGPTを一括削除。"""
        reply = QMessageBox.question(
            self,
            "確認",
            "URLが設定されていないGPTをすべて削除しますか？",
            QMessageBox.Yes | QMessageBox.No,
        )
        if reply != QMessageBox.Yes:
            return

        removed_count = 0
        self._config.gpts = [e for e in self._config.gpts if e.url]
        removed_count = len(self.entries) - len(self._config.gpts)
        self.entries = self._config.gpts.copy()
        self._refresh_list()

        try:
            save_config(self._config_path, self._config)
            QMessageBox.information(self, "削除完了", f"{removed_count}件のGPTを削除しました。")
        except Exception as e:
            QMessageBox.critical(self, "エラー", f"削除の保存に失敗しました: {e}")

    def _show_help(self) -> None:
        """ヘルプダイアログを表示。"""
        help_text = """
<h3>使い方</h3>
<ul>
<li><b>JSON/CSVインポート</b>: メニューの「ファイル」からGPTリストを読み込みます</li>
<li><b>検索</b>: 上部の検索バーでキーワード検索（名前・説明・タグなど）</li>
<li><b>タグ編集</b>: 詳細表示エリアでタグをドラッグ&ドロップで並び替え、ダブルクリックで編集</li>
<li><b>テーブル割り当て</b>: 詳細表示エリアでGPTをテーブルに割り当て</li>
<li><b>Ollama分類</b>: 「Ollamaで自動分類」ボタンで選択中のGPTを分類、または「ツール」メニューから全件分類</li>
<li><b>GPTを開く</b>: クイックアクセスで選択してEnterキーまたはダブルクリックで開く</li>
<li><b>お気に入り・ピン留め</b>: ボタンで切り替え</li>
</ul>
"""
        QMessageBox.information(self, "使い方", help_text)

    # endregion


def run_app() -> None:
    """アプリケーションを起動。"""
    import sys

    app = QApplication(sys.argv)

    config_dir = Path.home() / ".gpts_launcher"
    config_dir.mkdir(exist_ok=True)
    config_path = config_dir / "gpts.json"

    window = MainWindow(config_path)
    window.show()

    sys.exit(app.exec())
