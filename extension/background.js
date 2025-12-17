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







