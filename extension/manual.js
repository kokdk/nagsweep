// Button in the popup: hides whatever floats over the middle of the screen, whatever its text says. Uses content.js.
chrome.runtime.onMessage.addListener((message) => {
  if (message !== "sweep") return;
  for (const el of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) {
    const box = findFloatingBox(el);
    if (box) {
      hide(box);
      unlockPage(box);
      return;
    }
  }
});
