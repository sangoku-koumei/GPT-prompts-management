const api = typeof browser !== "undefined" ? browser : chrome;
const STORAGE_KEY = "gpts:free:config";
const MAX_ITEMS = 5;

const DEFAULT_CONFIG = {
  version: 1,
  gpts: [],
  prompts: [],
};

const state = {
  currentTab: "gpts",
  config: { version: 1, gpts: [], prompts: [] },
  editingPromptId: null,
};

let toastTimer = null;

const els = {};

// openPromptModal関数を先に定義（hoisting問題を避けるため）
function openPromptModal(promptId = null) {
  const modal = document.getElementById("sp-modal");
  const titleInput = document.getElementById("sp-modal-title-input");
  const contentInput = document.getElementById("sp-modal-content-input");
  const modalTitle = document.getElementById("sp-modal-title");
  
  if (!modal) {
    console.error("プロンプトモーダルが見つかりません");
    alert("モーダル要素が見つかりません。ページを再読み込みしてください。");
    return;
  }
  
  state.editingPromptId = promptId;
  
  // モーダルを確実に表示
  modal.classList.remove("hidden");
  modal.style.display = "flex";
  modal.style.zIndex = "10000";
  
  if (promptId) {
    const promptItem = (state.config.prompts || []).find((p) => p.id === promptId);
    if (promptItem) {
      if (modalTitle) modalTitle.textContent = "プロンプト編集";
      if (titleInput) titleInput.value = promptItem.title;
      if (contentInput) contentInput.value = promptItem.content;
    }
  } else {
    if (modalTitle) modalTitle.textContent = "プロンプト追加";
    if (titleInput) titleInput.value = "";
    if (contentInput) contentInput.value = "";
  }
  
  setTimeout(() => {
    if (titleInput) titleInput.focus();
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

document.addEventListener("DOMContentLoaded", async () => {
  try {
    bindElements();
    attachHandlers();
    await loadConfig();
    renderAll();
    setStatus(`準備完了 (GPTs: ${state.config.gpts.length}/${MAX_ITEMS}, プロンプト: ${state.config.prompts.length}/${MAX_ITEMS})`);
  } catch (e) {
    console.error(e);
    setStatus("エラー: " + (e?.message || e));
    showToast("初期化に失敗しました。再読み込みしてください。");
  }
});

function bindElements() {
  els.status = document.getElementById("sp-status");
  els.tabGpts = document.getElementById("tab-gpts");
  els.tabPrompts = document.getElementById("tab-prompts");
  els.sectionGpts = document.getElementById("section-gpts");
  els.sectionPrompts = document.getElementById("section-prompts");
  els.saveTabBtn = document.getElementById("sp-save-tab");
  els.addPromptBtn = document.getElementById("sp-add-prompt");
  els.gptsList = document.getElementById("sp-gpts-list");
  els.promptsList = document.getElementById("sp-prompts-list");
  els.toast = document.getElementById("sp-toast");
}

function attachHandlers() {
  els.tabGpts.addEventListener("click", () => switchTab("gpts"));
  els.tabPrompts.addEventListener("click", () => switchTab("prompts"));
  els.saveTabBtn.addEventListener("click", saveCurrentTab);
  els.addPromptBtn.addEventListener("click", () => openPromptModal());

  // モーダル
  const modalClose = document.getElementById("sp-modal-close");
  if (modalClose) modalClose.addEventListener("click", closePromptModal);
  
  const modalCancel = document.getElementById("sp-modal-cancel");
  if (modalCancel) modalCancel.addEventListener("click", closePromptModal);
  
  const modalSave = document.getElementById("sp-modal-save");
  if (modalSave) modalSave.addEventListener("click", savePrompt);
}

function switchTab(tab) {
  state.currentTab = tab;
  els.tabGpts.classList.toggle("active", tab === "gpts");
  els.tabPrompts.classList.toggle("active", tab === "prompts");
  els.sectionGpts.classList.toggle("active", tab === "gpts");
  els.sectionPrompts.classList.toggle("active", tab === "prompts");
  renderAll();
}

async function loadConfig() {
  const stored = await api.storage.local.get(STORAGE_KEY);
  const raw = stored[STORAGE_KEY];
  if (raw) {
    state.config = ensureConfig(raw);
  } else {
    state.config = structuredClone(DEFAULT_CONFIG);
    await saveConfig();
  }
}

function ensureConfig(raw) {
  const cfg = structuredClone(DEFAULT_CONFIG);
  cfg.version = typeof raw.version === "number" ? raw.version : 1;
  cfg.gpts = (raw.gpts || []).slice(0, MAX_ITEMS).map(ensureGpts);
  cfg.prompts = (raw.prompts || []).slice(0, MAX_ITEMS).map(ensurePrompt);
  return cfg;
}

function ensureGpts(item) {
  return {
    id: String(item.id || crypto.randomUUID()),
    name: String(item.name || "無題"),
    url: String(item.url || ""),
    description: String(item.description || ""),
  };
}

function ensurePrompt(item) {
  return {
    id: String(item.id || crypto.randomUUID()),
    title: String(item.title || "無題"),
    content: String(item.content || ""),
  };
}

async function saveConfig() {
  state.config.gpts = state.config.gpts.slice(0, MAX_ITEMS);
  state.config.prompts = state.config.prompts.slice(0, MAX_ITEMS);
  await api.storage.local.set({ [STORAGE_KEY]: state.config });
}

function renderAll() {
  renderGptsList();
  renderPromptsList();
}

function renderGptsList() {
  els.gptsList.innerHTML = "";
  if (state.config.gpts.length === 0) {
    els.gptsList.innerHTML = '<div class="sp-empty">GPTsがありません</div>';
    return;
  }
  state.config.gpts.forEach((g) => {
    els.gptsList.appendChild(renderGptsItem(g));
  });
}

function renderGptsItem(g) {
  const item = document.createElement("div");
  item.className = "sp-item";
  item.innerHTML = `
    <div class="sp-item-header">
      <a href="${escapeHtml(g.url)}" target="_blank" rel="noopener noreferrer" class="sp-item-title">${escapeHtml(g.name)}</a>
      <div class="sp-item-actions"></div>
    </div>
    <div class="sp-item-content">${escapeHtml(g.description || "")}</div>
  `;
  const actions = item.querySelector(".sp-item-actions");
  actions.appendChild(makeButton("編集", () => editGpts(g.id)));
  actions.appendChild(makeButton("削除", () => deleteGpts(g.id)));
  return item;
}

function renderPromptsList() {
  els.promptsList.innerHTML = "";
  if (state.config.prompts.length === 0) {
    els.promptsList.innerHTML = '<div class="sp-empty">プロンプトがありません</div>';
    return;
  }
  state.config.prompts.forEach((p) => {
    els.promptsList.appendChild(renderPromptItem(p));
  });
}

function renderPromptItem(p) {
  const item = document.createElement("div");
  item.className = "sp-item";
  item.innerHTML = `
    <div class="sp-item-header">
      <div class="sp-item-title">${escapeHtml(p.title)}</div>
      <div class="sp-item-actions"></div>
    </div>
    <div class="sp-item-content">${escapeHtml(p.content)}</div>
  `;
  const actions = item.querySelector(".sp-item-actions");
  actions.appendChild(makeButton("編集", () => openPromptModal(p.id)));
  actions.appendChild(makeButton("クリップボードにコピー", () => copyPromptToClipboard(p.content)));
  actions.appendChild(makeButton("削除", () => deletePrompt(p.id)));
  return item;
}

function makeButton(label, handler) {
  const btn = document.createElement("button");
  btn.textContent = label;
  btn.className = "sp-btn-small";
  btn.addEventListener("click", handler);
  return btn;
}

async function saveCurrentTab() {
  if (state.config.gpts.length >= MAX_ITEMS) {
    alert(`GPTsは最大${MAX_ITEMS}つまで保存できます。`);
    return;
  }

  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブが見つかりません");

    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
    });

    if (!result || !result.name || !result.url) {
      alert("取り込みできませんでした。ChatGPTのGPTページを開いているか確認してください。");
      return;
    }

    const entry = ensureGpts({
      id: crypto.randomUUID(),
      name: result.name,
      url: result.url,
      description: result.description || "",
    });

    state.config.gpts.push(entry);
    await saveConfig();
    renderAll();
    setStatus(`準備完了 (GPTs: ${state.config.gpts.length}/${MAX_ITEMS}, プロンプト: ${state.config.prompts.length}/${MAX_ITEMS})`);
    showToast("保存しました");
  } catch (err) {
    console.error(err);
    alert("保存に失敗しました: " + err.message);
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

  return {
    name: name || "",
    url: location.href,
    description,
  };
}

async function savePrompt() {
  const titleInput = document.getElementById("sp-modal-title-input");
  const contentInput = document.getElementById("sp-modal-content-input");

  if (!titleInput || !contentInput) {
    console.error("モーダルの入力欄が見つかりません");
    return;
  }

  const title = titleInput.value.trim();
  const content = contentInput.value.trim();

  if (!title || !content) {
    alert("タイトルとプロンプト内容は必須です");
    return;
  }

  if (state.config.prompts.length >= MAX_ITEMS && !state.editingPromptId) {
    alert(`プロンプトは最大${MAX_ITEMS}つまで保存できます。`);
    return;
  }

  if (state.editingPromptId) {
    const existingPromptItem = state.config.prompts.find((item) => item.id === state.editingPromptId);
    if (existingPromptItem) {
      existingPromptItem.title = title;
      existingPromptItem.content = content;
    }
  } else {
    const newPrompt = ensurePrompt({
      id: crypto.randomUUID(),
      title,
      content,
    });
    state.config.prompts.push(newPrompt);
  }

  await saveConfig();
  closePromptModal();
  renderAll();
  setStatus(`準備完了 (GPTs: ${state.config.gpts.length}/${MAX_ITEMS}, プロンプト: ${state.config.prompts.length}/${MAX_ITEMS})`);
  showToast(state.editingPromptId ? "プロンプトを更新しました" : "プロンプトを追加しました");
}

async function editGpts(id) {
  const entry = state.config.gpts.find((g) => g.id === id);
  if (!entry) return;
  const name = prompt("タイトル", entry.name) ?? entry.name;
  const url = prompt("URL", entry.url) ?? entry.url;
  const description = prompt("説明", entry.description) ?? entry.description;
  entry.name = name || entry.name;
  entry.url = url || entry.url;
  entry.description = description;
  await saveConfig();
  renderAll();
  showToast("更新しました");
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

async function deleteGpts(id) {
  if (!confirm("削除しますか？")) return;
  state.config.gpts = state.config.gpts.filter((g) => g.id !== id);
  await saveConfig();
  renderAll();
  setStatus(`準備完了 (GPTs: ${state.config.gpts.length}/${MAX_ITEMS}, プロンプト: ${state.config.prompts.length}/${MAX_ITEMS})`);
  showToast("削除しました");
}

async function deletePrompt(id) {
  if (!confirm("削除しますか？")) return;
  state.config.prompts = state.config.prompts.filter((p) => p.id !== id);
  await saveConfig();
  renderAll();
  setStatus(`準備完了 (GPTs: ${state.config.gpts.length}/${MAX_ITEMS}, プロンプト: ${state.config.prompts.length}/${MAX_ITEMS})`);
  showToast("削除しました");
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
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 1800);
}


