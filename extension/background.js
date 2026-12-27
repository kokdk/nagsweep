chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, "sweep", { frameId: 0 }).catch(() => {}); // browser pages have no content script
});
