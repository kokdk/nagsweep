const $ = (id) => document.getElementById(id);

const state = { off: false, offSites: [], ...(await chrome.storage.local.get(["off", "offSites", "lang"])) };
state.lang ??= chrome.i18n.getUILanguage().toLowerCase().startsWith("tr") ? "tr" : "en";

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const site = /^https?:/.test(tab?.url ?? "") ? new URL(tab.url).hostname.replace(/^www\./, "") : "";
const covers = (offSite) => site === offSite || site.endsWith(`.${offSite}`);

// chrome.i18n always follows the browser, so the popup reads the translation files itself.
async function translate() {
  const texts = await (await fetch(`_locales/${state.lang}/messages.json`)).json();
  document.documentElement.lang = state.lang;
  for (const el of document.querySelectorAll("[data-text]")) el.textContent = texts[el.dataset.text].message;
  for (const el of document.querySelectorAll("[data-lang]")) el.setAttribute("aria-pressed", el.dataset.lang === state.lang);
}

function render() {
  $("all").checked = !state.off;
  $("here").checked = site !== "" && !state.off && !state.offSites.some(covers);
  $("here").disabled = site === "" || state.off;
  $("hide").disabled = !$("here").checked;
  $("site").textContent = site;
}

async function save(change) {
  Object.assign(state, change);
  render();
  await chrome.storage.local.set(change);
  await chrome.runtime.sendMessage("apply");
  $("reload").hidden = site === ""; // an open page keeps what it started with
}

$("all").addEventListener("change", () => save({ off: !$("all").checked }));
$("here").addEventListener("change", () => {
  const others = state.offSites.filter((offSite) => !covers(offSite));
  save({ offSites: $("here").checked ? others : [...others, site] });
});
$("reload").addEventListener("click", async () => {
  await chrome.tabs.reload(tab.id);
  window.close();
});
$("hide").addEventListener("click", async () => {
  try {
    await chrome.tabs.sendMessage(tab.id, "sweep", { frameId: 0 });
    window.close();
  } catch {
    $("reload").hidden = false; // the page was open before NagSweep was turned on
  }
});
for (const button of document.querySelectorAll("[data-lang]")) {
  button.addEventListener("click", async () => {
    state.lang = button.dataset.lang;
    await translate();
    await chrome.storage.local.set({ lang: state.lang });
  });
}

// Asks GitHub for the newest release, only while the popup is open. Nothing about the user or the page is in the request.
async function checkForUpdate() {
  const answer = await fetch("https://api.github.com/repos/kokdk/nagsweep/releases/latest", { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!answer.ok) return;
  const [, newest] = /^v?(\d+(?:\.\d+)*)$/.exec((await answer.json()).tag_name) ?? [];
  if (!newest || !isNewer(newest, chrome.runtime.getManifest().version)) return;
  $("version").textContent = newest;
  $("update").hidden = false;
}

function isNewer(a, b) {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

render();
await translate();
checkForUpdate().catch(() => {}); // offline or refused, try again next time
