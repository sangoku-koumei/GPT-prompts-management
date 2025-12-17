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

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("openOptions").addEventListener("click", () => {
    api.runtime.openOptionsPage();
  });
  document.getElementById("scrapeQuick").addEventListener("click", scrapeAndSave);
});

async function scrapeAndSave() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブがありません");

    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
    });

    if (!result?.name || !result?.url) {
      alert("取り込みできませんでした。ChatGPTのGPTページを開いているか確認してください。");
      return;
    }

    const stored = await api.storage.local.get(STORAGE_KEY);
    const raw = stored[STORAGE_KEY] || { version: 1, settings: {}, gpts: [] };
    const config = ensureConfig(raw);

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
    classifyEntry(entry);
    upsert(config, entry);

    await api.storage.local.set({ [STORAGE_KEY]: config });
    alert("取り込みました");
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

function ensureConfig(raw) {
  return {
    version: typeof raw.version === "number" ? raw.version : 1,
    settings: raw.settings || {},
    gpts: (raw.gpts || []).map(ensureEntry),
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







