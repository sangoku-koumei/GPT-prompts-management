const api = typeof browser !== "undefined" ? browser : chrome;

const STORAGE_KEY = "gpts:config";

const DEFAULT_CONFIG = {
  version: 1,
  settings: {
    defaultSort: "lastUsed",
    language: "ja",
    ollamaModel: "llama3.1",
    ollamaBaseUrl: "http://localhost:11434",
    tables: [],
  },
  gpts: [],
  prompts: [],
};

const KEYWORD_RULES = [
  { keywords: ["英語", "英訳"], tags: ["英語", "翻訳"], category: "言語/英語", workspaces: ["仕事", "学習"] },
  { keywords: ["翻訳"], tags: ["翻訳"], category: "言語/翻訳", workspaces: ["仕事", "学習"] },
  { keywords: ["メール"], tags: ["メール", "ビジネス"], category: "仕事/メール", workspaces: ["仕事"] },
  { keywords: ["プログラミング", "コード"], tags: ["プログラミング", "コード"], category: "開発/一般", workspaces: ["仕事", "学習"] },
  { keywords: ["python"], tags: ["Python", "プログラミング"], category: "開発/Python", workspaces: ["仕事", "学習"] },
  { keywords: ["画像", "生成"], tags: ["画像生成", "クリエイティブ"], category: "クリエイティブ/画像", workspaces: ["趣味", "仕事"] },
  { keywords: ["企画", "アイデア"], tags: ["企画", "アイデア出し"], category: "発想/企画", workspaces: ["仕事"] },
  { keywords: ["学習", "勉強"], tags: ["学習", "勉強"], category: "学習/一般", workspaces: ["学習"] },
];

const uiState = {
  view: "table",
  query: "",
  selectedTags: new Set(),
  tagMode: "and",
  starOnly: false,
  pinnedOnly: false,
  category: "",
  table: "",
  sort: "lastUsed",
  currentTab: "gpts",
  promptQuery: "",
  promptTable: "",
  promptSelectedTags: new Set(),
};

let config = structuredClone(DEFAULT_CONFIG);
let toastTimer = null;

const els = {};

document.addEventListener("DOMContentLoaded", () => {
  bindElements();
  attachHandlers();
  loadConfig().then(() => {
    renderAll();
    setStatus("読み込み完了");
  });
});

function bindElements() {
  els.searchInput = document.getElementById("searchInput");
  els.sortSelect = document.getElementById("sortSelect");
  els.starOnly = document.getElementById("starOnly");
  els.pinnedOnly = document.getElementById("pinnedOnly");
  els.tagMode = document.getElementById("tagMode");
  els.tagChips = document.getElementById("tagChips");
  els.categorySelect = document.getElementById("categorySelect");
  els.tableSelect = document.getElementById("tableSelect");
  els.listContainer = document.getElementById("listContainer");
  els.statsList = document.getElementById("statsList");
  els.status = document.getElementById("status");
  els.addBtn = document.getElementById("addBtn");
  els.importBtn = document.getElementById("importBtn");
  els.importFile = document.getElementById("importFile");
  els.exportBtn = document.getElementById("exportBtn");
  els.scrapeBtn = document.getElementById("scrapeBtn");
  els.scrapeSidebarBtn = document.getElementById("scrapeSidebarBtn");
  els.scrapePageBtn = document.getElementById("scrapePageBtn");
  els.viewToggle = document.getElementById("viewToggle");
  els.tableTemplate = document.getElementById("tableTemplate");
  els.cardTemplate = document.getElementById("cardTemplate");
  els.tableInput = document.getElementById("tableInput");
  els.tableAddBtn = document.getElementById("tableAddBtn");
  els.tableList = document.getElementById("tableList");
  els.tabGpts = document.getElementById("tab-gpts");
  els.tabPrompts = document.getElementById("tab-prompts");
  els.sectionGpts = document.getElementById("section-gpts");
  els.sectionPrompts = document.getElementById("section-prompts");
  els.promptImportBtn = document.getElementById("promptImportBtn");
  els.promptImportFile = document.getElementById("promptImportFile");
  els.promptExportBtn = document.getElementById("promptExportBtn");
  els.promptSearchInput = document.getElementById("promptSearchInput");
  els.promptTableSelect = document.getElementById("promptTableSelect");
  els.promptTagChips = document.getElementById("promptTagChips");
  els.promptListContainer = document.getElementById("promptListContainer");
  els.promptModal = document.getElementById("prompt-modal");
  els.promptModalTitle = document.getElementById("prompt-modal-title");
  els.promptModalTitleInput = document.getElementById("prompt-modal-title-input");
  els.promptModalContentInput = document.getElementById("prompt-modal-content-input");
  els.promptModalTagsInput = document.getElementById("prompt-modal-tags-input");
  els.promptModalTableInput = document.getElementById("prompt-modal-table-input");
  els.promptModalClose = document.getElementById("prompt-modal-close");
  els.promptModalCancel = document.getElementById("prompt-modal-cancel");
  els.promptModalSave = document.getElementById("prompt-modal-save");
}

function attachHandlers() {
  console.log("attachHandlers: 開始");
  console.log("els.searchInput:", els.searchInput);
  console.log("els.tabGpts:", els.tabGpts);
  console.log("els.tabPrompts:", els.tabPrompts);
  
  if (els.searchInput) {
    els.searchInput.addEventListener("input", (e) => {
      uiState.query = e.target.value;
      renderList();
    });
  }
  if (els.sortSelect) {
    els.sortSelect.addEventListener("change", (e) => {
      uiState.sort = e.target.value;
      renderList();
    });
  }
  if (els.starOnly) {
    els.starOnly.addEventListener("change", (e) => {
      uiState.starOnly = e.target.checked;
      renderList();
    });
  }
  if (els.pinnedOnly) {
    els.pinnedOnly.addEventListener("change", (e) => {
      uiState.pinnedOnly = e.target.checked;
      renderList();
    });
  }
  if (els.tableSelect) {
    els.tableSelect.addEventListener("change", (e) => {
      uiState.table = e.target.value;
      renderList();
    });
  }
  if (els.tagMode) {
    els.tagMode.addEventListener("change", (e) => {
      uiState.tagMode = e.target.value;
      renderList();
    });
  }
  if (els.categorySelect) {
    els.categorySelect.addEventListener("change", (e) => {
      uiState.category = e.target.value;
      renderList();
    });
  }
  if (els.tableAddBtn) els.tableAddBtn.addEventListener("click", addTable);
  if (els.tableInput) {
    els.tableInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") addTable();
    });
  }
  if (els.addBtn) els.addBtn.addEventListener("click", onAddEntry);
  if (els.importBtn) els.importBtn.addEventListener("click", () => els.importFile?.click());
  if (els.importFile) els.importFile.addEventListener("change", onImportFile);
  if (els.exportBtn) els.exportBtn.addEventListener("click", exportConfig);
  if (els.scrapeBtn) els.scrapeBtn.addEventListener("click", scrapeActiveTab);
  if (els.scrapeSidebarBtn) els.scrapeSidebarBtn.addEventListener("click", bulkImportFromSidebar);
  if (els.scrapePageBtn) els.scrapePageBtn.addEventListener("click", bulkImportFromPage);
  if (els.viewToggle) {
    els.viewToggle.addEventListener("click", () => {
      uiState.view = uiState.view === "table" ? "card" : "table";
      els.viewToggle.textContent = uiState.view === "table" ? "カード表示に切替" : "テーブル表示に切替";
      renderList();
    });
  }
  console.log("tabGpts要素:", els.tabGpts);
  console.log("tabPrompts要素:", els.tabPrompts);
  if (els.tabGpts) {
    els.tabGpts.addEventListener("click", () => {
      console.log("GPTsタブがクリックされました");
      switchTab("gpts");
    });
  } else {
    console.error("tab-gpts要素が見つかりません");
  }
  if (els.tabPrompts) {
    els.tabPrompts.addEventListener("click", () => {
      console.log("プロンプトタブがクリックされました");
      switchTab("prompts");
    });
  } else {
    console.error("tab-prompts要素が見つかりません");
  }
  
  els.promptModalClose = document.getElementById("prompt-modal-close");
  els.promptModalCancel = document.getElementById("prompt-modal-cancel");
  els.promptModalSave = document.getElementById("prompt-modal-save");
  els.promptModal = document.getElementById("prompt-modal");
  els.promptModalTitle = document.getElementById("prompt-modal-title");
  els.promptModalTitleInput = document.getElementById("prompt-modal-title-input");
  els.promptModalContentInput = document.getElementById("prompt-modal-content-input");
  els.promptModalTagsInput = document.getElementById("prompt-modal-tags-input");
  els.promptModalTableInput = document.getElementById("prompt-modal-table-input");
  
  console.log("モーダル要素の確認:", {
    modal: els.promptModal,
    close: els.promptModalClose,
    cancel: els.promptModalCancel,
    save: els.promptModalSave
  });
  
  if (els.promptModalClose) {
    els.promptModalClose.addEventListener("click", () => {
      console.log("モーダル閉じるボタンがクリックされました");
      closePromptModal();
    });
  }
  if (els.promptModalCancel) {
    els.promptModalCancel.addEventListener("click", () => {
      console.log("モーダルキャンセルボタンがクリックされました");
      closePromptModal();
    });
  }
  if (els.promptModalSave) {
    els.promptModalSave.addEventListener("click", () => {
      console.log("モーダル保存ボタンがクリックされました");
      savePromptFromModal();
    });
  } else {
    console.error("prompt-modal-save要素が見つかりません");
  }
  if (els.promptImportBtn) els.promptImportBtn.addEventListener("click", () => els.promptImportFile?.click());
  if (els.promptImportFile) els.promptImportFile.addEventListener("change", onImportPrompts);
  if (els.promptExportBtn) els.promptExportBtn.addEventListener("click", exportPrompts);
  if (els.promptSearchInput) {
    els.promptSearchInput.addEventListener("input", (e) => {
      uiState.promptQuery = e.target.value;
      renderPromptList();
    });
  }
  if (els.promptTableSelect) {
    els.promptTableSelect.addEventListener("change", (e) => {
      uiState.promptTable = e.target.value;
      renderPromptList();
    });
  }
}

async function loadConfig() {
  const stored = await api.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY];
  if (raw) {
    config = ensureConfig(raw);
    return;
  }
  config = structuredClone(DEFAULT_CONFIG);
  await loadDefaultData();
  await saveConfig();
}

async function saveConfig() {
  await api.storage.local.set({ [STORAGE_KEY]: config });
  setStatus("保存済み");
}

function ensureConfig(raw) {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.version = typeof raw.version === "number" ? raw.version : 1;
  cfg.settings = { ...cfg.settings, ...(raw.settings || {}) };
  if (!Array.isArray(cfg.settings.tables)) cfg.settings.tables = [];
  cfg.gpts = (raw.gpts || []).map(ensureEntry);
  cfg.prompts = (raw.prompts || []).map(ensurePrompt);
  return cfg;
}

function ensurePrompt(item) {
  return {
    id: String(item.id || crypto.randomUUID()),
    title: String(item.title || "無題"),
    content: String(item.content || ""),
    tags: Array.isArray(item.tags) ? [...item.tags] : [],
    table: String(item.table || ""),
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: item.updatedAt || new Date().toISOString(),
    extra: typeof item.extra === "object" && item.extra !== null ? { ...item.extra } : {},
  };
}

function ensureEntry(item) {
  const usage = item.usage || {};
  return {
    id: String(item.id || item.url || crypto.randomUUID()),
    name: String(item.name || "無題"),
    description: String(item.description || ""),
    instructions: String(item.instructions || ""),
    url: String(item.url || ""),
    author: String(item.author || ""),
    tags: Array.isArray(item.tags) ? [...item.tags] : [],
    category: String(item.category || ""),
    workspaces: Array.isArray(item.workspaces) ? [...item.workspaces] : [],
    favorite: Boolean(item.favorite),
    pinned: Boolean(item.pinned),
    usage: {
      lastUsedAt: parseDate(usage.lastUsedAt),
      count: Number.isFinite(usage.count) ? usage.count : 0,
    },
    extra: typeof item.extra === "object" && item.extra !== null ? { ...item.extra } : {},
  };
}

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function classifyEntry(entry) {
  const text = normalize([entry.name, entry.description, entry.instructions].join(" "));
  const tags = new Set(entry.tags || []);
  const workspaces = new Set(entry.workspaces || []);
  let category = entry.category || "";
  for (const rule of KEYWORD_RULES) {
    if (rule.keywords.every((k) => text.includes(normalize(k)))) {
      (rule.tags || []).forEach((t) => tags.add(t));
      (rule.workspaces || []).forEach((w) => workspaces.add(w));
      if (!category && rule.category) {
        category = rule.category;
      }
    }
  }
  entry.tags = Array.from(tags).sort();
  entry.workspaces = Array.from(workspaces).sort();
  entry.category = category;
}

function normalize(text) {
  return (text || "").toLowerCase().trim();
}

function applyFilters(entries) {
  const query = normalize(uiState.query);
  return entries.filter((e) => {
    if (uiState.starOnly && !e.favorite) return false;
    if (uiState.pinnedOnly && !e.pinned) return false;
    if (uiState.category && e.category !== uiState.category) return false;
    if (uiState.table && getTable(e) !== uiState.table) return false;

    if (uiState.selectedTags.size > 0) {
      const tagSet = new Set(e.tags || []);
      if (uiState.tagMode === "and") {
        for (const t of uiState.selectedTags) {
          if (!tagSet.has(t)) return false;
        }
      } else {
        let ok = false;
        for (const t of uiState.selectedTags) {
          if (tagSet.has(t)) {
            ok = true;
            break;
          }
        }
        if (!ok) return false;
      }
    }

    if (!query) return true;
    const haystack = normalize(
      [
        e.name,
        e.description,
        e.instructions,
        (e.tags || []).join(" "),
        e.category,
        (e.workspaces || []).join(" "),
      ].join(" ")
    );
    return haystack.includes(query);
  });
}

async function loadDefaultData() {
  try {
    const res = await fetch(api.runtime.getURL("default-data.json"));
    if (!res.ok) return;
    const data = await res.json();
    const imported = ensureConfig(data);
    mergeConfig(imported);
    setStatus("デフォルトデータを読み込み");
  } catch (e) {
    console.error("デフォルトデータ読み込み失敗", e);
  }
}

function sortEntries(entries) {
  const sorted = [...entries];
  sorted.sort((a, b) => {
    switch (uiState.sort) {
      case "usageCount":
        return (b.usage?.count || 0) - (a.usage?.count || 0);
      case "nameAsc":
        return a.name.localeCompare(b.name);
      case "nameDesc":
        return b.name.localeCompare(a.name);
      case "idAsc":
        return a.id.localeCompare(b.id);
      case "idDesc":
        return b.id.localeCompare(a.id);
      case "tagAsc": {
        const aTags = (a.tags || []).join(",").toLowerCase();
        const bTags = (b.tags || []).join(",").toLowerCase();
        return aTags.localeCompare(bTags);
      }
      case "lastUsed":
      default: {
        const aTime = a.usage?.lastUsedAt ? new Date(a.usage.lastUsedAt).getTime() : 0;
        const bTime = b.usage?.lastUsedAt ? new Date(b.usage.lastUsedAt).getTime() : 0;
        return bTime - aTime;
      }
    }
  });
  return sorted;
}

function renderAll() {
  renderFilters();
  renderList();
  renderStats();
  if (uiState.currentTab === "prompts") {
    renderPromptFilters();
    renderPromptList();
  }
}

function renderFilters() {
  // タグ
  const tagCounts = new Map();
  for (const g of config.gpts) {
    (g.tags || []).forEach((t) => {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    });
  }
  els.tagChips.innerHTML = "";
  Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([tag]) => {
      const chip = document.createElement("div");
      chip.className = "chip";
      chip.textContent = tag;
      if (uiState.selectedTags.has(tag)) chip.classList.add("selected");
      chip.addEventListener("click", () => {
        if (uiState.selectedTags.has(tag)) {
          uiState.selectedTags.delete(tag);
        } else {
          uiState.selectedTags.add(tag);
        }
        renderList();
        renderFilters();
      });
      els.tagChips.appendChild(chip);
    });

  // カテゴリ
  const categories = new Set([""]);
  config.gpts.forEach((g) => g.category && categories.add(g.category));
  els.categorySelect.innerHTML = "";
  for (const cat of categories) {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat || "カテゴリ指定なし";
    if (uiState.category === cat) opt.selected = true;
    els.categorySelect.appendChild(opt);
  }

  // テーブル
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  els.tableSelect.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "";
  optAll.textContent = "テーブル指定なし";
  els.tableSelect.appendChild(optAll);
  tables.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    if (uiState.table === t) opt.selected = true;
    els.tableSelect.appendChild(opt);
  });

  renderTableManager(tables);
}

function renderList() {
  const filtered = sortEntries(applyFilters(config.gpts));
  els.listContainer.innerHTML = "";

  if (uiState.view === "table") {
    const tableNode = els.tableTemplate.content.cloneNode(true);
    const tbody = tableNode.querySelector("tbody");
    filtered.forEach((g) => tbody.appendChild(renderRow(g)));
    els.listContainer.appendChild(tableNode);
  } else {
    const cardWrap = els.cardTemplate.content.cloneNode(true).firstElementChild;
    filtered.forEach((g) => cardWrap.appendChild(renderCard(g)));
    els.listContainer.appendChild(cardWrap);
  }

  renderStats(filtered);
}

function renderRow(g) {
  const tr = document.createElement("tr");
  const lastUsed = g.usage?.lastUsedAt ? new Date(g.usage.lastUsedAt).toLocaleString() : "-";
  const tableName = getTable(g);

  tr.innerHTML = `
    <td class="title-cell">
      <a href="${escapeHtml(g.url || "#")}" target="_blank" rel="noopener noreferrer">${escapeHtml(g.name)}</a>
      <div class="badges">
        ${g.favorite ? '<span class="badge">★</span>' : ""}
        ${g.pinned ? '<span class="badge">📌</span>' : ""}
        ${tableName ? `<span class="badge">${escapeHtml(tableName)}</span>` : ""}
      </div>
    </td>
    <td><div class="tag-list">${(g.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div></td>
    <td class="desc">${escapeHtml(g.description || "")}</td>
    <td>${g.usage?.count ?? 0}</td>
    <td>${lastUsed}</td>
    <td class="ops"></td>
  `;

  const ops = tr.querySelector(".ops");
  ops.appendChild(makeButton(g.favorite ? "★解除" : "★", () => toggleFavorite(g.id)));
  ops.appendChild(makeButton(g.pinned ? "ピン解除" : "ピン", () => togglePinned(g.id)));
  ops.appendChild(makeButton("コピー", () => copyToClipboard(g.url || "")));
  ops.appendChild(makeButton("テーブル", () => chooseTableFor(g.id)));
  ops.appendChild(makeButton("編集", () => editEntry(g.id)));
  ops.appendChild(makeButton("削除", () => deleteEntry(g.id)));

  return tr;
}

function renderCard(g) {
  const card = document.createElement("div");
  const lastUsed = g.usage?.lastUsedAt ? new Date(g.usage.lastUsedAt).toLocaleString() : "-";
  const tableName = getTable(g);
  card.className = "card";
  card.innerHTML = `
    <div class="title-row">
      <a href="${escapeHtml(g.url || "#")}" target="_blank" rel="noopener noreferrer">${escapeHtml(g.name)}</a>
      <div class="badges">
        ${g.favorite ? '<span class="badge">★</span>' : ""}
        ${g.pinned ? '<span class="badge">📌</span>' : ""}
        ${tableName ? `<span class="badge">${escapeHtml(tableName)}</span>` : ""}
      </div>
    </div>
    <div class="tag-list">${(g.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
    <div class="desc">${escapeHtml(g.description || "")}</div>
    <div class="meta">使用: ${g.usage?.count ?? 0} / 最終使用: ${lastUsed}</div>
    <div class="ops">
      ${["★切替", "ピン切替", "コピー", "テーブル", "編集", "削除"].map((label) => `<button>${label}</button>`).join("")}
    </div>
  `;
  const [favBtn, pinBtn, copyBtn, tableBtn, editBtn, delBtn] = card.querySelectorAll("button");
  favBtn.addEventListener("click", () => toggleFavorite(g.id));
  pinBtn.addEventListener("click", () => togglePinned(g.id));
  copyBtn.addEventListener("click", () => copyToClipboard(g.url || ""));
  tableBtn.addEventListener("click", () => chooseTableFor(g.id));
  editBtn.addEventListener("click", () => editEntry(g.id));
  delBtn.addEventListener("click", () => deleteEntry(g.id));
  return card;
}

function renderStats(filtered = config.gpts) {
  const total = filtered.length;
  const fav = filtered.filter((g) => g.favorite).length;
  const pinned = filtered.filter((g) => g.pinned).length;

  const tagCounts = new Map();
  filtered.forEach((g) => (g.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag, count]) => `${tag}: ${count}`);

  els.statsList.innerHTML = "";
  const items = [
    `総件数: ${total}`,
    `お気に入り: ${fav}`,
    `ピン: ${pinned}`,
    `タグ上位: ${topTags.join(" / ") || "なし"}`,
  ];
  items.forEach((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    els.statsList.appendChild(li);
  });
}

function makeButton(label, handler) {
  const btn = document.createElement("button");
  btn.textContent = label;
  btn.addEventListener("click", handler);
  return btn;
}

async function onAddEntry() {
  const name = prompt("タイトル");
  if (!name) return;
  const url = prompt("URL", "https://");
  const description = prompt("説明", "") || "";
  const instructions = prompt("指示文", "") || "";
  const entry = ensureEntry({
    id: crypto.randomUUID(),
    name,
    url,
    description,
    instructions,
    tags: [],
    category: "",
    workspaces: [],
    favorite: false,
    pinned: false,
    usage: { lastUsedAt: null, count: 0 },
    extra: {},
  });
  classifyEntry(entry);
  config.gpts.push(entry);
  await saveConfig();
  renderAll();
  showToast("追加しました");
}

async function editEntry(id) {
  const entry = config.gpts.find((g) => g.id === id);
  if (!entry) return;
  const name = prompt("タイトル", entry.name) ?? entry.name;
  const url = prompt("URL", entry.url) ?? entry.url;
  const description = prompt("説明", entry.description) ?? entry.description;
  const instructions = prompt("指示文", entry.instructions) ?? entry.instructions;
  entry.name = name || entry.name;
  entry.url = url || entry.url;
  entry.description = description;
  entry.instructions = instructions;
  classifyEntry(entry);
  await saveConfig();
  renderAll();
  showToast("更新しました");
}

async function deleteEntry(id) {
  if (!confirm("削除しますか？")) return;
  config.gpts = config.gpts.filter((g) => g.id !== id);
  await saveConfig();
  renderAll();
  showToast("削除しました");
}

async function toggleFavorite(id) {
  const entry = config.gpts.find((g) => g.id === id);
  if (!entry) return;
  entry.favorite = !entry.favorite;
  await saveConfig();
  renderList();
}

async function togglePinned(id) {
  const entry = config.gpts.find((g) => g.id === id);
  if (!entry) return;
  entry.pinned = !entry.pinned;
  await saveConfig();
  renderList();
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("コピーしました");
  } catch (err) {
    console.error(err);
    alert("コピーに失敗しました");
  }
}

function exportConfig() {
  const blob = new Blob([JSON.stringify(toDict(config), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "gpts-config.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("エクスポートしました");
}

async function onImportFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const imported = ensureConfig(data);
    mergeConfig(imported);
    await saveConfig();
    renderAll();
    showToast("インポートしました");
  } catch (err) {
    console.error(err);
    alert("インポートに失敗しました: " + err.message);
  } finally {
    event.target.value = "";
  }
}

function mergeConfig(imported) {
  const byUrl = new Map();
  config.gpts.forEach((g) => g.url && byUrl.set(g.url, g));
  const byId = new Map();
  config.gpts.forEach((g) => !g.url && g.id && byId.set(g.id, g));

  for (const item of imported.gpts || []) {
    const target =
      (item.url && byUrl.get(item.url)) || (!item.url && item.id && byId.get(item.id)) || null;
    if (target) {
      Object.assign(target, item);
    } else {
      config.gpts.push(item);
    }
  }

  // プロンプトを統合
  const promptById = new Map();
  config.prompts.forEach((p) => promptById.set(p.id, p));
  for (const item of imported.prompts || []) {
    const prompt = ensurePrompt(item);
    const target = promptById.get(prompt.id);
    if (target) {
      Object.assign(target, prompt);
    } else {
      config.prompts.push(prompt);
    }
  }

  // テーブル設定を統合
  const tables = new Set([
    ...(config.settings.tables || []),
    ...(imported.settings?.tables || []),
  ]);
  config.settings.tables = Array.from(tables);
}

async function scrapeActiveTab() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブが見つかりません");

    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
    });

    if (!result || !result.name || !result.url) {
      alert("取り込みできませんでした。ページを確認してください。");
      return;
    }

    const entry = ensureEntry({
      id: crypto.randomUUID(),
      name: result.name,
      url: result.url,
      description: result.description || "",
      instructions: result.instructions || result.description || "",
      author: result.author || "",
      tags: result.tags || [],
      usage: { lastUsedAt: null, count: 0 },
      favorite: false,
      pinned: false,
      extra: {},
    });

    addImportMeta(entry, "single");
    classifyEntry(entry);
    upsertEntry(entry);
    await saveConfig();
    renderAll();
    showToast("取り込みました");
  } catch (err) {
    console.error(err);
    alert("取り込みに失敗しました: " + err.message);
  }
}

function scrapePage() {
  const getText = (selector) => document.querySelector(selector)?.textContent?.trim();
  const getMeta = (name) =>
    document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ||
    document.querySelector(`meta[property="${name}"]`)?.getAttribute("content");

  const name =
    getMeta("og:title") ||
    getMeta("twitter:title") ||
    getText("header h1") ||
    document.querySelector("h1")?.textContent?.trim() ||
    document.title;

  const description =
    getMeta("og:description") ||
    getMeta("description") ||
    getText("[data-testid='gizmo-description']") ||
    "";

  const instructions =
    getText("[data-testid='gizmo-instructions']") ||
    getText("[data-testid='instructions']") ||
    description;

  const author =
    getText("[data-testid='gizmo-creator-name']") ||
    getText("[data-testid='creator-name']") ||
    "";

  const tagNodes = document.querySelectorAll("[data-testid='gizmo-tag'], [data-testid='tag']");
  const tags = Array.from(tagNodes)
    .map((el) => el.textContent?.trim())
    .filter(Boolean);

  return {
    name: name || "",
    url: location.href,
    description,
    instructions,
    author,
    tags,
  };
}

async function bulkImportFromSidebar() {
  await bulkImportCommon("sidebar", scrapeSidebarEntries);
}

async function bulkImportFromPage() {
  await bulkImportCommon("page", scrapePageEntries);
}

async function bulkImportCommon(source, scrapeFunc) {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブが見つかりません");
    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeFunc,
    });
    if (!Array.isArray(result) || result.length === 0) {
      alert("取り込めるGPTが見つかりませんでした。");
      return;
    }

    let added = 0;
    let updated = 0;
    for (const item of result) {
      if (!item?.name || !item?.url) continue;
      const entry = ensureEntry({
        id: crypto.randomUUID(),
        name: item.name,
        url: item.url,
        description: item.description || "",
        instructions: item.instructions || item.description || "",
        author: item.author || "",
        tags: item.tags || [],
        usage: { lastUsedAt: null, count: 0 },
        favorite: false,
        pinned: false,
        extra: {},
      });
      addImportMeta(entry, source);
      classifyEntry(entry);
      const existed =
        config.gpts.find((g) => g.url && g.url === entry.url) ||
        config.gpts.find((g) => !entry.url && g.id === entry.id);
      upsertEntry(entry);
      if (existed) updated += 1;
      else added += 1;
    }

    await saveConfig();
    renderAll();
    showToast(`取り込み: 新規 ${added} / 既存 ${updated}`);
  } catch (err) {
    console.error(err);
    alert("取り込みに失敗しました: " + err.message);
  }
}

// サイドバーで使っているのと同じ簡易スクレイパー
function scrapeSidebarEntries() {
  const anchors = Array.from(
    document.querySelectorAll('nav a[href*="/g/"], [data-testid="nav"] a[href*="/g/"]')
  );
  const seen = new Set();
  const items = [];
  for (const a of anchors) {
    const url = a.href;
    const name = (a.textContent || "").trim();
    if (!url || !name) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({ name, url });
  }
  return items;
}

function scrapePageEntries() {
  const anchors = Array.from(document.querySelectorAll('a[href*="/g/"]'));
  const cards = Array.from(document.querySelectorAll("[data-testid='gizmo-card'], article"));
  const seen = new Set();
  const items = [];

  for (const a of anchors) {
    const url = a.href;
    const name = (a.textContent || "").trim();
    if (!url || !name) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({ name, url });
  }

  for (const card of cards) {
    const link = card.querySelector('a[href*="/g/"]');
    if (!link) continue;
    const url = link.href;
    const name =
      (card.querySelector("[data-testid='gizmo-title']")?.textContent ||
        link.textContent ||
        "").trim();
    const desc =
      (card.querySelector("[data-testid='gizmo-description']")?.textContent || "").trim();
    if (!url || !name) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push({ name, url, description: desc });
  }

  return items;
}

function upsertEntry(entry) {
  const idxByUrl = config.gpts.findIndex((g) => g.url && g.url === entry.url);
  if (idxByUrl >= 0) {
    config.gpts[idxByUrl] = entry;
    return;
  }
  const idxById = config.gpts.findIndex((g) => !entry.url && g.id === entry.id);
  if (idxById >= 0) {
    config.gpts[idxById] = entry;
    return;
  }
  config.gpts.push(entry);
}

function toDict(cfg) {
  return {
    version: cfg.version,
    settings: cfg.settings,
    gpts: cfg.gpts.map((g) => ({
      id: g.id,
      name: g.name,
      description: g.description,
      instructions: g.instructions,
      url: g.url,
      author: g.author,
      tags: g.tags,
      category: g.category,
      workspaces: g.workspaces,
      favorite: g.favorite,
      pinned: g.pinned,
      usage: {
        lastUsedAt: g.usage?.lastUsedAt,
        count: g.usage?.count ?? 0,
      },
      extra: g.extra || {},
    })),
    prompts: (cfg.prompts || []).map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
      tags: p.tags,
      table: p.table,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      extra: p.extra || {},
    })),
  };
}

function setStatus(text) {
  els.status.textContent = text;
}

function escapeHtml(str) {
  return (str || "").replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
}

function getTable(entry) {
  return (entry.extra && entry.extra.table) || "";
}

function setTable(entry, tableName) {
  entry.extra = { ...(entry.extra || {}), table: tableName };
}

function chooseTableFor(id) {
  const entry = config.gpts.find((g) => g.id === id);
  if (!entry) return;
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  const choice = prompt(`テーブルを入力/選択 (${tables.join(", ")})`, getTable(entry) || "");
  if (choice === null) return;
  const name = choice.trim();
  setTable(entry, name);
  if (name && !tables.includes(name)) {
    config.settings.tables = [...tables, name];
  }
  saveConfig().then(() => {
    renderFilters();
    renderList();
  });
}

function addTable() {
  const name = els.tableInput.value.trim();
  if (!name) return;
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  if (!tables.includes(name)) {
    config.settings.tables = [...tables, name];
    saveConfig().then(() => {
      renderFilters();
      showToast("テーブルを追加しました");
    });
  }
  els.tableInput.value = "";
}

function renderTableManager(tables) {
  els.tableList.innerHTML = "";
  tables.forEach((t) => {
    const chip = document.createElement("div");
    chip.className = "tm-chip";
    chip.innerHTML = `<span>${t}</span><button data-name="${t}">削除</button>`;
    chip.querySelector("button").addEventListener("click", () => removeTable(t));
    els.tableList.appendChild(chip);
  });
}

function removeTable(name) {
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  config.settings.tables = tables.filter((t) => t !== name);
  config.gpts.forEach((e) => {
    if (getTable(e) === name) setTable(e, "");
  });
  saveConfig().then(() => {
    renderFilters();
    renderList();
  });
}

// タブ切り替え
function switchTab(tab) {
  console.log("switchTab called with:", tab);
  uiState.currentTab = tab;
  
  if (els.tabGpts) {
    els.tabGpts.classList.toggle("active", tab === "gpts");
  }
  if (els.tabPrompts) {
    els.tabPrompts.classList.toggle("active", tab === "prompts");
  }
  if (els.sectionGpts) {
    els.sectionGpts.classList.toggle("active", tab === "gpts");
    els.sectionGpts.classList.toggle("hidden", tab !== "gpts");
  }
  if (els.sectionPrompts) {
    els.sectionPrompts.classList.toggle("active", tab === "prompts");
    els.sectionPrompts.classList.toggle("hidden", tab !== "prompts");
  }
  
  if (tab === "prompts") {
    renderPromptList();
    renderPromptFilters();
  } else {
    renderList();
    renderFilters();
  }
}

// プロンプト管理機能
function renderPromptList() {
  const filtered = filterPrompts(config.prompts);
  els.promptListContainer.innerHTML = "";
  if (filtered.length === 0) {
    els.promptListContainer.innerHTML = '<div class="sp-empty">プロンプトがありません</div>';
    return;
  }
  filtered.forEach((p) => {
    els.promptListContainer.appendChild(renderPromptItem(p));
  });
}

function filterPrompts(prompts) {
  const query = normalize(uiState.promptQuery);
  return prompts
    .filter((p) => {
      if (uiState.promptTable && p.table !== uiState.promptTable) return false;
      if (uiState.promptSelectedTags.size > 0) {
        const tagSet = new Set(p.tags || []);
        let hasTag = false;
        for (const t of uiState.promptSelectedTags) {
          if (tagSet.has(t)) {
            hasTag = true;
            break;
          }
        }
        if (!hasTag) return false;
      }
      if (!query) return true;
      const haystack = normalize([p.title, p.content, (p.tags || []).join(" ")].join(" "));
      return haystack.includes(query);
    })
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

function renderPromptItem(p) {
  const item = document.createElement("div");
  item.className = "prompt-item";
  item.innerHTML = `
    <div class="prompt-item-header">
      <div class="prompt-item-title">${escapeHtml(p.title)}</div>
      <div class="prompt-item-actions"></div>
    </div>
    <div class="prompt-item-content">${escapeHtml(p.content)}</div>
    <div class="prompt-item-tags">${(p.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>
    ${p.table ? `<div><span class="badge">${escapeHtml(p.table)}</span></div>` : ""}
  `;
  const actions = item.querySelector(".prompt-item-actions");
  actions.appendChild(makeButton("クリップボードにコピー", () => copyPromptToClipboard(p.content)));
  actions.appendChild(makeButton("編集", () => onEditPrompt(p.id)));
  actions.appendChild(makeButton("タグ", () => chooseTagsForPrompt(p.id)));
  actions.appendChild(makeButton("テーブル", () => chooseTableForPrompt(p.id)));
  actions.appendChild(makeButton("削除", () => onDeletePrompt(p.id)));
  // ダブルクリックでクリップボードにコピー
  item.addEventListener("dblclick", () => copyPromptToClipboard(p.content));
  return item;
}

function renderPromptFilters() {
  const tagCounts = new Map();
  for (const p of config.prompts) {
    (p.tags || []).forEach((t) => {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    });
  }
  els.promptTagChips.innerHTML = "";
  Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([tag]) => {
      const chip = document.createElement("div");
      chip.className = "chip";
      chip.textContent = tag;
      if (uiState.promptSelectedTags.has(tag)) chip.classList.add("selected");
      chip.addEventListener("click", () => {
        if (uiState.promptSelectedTags.has(tag)) {
          uiState.promptSelectedTags.delete(tag);
        } else {
          uiState.promptSelectedTags.add(tag);
        }
        renderPromptList();
        renderPromptFilters();
      });
      els.promptTagChips.appendChild(chip);
    });

  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  els.promptTableSelect.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "";
  optAll.textContent = "テーブル指定なし";
  els.promptTableSelect.appendChild(optAll);
  tables.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    if (uiState.promptTable === t) opt.selected = true;
    els.promptTableSelect.appendChild(opt);
  });
}

function openPromptModal(promptId = null) {
  console.log("openPromptModal called with promptId:", promptId);
  
  // モーダル要素を再取得（念のため）
  const modal = document.getElementById("prompt-modal");
  const titleInput = document.getElementById("prompt-modal-title-input");
  const contentInput = document.getElementById("prompt-modal-content-input");
  const tagsInput = document.getElementById("prompt-modal-tags-input");
  const tableInput = document.getElementById("prompt-modal-table-input");
  const modalTitle = document.getElementById("prompt-modal-title");
  
  console.log("モーダル要素:", { modal, titleInput, contentInput, tagsInput, tableInput, modalTitle });
  
  if (!modal) {
    console.error("プロンプトモーダルが見つかりません");
    alert("モーダル要素が見つかりません。ページを再読み込みしてください。");
    return;
  }
  
  editingPromptId = promptId;
  
  // モーダルを確実に表示
  modal.classList.remove("hidden");
  modal.style.display = "flex";
  modal.style.zIndex = "10000";
  console.log("モーダルを表示しました", modal.style.display, modal.classList, modal.style.zIndex);
  
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  if (tableInput) {
    tableInput.innerHTML = '<option value="">テーブル指定なし</option>';
    tables.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      tableInput.appendChild(opt);
    });
  }

  if (promptId) {
    const prompt = config.prompts.find((p) => p.id === promptId);
    if (prompt) {
      if (modalTitle) modalTitle.textContent = "プロンプト編集";
      if (titleInput) titleInput.value = prompt.title;
      if (contentInput) contentInput.value = prompt.content;
      if (tagsInput) tagsInput.value = (prompt.tags || []).join(", ");
      if (tableInput) tableInput.value = prompt.table || "";
    }
  } else {
    if (modalTitle) modalTitle.textContent = "プロンプト追加";
    if (titleInput) titleInput.value = "";
    if (contentInput) contentInput.value = "";
    if (tagsInput) tagsInput.value = "";
    if (tableInput) tableInput.value = "";
  }
  
  // elsオブジェクトも更新
  els.promptModal = modal;
  els.promptModalTitle = modalTitle;
  els.promptModalTitleInput = titleInput;
  els.promptModalContentInput = contentInput;
  els.promptModalTagsInput = tagsInput;
  els.promptModalTableInput = tableInput;
  
  setTimeout(() => {
    if (titleInput) titleInput.focus();
  }, 100);
}

function closePromptModal() {
  if (els.promptModal) {
    els.promptModal.classList.add("hidden");
    els.promptModal.style.display = "none";
  }
  editingPromptId = null;
}

async function savePromptFromModal() {
  console.log("savePromptFromModal called");
  console.log("入力欄要素:", { 
    titleInput: els.promptModalTitleInput, 
    contentInput: els.promptModalContentInput,
    tagsInput: els.promptModalTagsInput,
    tableInput: els.promptModalTableInput
  });
  
  if (!els.promptModalTitleInput || !els.promptModalContentInput) {
    console.error("モーダルの入力欄が見つかりません");
    return;
  }
  
  const title = els.promptModalTitleInput.value.trim();
  const content = els.promptModalContentInput.value.trim();
  const tagsStr = els.promptModalTagsInput ? els.promptModalTagsInput.value.trim() : "";
  const table = els.promptModalTableInput ? els.promptModalTableInput.value.trim() : "";

  console.log("入力値:", { title, content, tagsStr, table });

  if (!title || !content) {
    alert("タイトルとプロンプト内容は必須です");
    return;
  }

  const tags = tagsStr.split(",").map((t) => t.trim()).filter(Boolean);
  const allTags = tags.sort();

  if (editingPromptId) {
    const prompt = config.prompts.find((p) => p.id === editingPromptId);
    if (prompt) {
      prompt.title = title;
      prompt.content = content;
      prompt.tags = allTags;
      prompt.table = table;
      prompt.updatedAt = new Date().toISOString();
    }
  } else {
    const prompt = ensurePrompt({
      id: crypto.randomUUID(),
      title,
      content,
      tags: allTags,
      table,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      extra: {},
    });
    config.prompts.push(prompt);
  }

  await saveConfig();
  closePromptModal();
  renderPromptList();
  renderPromptFilters();
  showToast(editingPromptId ? "プロンプトを更新しました" : "プロンプトを追加しました");
}

async function onEditPrompt(id) {
  openPromptModal(id);
}

async function onDeletePrompt(id) {
  if (!confirm("プロンプトを削除しますか？")) return;
  config.prompts = config.prompts.filter((p) => p.id !== id);
  await saveConfig();
  renderPromptList();
  renderPromptFilters();
  showToast("プロンプトを削除しました");
}

function chooseTagsForPrompt(id) {
  const prompt = config.prompts.find((p) => p.id === id);
  if (!prompt) return;
  const tagsStr = prompt("タグ（カンマ区切り）", (prompt.tags || []).join(", ")) || "";
  prompt.tags = tagsStr.split(",").map((t) => t.trim()).filter(Boolean).sort();
  prompt.updatedAt = new Date().toISOString();
  saveConfig().then(() => {
    renderPromptList();
    renderPromptFilters();
  });
}

function chooseTableForPrompt(id) {
  const prompt = config.prompts.find((p) => p.id === id);
  if (!prompt) return;
  const tables = Array.isArray(config.settings?.tables) ? config.settings.tables : [];
  const choice = prompt(`テーブルを入力/選択 (${tables.join(", ")})`, prompt.table || "");
  if (choice === null) return;
  prompt.table = choice.trim();
  prompt.updatedAt = new Date().toISOString();
  saveConfig().then(() => {
    renderPromptList();
    renderPromptFilters();
  });
}

async function copyPromptToClipboard(promptText) {
  try {
    await navigator.clipboard.writeText(promptText);
    showToast("クリップボードにコピーしました");
  } catch (err) {
    console.error("Copy error:", err);
    alert("クリップボードへのコピーに失敗しました: " + err.message);
  }
}

function exportPrompts() {
  const promptsData = {
    version: 1,
    prompts: config.prompts.map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
      tags: p.tags,
      table: p.table,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      extra: p.extra || {},
    })),
  };
  const blob = new Blob([JSON.stringify(promptsData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "prompts-config.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("プロンプトをエクスポートしました");
}

async function onImportPrompts(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (Array.isArray(data.prompts)) {
      for (const item of data.prompts) {
        const prompt = ensurePrompt(item);
        const existing = config.prompts.find((p) => p.id === prompt.id);
        if (existing) {
          Object.assign(existing, prompt);
        } else {
          config.prompts.push(prompt);
        }
      }
    }
    await saveConfig();
    renderPromptList();
    renderPromptFilters();
    showToast("プロンプトをインポートしました");
  } catch (err) {
    console.error(err);
    alert("インポートに失敗しました: " + err.message);
  } finally {
    event.target.value = "";
  }
}


