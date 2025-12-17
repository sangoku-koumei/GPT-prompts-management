const api = typeof browser !== "undefined" ? browser : chrome;
const STORAGE_KEY = "gpts:free:config";
const MAX_ITEMS = 5;

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("openOptions").addEventListener("click", () => {
    api.runtime.openOptionsPage();
  });
  document.getElementById("saveCurrentTab").addEventListener("click", saveCurrentTab);
});

async function saveCurrentTab() {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("アクティブなタブがありません");

    const stored = await api.storage.local.get(STORAGE_KEY);
    const raw = stored[STORAGE_KEY] || { version: 1, gpts: [], prompts: [] };
    const config = ensureConfig(raw);

    if (config.gpts.length >= MAX_ITEMS) {
      alert(`GPTsは最大${MAX_ITEMS}つまで保存できます。`);
      return;
    }

    const [{ result }] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
    });

    if (!result?.name || !result?.url) {
      alert("取り込みできませんでした。ChatGPTのGPTページを開いているか確認してください。");
      return;
    }

    const entry = {
      id: crypto.randomUUID(),
      name: result.name,
      url: result.url,
      description: result.description || "",
    };

    config.gpts.push(entry);
    await api.storage.local.set({ [STORAGE_KEY]: config });
    alert("保存しました");
  } catch (err) {
    console.error(err);
    alert("保存に失敗しました: " + err.message);
  }
}

function ensureConfig(raw) {
  return {
    version: typeof raw.version === "number" ? raw.version : 1,
    gpts: (raw.gpts || []).slice(0, MAX_ITEMS),
    prompts: (raw.prompts || []).slice(0, MAX_ITEMS),
  };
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





