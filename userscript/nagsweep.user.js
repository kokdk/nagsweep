// ==UserScript==
// @name         NagSweep
// @namespace    https://github.com/kokdk/nagsweep
// @description  Clears full-screen "turn off your ad blocker" walls. Collects nothing, sends nothing.
// @version      27.1.0
// @license      AGPL-3.0-only
// @match        *://*/*
// @run-at       document-start
// @inject-into  content
// @grant        GM.addStyle
// @updateURL    https://raw.githubusercontent.com/kokdk/nagsweep/main/userscript/nagsweep.user.js
// @downloadURL  https://raw.githubusercontent.com/kokdk/nagsweep/main/userscript/nagsweep.user.js
// ==/UserScript==

(() => {
GM.addStyle("[data-nagsweep-hide] { display: none !important; }\n[data-nagsweep-show] {\n  visibility: visible !important;\n  pointer-events: auto !important;\n  user-select: auto !important;\n  filter: none !important;\n  max-height: none !important;\n  overflow: visible !important;\n}\nhtml[data-nagsweep-scroll], html[data-nagsweep-scroll] > body { overflow: visible !important; }\n");

// Userscripts cannot redirect requests, so this answers only after an ad request has failed.
function decoy(hosts) {
  const isAd = (url) => {
    try {
      const { hostname } = new URL(url, location.href);
      return hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
    } catch {
      return false;
    }
  };
  addEventListener("error", (event) => {
    if (event.target.tagName !== "SCRIPT" || !isAd(event.target.src)) return;
    event.stopImmediatePropagation();
    window.adsbygoogle = { loaded: true, push() {} };
    event.target.dispatchEvent(new Event("load"));
  }, true);
  const realFetch = window.fetch;
  window.fetch = function (input, init) {
    const reply = realFetch.call(this, input, init);
    return isAd(input?.url ?? input) ? reply.catch(() => new Response("")) : reply;
  };
}

function answerProbes() {
// Runs inside the page. A "no-cors" request to another site tells the page only whether that site answered,
// which is how ad blocker checks use it, so a failed one gets an empty answer. Every other request is untouched.
(() => {
  const realFetch = window.fetch;
  const isProbe = (input, init) => {
    try {
      const mode = init?.mode ?? input?.mode;
      return mode === "no-cors" && new URL(input?.url ?? input, document.baseURI).origin !== location.origin;
    } catch {
      return false;
    }
  };
  window.fetch = function (input, init) {
    const reply = realFetch.apply(this, arguments);
    if (!isProbe(input, init)) return reply;
    return reply.catch((error) => {
      const signal = init?.signal ?? input?.signal;
      if (signal?.aborted || !navigator.onLine) throw error; // cancelled or really offline
      return new Response("");
    });
  };
})();
}

// The page's own fetch can only be replaced from a script inside the page. A strict site policy may refuse it.
const hosts = ["googlesyndication.com","doubleclick.net","amazon-adsystem.com","adservice.google.com"];
const inject = () => {
  if (!document.documentElement) return setTimeout(inject);
  const script = document.createElement("script");
  script.textContent = `(${decoy})(${JSON.stringify(hosts)});(${answerProbes})()`;
  document.documentElement.append(script);
  script.remove();
  decoy(hosts);
};
inject();

// A window counts as a wall only if its text matches both lists.
// shortcut: covers the nine languages below, add words to both lists for another one.
const TOPIC = new RegExp([
  "\\bad[\\s-]?block", "adguard", "nextdns", "ublock", // brand names and English
  "reklam\\s*engel", // Turkish
  "werbeblocker", // German
  "bloqueurs? de pub", // French
  "bloqueador(es)? de (anuncios|publicidad)", // Spanish
  "bloqueador(es)? de an[úu]ncios", // Portuguese
  "blocco (degli |delle )?(annunci|pubblicit)", // Italian
  "advertentieblokker", // Dutch
  "блокировщик[а-я]* рекламы", // Russian
].join("|"), "i");
const REQUEST = new RegExp([
  "disable", "turn off", "detect", "whitelist", "allow", "pause", "deactivate",
  "kapat", "devre dışı", "tespit", "algılan", "izin ver", "beyaz liste",
  "deaktivier", "ausschalten", "erkannt",
  "d[ée]sactiv", "d[ée]tect", "desativ", "disattiv", "rilevat",
  "uitschakel", "gedetecteerd",
  "отключ", "выключ", "обнаруж",
].join("|"), "i");
const CONTENT = "main, article, video, p";
const MAX_TEXT = 3000; // anything longer is the page itself, not a wall

const candidates = new Set();

function collect(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (TOPIC.test(root.data) && root.parentElement) candidates.add(root.parentElement);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE || !TOPIC.test(root.textContent)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement } = walker.currentNode;
    if (TOPIC.test(data) && !parentElement.closest("script, style, noscript, template")) candidates.add(parentElement);
  }
}

// Climbs from the text to the outermost box that floats above the page.
function findFloatingBox(el) {
  let box = null;
  for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    if (e.textContent.length > MAX_TEXT || e.querySelector("main, article, video")) break;
    if (e.tagName === "DIALOG" || /fixed|absolute/.test(getComputedStyle(e).position)) box = e;
  }
  return box;
}

function findWall(el) {
  const wall = findFloatingBox(el);
  // Never touch windows that hold a sign-in or payment form.
  if (!wall || wall.querySelector("input, select, textarea") || !REQUEST.test(wall.textContent)) return null;
  return wall;
}

function coversScreen(el) {
  const r = el.getBoundingClientRect();
  return r.width * r.height >= innerWidth * innerHeight * 0.5;
}

function scrollLocked() {
  return [document.documentElement, document.body].some((e) => e && /hidden|clip/.test(getComputedStyle(e).overflowY));
}

// Empty dimming layers behind the wall.
function findBackdrops(wall) {
  return [...document.body.children, ...wall.parentElement.children].filter((e) => {
    if (e === wall || e.textContent.trim() || e.querySelector("img, video, iframe, canvas, input")) return false;
    if (/IMG|VIDEO|IFRAME|CANVAS|SCRIPT|STYLE/.test(e.tagName)) return false;
    const s = getComputedStyle(e);
    return s.position === "fixed" && s.pointerEvents !== "none" && Number(s.zIndex) > 0 && coversScreen(e);
  });
}

function unlockPage(wall) {
  for (let e = wall; e && e !== document.body; e = e.parentElement) {
    for (const k of e.parentElement?.children ?? []) {
      if (k === e || !(k.matches(CONTENT) || k.querySelector(CONTENT))) continue;
      const s = getComputedStyle(k);
      if (!k.inert && s.visibility !== "hidden" && !s.filter.includes("blur")) continue;
      k.inert = false;
      k.removeAttribute("aria-hidden");
      k.setAttribute("data-nagsweep-show", "");
    }
  }
  if (scrollLocked()) document.documentElement.setAttribute("data-nagsweep-scroll", "");
}

function hide(wall, backdrops = findBackdrops(wall)) {
  if (wall.tagName === "DIALOG" && wall.matches(":modal")) wall.close(); // a hidden modal still blocks the page
  // Hide instead of remove: removing the node crashes React sites.
  for (const e of [wall, ...backdrops]) e.setAttribute("data-nagsweep-hide", "");
}

function sweep() {
  for (const candidate of candidates) {
    if (!candidate.isConnected) {
      candidates.delete(candidate);
      continue;
    }
    let wall = candidate.closest("[data-nagsweep-hide]");
    if (!wall) {
      wall = findWall(candidate);
      if (!wall || !wall.getClientRects().length) continue;
      const backdrops = findBackdrops(wall);
      if (!wall.matches(":modal") && !coversScreen(wall) && !backdrops.length && !scrollLocked()) continue;
      hide(wall, backdrops);
    }
    unlockPage(wall);
  }
}

// At most 20 runs per frame, so a site that keeps restoring its wall cannot freeze the tab.
let runs = 0;
function run() {
  if (runs === 0) requestAnimationFrame(() => {
    const overflowed = runs > 20;
    runs = 0;
    if (overflowed) run();
  });
  if (++runs <= 20 && candidates.size) sweep();
}

new MutationObserver((mutations) => {
  for (const d of mutations) {
    if (d.type === "characterData") collect(d.target);
    else d.addedNodes.forEach(collect);
  }
  run();
}).observe(document, {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["class", "style", "inert", "open", "hidden"],
});
addEventListener("load", run); // late CSS may position the wall after its text arrived

// True if the host, path or a parameter names an ad blocker. A parameter that holds an address, like ?next=/page, does not count.
function namesBlocker(address) {
  const url = new URL(address);
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch {} // a malformed address stays as it is
  return [url.hostname, path, ...[...url.searchParams].flat().filter((value) => !value.includes("/"))].some((part) =>
    TOPIC.test(part.replace(/[^\p{L}\p{N}]+/gu, " ").replace(/(no|anti|disable|detect)(?=ad ?block)/gi, "$1 ")));
}

// Stops a page that sends itself to an ad blocker warning. Whatever follows a click, a tap or a key press goes through.
// Browsers without the Navigation API skip this part.
globalThis.navigation?.addEventListener("navigate", (event) => {
  if (!event.cancelable || event.userInitiated || event.hashChange || navigator.userActivation?.isActive) return;
  if (!/^(push|replace)$/.test(event.navigationType) || !/^https?:/.test(event.destination.url)) return;
  if (namesBlocker(event.destination.url) && !namesBlocker(location.href)) event.preventDefault();
});
})();
