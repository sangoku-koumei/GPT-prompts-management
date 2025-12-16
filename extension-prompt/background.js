const api = typeof browser !== "undefined" ? browser : chrome;

api.runtime.onInstalled.addListener(() => {
  // アクションアイコンクリックでサイドパネルを開く
  if (api.sidePanel?.setPanelBehavior) {
    api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

// アクションアイコンクリック時にサイドパネルが開かない場合のフォールバック
api.action.onClicked.addListener(async (tab) => {
  if (api.sidePanel?.open) {
    try {
      await api.sidePanel.open({ windowId: tab.windowId });
      return;
    } catch (e) {
      // fall through
    }
  }
  api.runtime.openOptionsPage();
});

// プロンプトをGPTsに貼り付けるためのメッセージハンドラ
api.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "pastePromptToGPTs") {
    // ChatGPTページにプロンプトを貼り付ける
    api.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab?.id && (tab.url?.includes("chat.openai.com") || tab.url?.includes("chatgpt.com"))) {
        api.scripting.executeScript({
          target: { tabId: tab.id },
          func: pastePromptToPage,
          args: [request.promptText],
        }).then(() => {
          sendResponse({ success: true });
        }).catch((err) => {
          sendResponse({ success: false, error: err.message });
        });
      } else {
        sendResponse({ success: false, error: "ChatGPTページを開いてください" });
      }
    });
    return true; // 非同期レスポンス用
  }
});

function pastePromptToPage(promptText) {
  // ChatGPTのプロンプト入力欄を探して貼り付け
  const textarea = document.querySelector("textarea[data-id='root']") ||
                   document.querySelector("textarea[placeholder*='Message']") ||
                   document.querySelector("textarea") ||
                   document.querySelector("[contenteditable='true']");
  
  if (textarea) {
    if (textarea.tagName === "TEXTAREA") {
      textarea.value = promptText;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      textarea.textContent = promptText;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    textarea.focus();
  } else {
    // フォールバック: クリップボードにコピー
    navigator.clipboard.writeText(promptText).then(() => {
      alert("プロンプトをクリップボードにコピーしました。手動で貼り付けてください。");
    });
  }
}
