const api = typeof browser !== "undefined" ? browser : chrome;
const STORAGE_KEY = "gpts:config";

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

const state = {
  view: "main",
  query: "",
  table: "",
  selectedId: "",
  config: { version: 1, settings: {}, gpts: [], prompts: [] },
  currentMode: "gpts",
  promptQuery: "",
  promptTable: "",
  promptSelectedId: "",
  editingPromptId: null,
};

let toastTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
  console.log("sidepanel.js: DOMContentLoaded 開始");
  try {
    console.log("sidepanel.js: loadConfig 開始");
    await loadConfig();
    console.log("sidepanel.js: bindEvents 開始");
    bindEvents();
    console.log("sidepanel.js: renderList 開始");
    renderList();
    console.log("sidepanel.js: 初期化完了");
    setStatus(`準備完了 (GPTs: ${state.config.gpts.length}件, プロンプト: ${(state.config.prompts || []).length}件)`);
  } catch (e) {
    console.error("初期化エラー:", e);
    console.error("エラースタック:", e.stack);
    setStatus("エラー: " + (e?.message || String(e)));
    showToast("初期化に失敗しました。再読み込みしてください。");
  }
});

function bindEvents() {
  const openOptions = document.getElementById("sp-open-options");
  if (openOptions) openOptions.addEventListener("click", () => api.runtime.openOptionsPage());
  
  const scrape = document.getElementById("sp-scrape");
  if (scrape) scrape.addEventListener("click", scrapeSingle);
  
  const scrapeSidebar = document.getElementById("sp-scrape-sidebar");
  if (scrapeSidebar) scrapeSidebar.addEventListener("click", () => bulkImport("sidebar"));
  
  const scrapePage = document.getElementById("sp-scrape-page");
  if (scrapePage) scrapePage.addEventListener("click", () => bulkImport("page"));
  
  const openSettings = document.getElementById("sp-open-settings");
  if (openSettings) openSettings.addEventListener("click", () => switchView("settings"));
  
  const back = document.getElementById("sp-back");
  if (back) back.addEventListener("click", () => switchView("main"));
  
  const addTableBtn = document.getElementById("sp-add-table");
  if (addTableBtn) addTableBtn.addEventListener("click", addTable);
  
  const tableInput = document.getElementById("sp-table-input");
  if (tableInput) {
    tableInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        addTable();
      }
    });
  }

  const search = document.getElementById("sp-search");
  if (search) {
    search.addEventListener("input", (e) => {
      state.query = e.target.value;
      renderList();
    });
  }
  
  const tableFilter = document.getElementById("sp-table-filter");
  if (tableFilter) {
    tableFilter.addEventListener("change", (e) => {
      state.table = e.target.value;
      renderList();
    });
  }

  // タブ切り替え
  const tabGpts = document.getElementById("sp-tab-gpts");
  console.log("sp-tab-gpts要素:", tabGpts);
  if (tabGpts) {
    tabGpts.addEventListener("click", () => {
      console.log("GPTsタブがクリックされました");
      switchMode("gpts");
    });
  } else {
    console.error("sp-tab-gpts要素が見つかりません");
  }
  
  const tabPrompts = document.getElementById("sp-tab-prompts");
  console.log("sp-tab-prompts要素:", tabPrompts);
  if (tabPrompts) {
    tabPrompts.addEventListener("click", () => {
      console.log("プロンプトタブがクリックされました");
      switchMode("prompts");
    });
  } else {
    console.error("sp-tab-prompts要素が見つかりません");
  }

  // プロンプト関連
  const promptAdd = document.getElementById("sp-prompt-add");
  console.log("sp-prompt-add要素:", promptAdd);
  if (promptAdd) {
    promptAdd.addEventListener("click", () => {
      console.log("プロンプト追加ボタンがクリックされました");
      openPromptModal();
    });
  } else {
    console.error("sp-prompt-add要素が見つかりません");
  }
  
  const promptSearch = document.getElementById("sp-prompt-search");
  if (promptSearch) {
    promptSearch.addEventListener("input", (e) => {
      state.promptQuery = e.target.value;
      renderPromptList();
    });
  }
  
  const promptTableFilter = document.getElementById("sp-prompt-table-filter");
  if (promptTableFilter) {
    promptTableFilter.addEventListener("change", (e) => {
      state.promptTable = e.target.value;
      renderPromptList();
    });
  }

  // モーダル
  const modalClose = document.getElementById("sp-modal-close");
  if (modalClose) modalClose.addEventListener("click", closePromptModal);
  
  const modalCancel = document.getElementById("sp-modal-cancel");
  if (modalCancel) modalCancel.addEventListener("click", closePromptModal);
  
  const modalSave = document.getElementById("sp-modal-save");
  if (modalSave) modalSave.addEventListener("click", savePrompt);
}

function switchView(view) {
  state.view = view;
  const viewMain = document.getElementById("view-main");
  const viewSettings = document.getElementById("view-settings");
  const viewPrompts = document.getElementById("view-prompts");
  
  if (viewMain) viewMain.classList.toggle("hidden", view !== "main");
  if (viewSettings) viewSettings.classList.toggle("hidden", view !== "settings");
  if (viewPrompts) viewPrompts.classList.toggle("hidden", view !== "prompts");
  
  // settingsビューでは、mainとpromptsを非表示にする
  if (view === "settings") {
    if (viewMain) viewMain.classList.add("hidden");
    if (viewPrompts) viewPrompts.classList.add("hidden");
  }
}

function switchMode(mode) {
  console.log("switchMode called with:", mode);
  state.currentMode = mode;
  state.view = "main"; // モード切り替え時はmainビューに戻す
  
  const tabGpts = document.getElementById("sp-tab-gpts");
  const tabPrompts = document.getElementById("sp-tab-prompts");
  const viewMain = document.getElementById("view-main");
  const viewPrompts = document.getElementById("view-prompts");
  const viewSettings = document.getElementById("view-settings");
  
  if (tabGpts) {
    if (mode === "gpts") {
      tabGpts.classList.add("active");
    } else {
      tabGpts.classList.remove("active");
    }
  }
  if (tabPrompts) {
    if (mode === "prompts") {
      tabPrompts.classList.add("active");
    } else {
      tabPrompts.classList.remove("active");
    }
  }
  if (viewMain) {
    if (mode === "gpts") {
      viewMain.classList.remove("hidden");
    } else {
      viewMain.classList.add("hidden");
    }
  }
  if (viewPrompts) {
    if (mode === "prompts") {
      viewPrompts.classList.remove("hidden");
    } else {
      viewPrompts.classList.add("hidden");
    }
  }
  if (viewSettings) {
    viewSettings.classList.add("hidden");
  }
  
  if (mode === "prompts") {
    renderPromptList();
    renderPromptTableControls();
  } else {
    renderList();
  }
}

async function loadConfig() {
  const stored = await api.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY];
  if (raw) {
    state.config = ensureConfig(raw);
  } else {
    state.config = ensureConfig({ version: 1, settings: {}, gpts: [], prompts: [] });
    await loadDefaultData();
  }
  renderTableControls();
  renderPromptTableControls();
  return state.config;
}

async function scrapeSingle() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブが見つかりません");
    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
    });
    if (!result?.name || !result?.url) throw new Error("取り込めるGPTが見つかりません");
    const entry = buildEntry(result, "single");
    await saveEntry(entry);
    showToast("取り込みました");
  } catch (e) {
    console.error(e);
    alert("取り込みに失敗しました: " + e.message);
  }
}

async function bulkImport(mode) {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブが見つかりません");
    const func = mode === "sidebar" ? scrapeSidebarEntries : scrapePageEntries;
    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func,
    });
    if (!Array.isArray(result) || result.length === 0) {
      alert("取り込めるGPTが見つかりませんでした。");
      return;
    }
    const stored = await api.storage.local.get(STORAGE_KEY);
    const raw = stored[STORAGE_KEY] || { version: 1, settings: {}, gpts: [] };
    const config = ensureConfig(raw);
    let added = 0;
    let updated = 0;
    for (const item of result) {
      if (!item?.name || !item?.url) continue;
      const entry = buildEntry(item, mode);
      const existed = !!findExisting(config, entry);
      upsert(config, entry);
      if (existed) updated += 1;
      else added += 1;
    }
    await api.storage.local.set({ [STORAGE_KEY]: config });
    state.config = config;
    renderList();
    showToast(`取り込み: 新規 ${added} / 既存 ${updated}`);
  } catch (e) {
    console.error(e);
    alert("取り込みに失敗しました: " + e.message);
  }
}

function renderList() {
  const container = document.getElementById("sp-list");
  if (!container) return;
  const items = filterEntries(state.config.gpts);
  syncSelection(items);
  if (items.length === 0) {
    const msg =
      state.table || (state.config.settings?.tables || []).length === 0
        ? "該当なし"
        : "テーブルを選択してください";
    container.innerHTML = `<div class="sp-empty">${msg}</div>`;
    renderSelected(null);
    return;
  }
  const frag = document.createDocumentFragment();
  items.slice(0, 100).forEach((g) => frag.appendChild(renderItem(g)));
  container.innerHTML = "";
  container.appendChild(frag);
  const current = items.find((x) => x.id === state.selectedId) || items[0];
  renderSelected(current);
}

function filterEntries(entries) {
  const q = normalize(state.query);
  return entries
    .filter((e) => {
      if (state.table) {
        if (getTable(e) !== state.table) return false;
      } else {
        if (getTable(e)) return false;
      }
      if (!q) return true;
      const haystack = normalize([e.name, e.description, e.instructions].join(" "));
      return haystack.includes(q);
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

function renderItem(g) {
  const btn = document.createElement("button");
  btn.className = "sp-item";
  if (g.id === state.selectedId) btn.classList.add("selected");
  btn.textContent = g.name || "(無題)";
  btn.addEventListener("click", () => {
    state.selectedId = g.id;
    renderList();
  });
  btn.addEventListener("dblclick", () => {
    if (g.url) window.open(g.url, "_blank", "noopener,noreferrer");
  });
  return btn;
}

function renderSelected(entry) {
  const box = document.getElementById("sp-selected");
  if (!box) return;
  if (!entry) {
    box.innerHTML = `<div class="label">未選択</div>`;
    return;
  }
  box.innerHTML = `
    <div class="label">${escapeHtml(entry.name)}</div>
    <div class="actions">
      <button id="sp-edit-entry">詳細/編集</button>
    </div>
  `;
  const editBtn = document.getElementById("sp-edit-entry");
  editBtn?.addEventListener("click", () => editEntry(entry.id));
}

function syncSelection(items) {
  if (!state.selectedId && items.length > 0) {
    state.selectedId = items[0].id;
    return;
  }
  if (state.selectedId && !items.find((x) => x.id === state.selectedId)) {
    state.selectedId = items.length ? items[0].id : "";
  }
}

function renderTableControls() {
  const tables = Array.isArray(state.config.settings?.tables)
    ? state.config.settings.tables
    : [];
  const filter = document.getElementById("sp-table-filter");
  if (filter) {
    filter.innerHTML = "";
    const optAll = document.createElement("option");
    optAll.value = "";
    optAll.textContent = tables.length ? "テーブル未指定" : "テーブル未設定";
    filter.appendChild(optAll);
    tables.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      if (state.table === t) opt.selected = true;
      filter.appendChild(opt);
    });
    if (!state.table && tables.length > 0) {
      state.table = tables[0];
      filter.value = state.table;
    }
  }

  const list = document.getElementById("sp-table-list");
  if (list) {
    list.innerHTML = "";
    tables.forEach((t) => {
      const row = document.createElement("div");
      row.className = "sp-table-chip";
      row.innerHTML = `<span>${t}</span><button data-name="${t}">削除</button>`;
      row.querySelector("button")?.addEventListener("click", () => removeTable(t));
      list.appendChild(row);
    });
  }
}

function addTable() {
  const input = document.getElementById("sp-table-input");
  const name = input?.value.trim();
  if (!name) return;
  const tables = Array.isArray(state.config.settings?.tables)
    ? [...state.config.settings.tables]
    : [];
  if (!tables.includes(name)) {
    tables.push(name);
    state.config.settings.tables = tables;
    saveConfig().then(() => {
      renderTableControls();
      renderList();
      showToast("テーブルを追加しました");
    });
  }
  if (input) input.value = "";
}

function removeTable(name) {
  const tables = Array.isArray(state.config.settings?.tables)
    ? state.config.settings.tables.filter((t) => t !== name)
    : [];
  state.config.settings.tables = tables;
  state.config.gpts.forEach((e) => {
    if (getTable(e) === name) {
      setTable(e, "");
    }
  });
  saveConfig().then(() => {
    renderTableControls();
    renderList();
  });
}

async function saveEntry(entry) {
  const stored = await api.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY] || { version: 1, settings: {}, gpts: [] };
  const config = ensureConfig(raw);
  upsert(config, entry);
  await api.storage.local.set({ [STORAGE_KEY]: config });
  state.config = config;
  renderList();
}

function ensureConfig(raw) {
  const settings = typeof raw.settings === "object" && raw.settings !== null ? { ...raw.settings } : {};
  if (!Array.isArray(settings.tables)) settings.tables = [];
  return {
    version: typeof raw.version === "number" ? raw.version : 1,
    settings,
    gpts: (raw.gpts || []).map(ensureEntry),
    prompts: (raw.prompts || []).map(ensurePrompt),
  };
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
      lastUsedAt: usage.lastUsedAt || null,
      count: Number.isFinite(usage.count) ? usage.count : 0,
    },
    extra: typeof item.extra === "object" && item.extra !== null ? { ...item.extra } : {},
  };
}

function buildEntry(item, source) {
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
  return entry;
}

async function saveConfig() {
  await api.storage.local.set({ [STORAGE_KEY]: state.config });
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
      if (!category && rule.category) category = rule.category;
    }
  }
  entry.tags = Array.from(tags).sort();
  entry.workspaces = Array.from(workspaces).sort();
  entry.category = category;
}

function addImportMeta(entry, source) {
  entry.extra = {
    ...(entry.extra || {}),
    importedAt: new Date().toISOString(),
    source,
  };
}

function getTable(entry) {
  return (entry.extra && entry.extra.table) || "";
}

function setTable(entry, tableName) {
  entry.extra = { ...(entry.extra || {}), table: tableName };
}

function normalize(text) {
  return (text || "").toLowerCase().trim();
}

function upsert(config, entry) {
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

function findExisting(config, entry) {
  return (
    config.gpts.find((g) => g.url && entry.url && g.url === entry.url) ||
    config.gpts.find((g) => !entry.url && g.id === entry.id) ||
    null
  );
}

function showToast(message) {
  const toast = document.getElementById("sp-toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
}

function setStatus(text) {
  const el = document.getElementById("sp-status");
  if (el) el.textContent = text;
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

async function loadDefaultData() {
  try {
    const res = await fetch(api.runtime.getURL("default-data.json"));
    if (!res.ok) return;
    const data = await res.json();
    const cfg = ensureConfig(data);
    state.config = cfg;
    await api.storage.local.set({ [STORAGE_KEY]: cfg });
  } catch (e) {
    console.error("デフォルトデータ読み込み失敗", e);
  }
}

function editEntry(id) {
  api.runtime.openOptionsPage();
}

// === ページ内で実行される関数群 ===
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

// プロンプト関連の関数
function renderPromptList() {
  const container = document.getElementById("sp-prompt-list");
  if (!container) return;
  const items = filterPrompts(state.config.prompts || []);
  syncPromptSelection(items);
  if (items.length === 0) {
    container.innerHTML = `<div class="sp-empty">プロンプトがありません</div>`;
    renderPromptSelected(null);
    return;
  }
  const frag = document.createDocumentFragment();
  items.slice(0, 100).forEach((p) => frag.appendChild(renderPromptItem(p)));
  container.innerHTML = "";
  container.appendChild(frag);
  const current = items.find((x) => x.id === state.promptSelectedId) || items[0];
  renderPromptSelected(current);
}

function filterPrompts(prompts) {
  const q = normalize(state.promptQuery);
  return prompts
    .filter((p) => {
      if (state.promptTable && p.table !== state.promptTable) return false;
      if (!q) return true;
      const haystack = normalize([p.title, p.content, (p.tags || []).join(" ")].join(" "));
      return haystack.includes(q);
    })
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

function renderPromptItem(p) {
  const btn = document.createElement("button");
  btn.className = "sp-item";
  if (p.id === state.promptSelectedId) btn.classList.add("selected");
  btn.textContent = p.title || "(無題)";
  btn.addEventListener("click", () => {
    state.promptSelectedId = p.id;
    renderPromptList();
  });
  btn.addEventListener("dblclick", () => {
    copyPromptToClipboard(p.content);
  });
  return btn;
}

function renderPromptSelected(prompt) {
  const box = document.getElementById("sp-prompt-selected");
  if (!box) return;
  if (!prompt) {
    box.innerHTML = `<div class="label">未選択</div>`;
    return;
  }
  box.innerHTML = `
    <div style="flex: 1;">
      <div class="label">${escapeHtml(prompt.title)}</div>
      <div class="sp-selected-content">${escapeHtml(prompt.content)}</div>
      ${(prompt.tags || []).length > 0 ? `<div style="margin-top: 8px;">${(prompt.tags || []).map((t) => `<span class="tag" style="margin-right: 4px; padding: 3px 8px; border-radius: 10px; background: #e4f1ff; color: #1f2933; font-size: 12px;">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
      ${prompt.table ? `<div style="margin-top: 4px;"><span class="badge" style="padding: 2px 6px; border-radius: 6px; font-size: 11px; background: #e5ecf6; color: #1f2933;">${escapeHtml(prompt.table)}</span></div>` : ""}
    </div>
    <div class="actions actions-vertical">
      <button id="sp-prompt-edit">編集</button>
      <button id="sp-prompt-paste">クリップボードにコピー</button>
    </div>
  `;
  document.getElementById("sp-prompt-edit")?.addEventListener("click", () => openPromptModal(prompt.id));
  document.getElementById("sp-prompt-paste")?.addEventListener("click", () => copyPromptToClipboard(prompt.content));
}

function syncPromptSelection(items) {
  if (!state.promptSelectedId && items.length > 0) {
    state.promptSelectedId = items[0].id;
    return;
  }
  if (state.promptSelectedId && !items.find((x) => x.id === state.promptSelectedId)) {
    state.promptSelectedId = items.length ? items[0].id : "";
  }
}

function renderPromptTableControls() {
  const tables = Array.isArray(state.config.settings?.tables) ? state.config.settings.tables : [];
  const filter = document.getElementById("sp-prompt-table-filter");
  if (filter) {
    filter.innerHTML = "";
    const optAll = document.createElement("option");
    optAll.value = "";
    optAll.textContent = tables.length ? "テーブル未指定" : "テーブル未設定";
    filter.appendChild(optAll);
    tables.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = t;
      opt.textContent = t;
      if (state.promptTable === t) opt.selected = true;
      filter.appendChild(opt);
    });
  }
}

function openPromptModal(promptId = null) {
  console.log("openPromptModal called with promptId:", promptId);
  const modal = document.getElementById("sp-modal");
  const titleInput = document.getElementById("sp-modal-title-input");
  const contentInput = document.getElementById("sp-modal-content-input");
  const tagsInput = document.getElementById("sp-modal-tags-input");
  const tableInput = document.getElementById("sp-modal-table-input");
  const modalTitle = document.getElementById("sp-modal-title");

  console.log("モーダル要素:", { modal, titleInput, contentInput, tagsInput, tableInput, modalTitle });

  if (!modal || !titleInput || !contentInput || !tagsInput || !tableInput || !modalTitle) {
    console.error("モーダルの要素が見つかりません", { modal, titleInput, contentInput, tagsInput, tableInput, modalTitle });
    return;
  }

  state.editingPromptId = promptId;

  // テーブル選択肢を更新
  const tables = Array.isArray(state.config.settings?.tables) ? state.config.settings.tables : [];
  tableInput.innerHTML = '<option value="">テーブル指定なし</option>';
  tables.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    tableInput.appendChild(opt);
  });

  if (promptId) {
    const prompt = (state.config.prompts || []).find((p) => p.id === promptId);
    if (prompt) {
      modalTitle.textContent = "プロンプト編集";
      titleInput.value = prompt.title;
      contentInput.value = prompt.content;
      tagsInput.value = (prompt.tags || []).join(", ");
      tableInput.value = prompt.table || "";
    }
  } else {
    modalTitle.textContent = "プロンプト追加";
    titleInput.value = "";
    contentInput.value = "";
    tagsInput.value = "";
    tableInput.value = "";
  }

  // モーダルを確実に表示
  modal.classList.remove("hidden");
  modal.style.display = "flex";
  console.log("モーダルを表示しました", modal.style.display, modal.classList);
  setTimeout(() => {
    titleInput.focus();
  }, 100);
}

function closePromptModal() {
  const modal = document.getElementById("sp-modal");
  if (modal) {
    modal.classList.add("hidden");
    modal.style.display = "none";
  }
  state.editingPromptId = null;
}

async function savePrompt() {
  const titleInput = document.getElementById("sp-modal-title-input");
  const contentInput = document.getElementById("sp-modal-content-input");
  const tagsInput = document.getElementById("sp-modal-tags-input");
  const tableInput = document.getElementById("sp-modal-table-input");

  if (!titleInput || !contentInput || !tagsInput || !tableInput) {
    console.error("モーダルの入力欄が見つかりません");
    return;
  }

  const title = titleInput.value.trim();
  const content = contentInput.value.trim();
  const tagsStr = tagsInput.value.trim();
  const table = tableInput.value.trim();

  if (!title || !content) {
    alert("タイトルとプロンプト内容は必須です");
    return;
  }

  const tags = tagsStr.split(",").map((t) => t.trim()).filter(Boolean);
  const allTags = tags.sort();

  if (!state.config.prompts) state.config.prompts = [];

  if (state.editingPromptId) {
    const prompt = state.config.prompts.find((p) => p.id === state.editingPromptId);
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
    state.config.prompts.push(prompt);
  }

  await saveConfig();
  closePromptModal();
  renderPromptList();
  renderPromptTableControls();
  showToast(state.editingPromptId ? "プロンプトを更新しました" : "プロンプトを追加しました");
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
