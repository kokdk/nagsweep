// Applies the switches from the popup. The browser injects the scripts itself, so where NagSweep is off nothing runs.
const everywhere = { matches: ["http://*/*", "https://*/*"], runAt: "document_start", allFrames: true };
const scripts = [
  { ...everywhere, id: "page", js: ["page.js"], world: "MAIN" },
  { ...everywhere, id: "content", js: ["content.js", "manual.js"], css: ["content.css"] },
];

// A site covers its subdomains. An address made of numbers has none.
const pattern = (site) => (/^[\d.]+$|^\[/.test(site) ? `*://${site}/*` : `*://*.${site}/*`);

async function apply() {
  const { off = false, offSites = [] } = await chrome.storage.local.get(["off", "offSites"]);

  const registered = (await chrome.scripting.getRegisteredContentScripts()).length > 0;
  const wanted = scripts.map((script) => ({ ...script, excludeMatches: offSites.map(pattern) }));
  if (off && registered) await chrome.scripting.unregisterContentScripts();
  if (!off && registered) await chrome.scripting.updateContentScripts(wanted);
  if (!off && !registered) await chrome.scripting.registerContentScripts(wanted);

  await chrome.declarativeNetRequest.updateEnabledRulesets(off ? { disableRulesetIds: ["decoy"] } : { enableRulesetIds: ["decoy"] });
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1],
    addRules: offSites.length === 0 ? [] : [{
      id: 1,
      priority: 2, // above the decoy rule
      action: { type: "allow" },
      condition: { initiatorDomains: offSites, resourceTypes: ["script", "xmlhttprequest"] },
    }],
  });
}

// One at a time, so two quick presses cannot mix.
let last = Promise.resolve();
const applyNext = () => (last = last.catch(() => {}).then(apply));

chrome.runtime.onInstalled.addListener(applyNext);
chrome.runtime.onStartup.addListener(applyNext);
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== "apply") return;
  applyNext().then(() => reply(true), () => reply(false));
  return true; // the reply comes later
});
