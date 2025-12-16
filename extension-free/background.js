const api = typeof browser !== "undefined" ? browser : chrome;

// 拡張機能のインストール時に初期化
api.runtime.onInstalled.addListener(() => {
  console.log("GPTsプロンプト分類拡張機能フリー版がインストールされました");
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


