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
  console.log("pastePromptToPage called with text length:", promptText.length);
  
  // まずクリップボードにコピー
  navigator.clipboard.writeText(promptText).then(() => {
    console.log("Text copied to clipboard");
    
    // ChatGPTのプロンプト入力欄を探す
    let textarea = null;
    
    const selectors = [
      "textarea[data-id='root']",
      "textarea[placeholder*='Message']",
      "textarea[placeholder*='メッセージ']",
      "textarea[placeholder*='Send a message']",
      "textarea[tabindex='0']",
      "textarea[data-testid='prompt-textarea']",
      "textarea",
      "[contenteditable='true'][role='textbox']",
      "[contenteditable='true']",
      "#prompt-textarea",
      ".prompt-textarea",
      "[role='textbox'][contenteditable='true']"
    ];
    
    for (const selector of selectors) {
      textarea = document.querySelector(selector);
      if (textarea) {
        console.log("Found input element with selector:", selector);
        break;
      }
    }
    
    if (!textarea) {
      console.error("Input element not found");
      alert("プロンプトをクリップボードにコピーしました。入力欄をクリックしてCtrl+V（MacはCmd+V）で貼り付けてください。");
      return;
    }
    
    // 入力欄にフォーカス
    textarea.focus();
    textarea.scrollIntoView({ behavior: "smooth", block: "center" });
    
    // 少し待ってから貼り付けを実行
    setTimeout(() => {
      try {
        // 方法1: 直接値を設定してイベントを発火
        if (textarea.tagName === "TEXTAREA") {
          // textareaの場合
          const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
          nativeInputValueSetter.call(textarea, promptText);
          
          // 複数のイベントを発火
          const events = ['input', 'change', 'keydown', 'keyup'];
          events.forEach(eventType => {
            const event = new Event(eventType, { bubbles: true, cancelable: true });
            textarea.dispatchEvent(event);
          });
        } else {
          // contenteditableの場合
          textarea.textContent = promptText;
          textarea.innerText = promptText;
          
          const inputEvent = new Event("input", { bubbles: true, cancelable: true });
          textarea.dispatchEvent(inputEvent);
        }
        
        // 方法2: キーボードイベントで貼り付けをシミュレート
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const pasteKey = isMac ? 'Meta' : 'Control';
        
        // Ctrl+V (またはCmd+V) をシミュレート
        const pasteEvent = new KeyboardEvent('keydown', {
          key: pasteKey === 'Meta' ? 'Meta' : 'Control',
          code: pasteKey === 'Meta' ? 'MetaLeft' : 'ControlLeft',
          keyCode: pasteKey === 'Meta' ? 91 : 17,
          which: pasteKey === 'Meta' ? 91 : 17,
          ctrlKey: pasteKey === 'Control',
          metaKey: pasteKey === 'Meta',
          bubbles: true,
          cancelable: true
        });
        
        textarea.dispatchEvent(pasteEvent);
        
        // Vキーを押す
        setTimeout(() => {
          const vKeyEvent = new KeyboardEvent('keydown', {
            key: 'v',
            code: 'KeyV',
            keyCode: 86,
            which: 86,
            ctrlKey: pasteKey === 'Control',
            metaKey: pasteKey === 'Meta',
            bubbles: true,
            cancelable: true
          });
          textarea.dispatchEvent(vKeyEvent);
          
          // keyupイベント
          setTimeout(() => {
            const vKeyUpEvent = new KeyboardEvent('keyup', {
              key: 'v',
              code: 'KeyV',
              keyCode: 86,
              which: 86,
              ctrlKey: pasteKey === 'Control',
              metaKey: pasteKey === 'Meta',
              bubbles: true,
              cancelable: true
            });
            textarea.dispatchEvent(vKeyUpEvent);
            
            const pasteKeyUpEvent = new KeyboardEvent('keyup', {
              key: pasteKey === 'Meta' ? 'Meta' : 'Control',
              code: pasteKey === 'Meta' ? 'MetaLeft' : 'ControlLeft',
              keyCode: pasteKey === 'Meta' ? 91 : 17,
              which: pasteKey === 'Meta' ? 91 : 17,
              ctrlKey: pasteKey === 'Control',
              metaKey: pasteKey === 'Meta',
              bubbles: true,
              cancelable: true
            });
            textarea.dispatchEvent(pasteKeyUpEvent);
          }, 50);
        }, 50);
        
        console.log("Paste simulation completed");
      } catch (err) {
        console.error("Error in paste simulation:", err);
        alert("プロンプトをクリップボードにコピーしました。入力欄をクリックしてCtrl+V（MacはCmd+V）で貼り付けてください。");
      }
    }, 100);
    
  }).catch((err) => {
    console.error("Clipboard write failed:", err);
    alert("クリップボードへのコピーに失敗しました。手動でコピーしてください。");
  });
}
