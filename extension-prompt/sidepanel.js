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
  config: { version: 1, settings: {}, gpts: [] },
};

let toastTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
  try {
    bindEvents();
    await loadConfig();
    renderList();
    setStatus(`準備完了 (${state.config.gpts.length}件)`);
  } catch (e) {
    console.error(e);
    setStatus("エラー: " + (e?.message || e));
    showToast("初期化に失敗しました。再読み込みしてください。");
  }
});

function bindEvents() {
  document.getElementById("sp-open-options").addEventListener("click", () => api.runtime.openOptionsPage());
  document.getElementById("sp-scrape").addEventListener("click", scrapeSingle);
  document.getElementById("sp-scrape-sidebar").addEventListener("click", () => bulkImport("sidebar"));
  document.getElementById("sp-scrape-page").addEventListener("click", () => bulkImport("page"));
  document.getElementById("sp-open-settings").addEventListener("click", () => switchView("settings"));
  document.getElementById("sp-back").addEventListener("click", () => switchView("main"));
  document.getElementById("sp-add-table").addEventListener("click", addTable);
  const tableInput = document.getElementById("sp-table-input");
  tableInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      addTable();
    }
  });

  const search = document.getElementById("sp-search");
  search.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderList();
  });
  document.getElementById("sp-table-filter").addEventListener("change", (e) => {
    state.table = e.target.value;
    renderList();
  });
}

function switchView(view) {
  state.view = view;
  document.getElementById("view-main").classList.toggle("hidden", view !== "main");
  document.getElementById("view-settings").classList.toggle("hidden", view !== "settings");
}

async function loadConfig() {
  const stored = await api.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY];
  if (raw) {
    state.config = ensureConfig(raw);
  } else {
    state.config = ensureConfig({ version: 1, settings: {}, gpts: [] });
    await loadDefaultData();
  }
  renderTableControls();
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
