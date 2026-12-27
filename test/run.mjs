// Runs every case twice: as a Chromium extension and as a userscript on an iPhone-sized page.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";

const extension = fileURLToPath(new URL("../extension", import.meta.url));
const userscript = readFileSync(new URL("../userscript/nagsweep.user.js", import.meta.url), "utf8");
for (const source of ["extension/content.js", "extension/page.js", "userscript/decoy.js"]) assert(userscript.includes(readFileSync(new URL(`../${source}`, import.meta.url), "utf8")), "userscript is out of date, run: npm run build");

const page = '<div id="site"><main><p>Episode list</p><div style="height:3000px"></div></main></div>';
const full = "position:fixed;inset:0;z-index:2147483647;background:#111";
const text = "<h1>Ad blocker detected</h1><p>Please disable it to continue.</p>";
const later = (js) => `<script>setTimeout(() => { ${js} }, 200)</script>`;
const add = (html) => `document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(html)});`;
const wall = (t) => page + later(add(`<div id="w" style="${full}">${t}</div>`));

const cases = {
  "full-screen wall with locked page": ["swept", page + later(`${add(`<div id="w" style="${full}">${text}</div>`)}
    site.inert = true; site.style.cssText = "visibility:hidden;overflow:hidden;max-height:100dvh";
    document.body.style.overflow = document.documentElement.style.overflow = "hidden";`)],
  "small window with backdrop": ["swept", page + later(add(`<div id="b" style="position:fixed;inset:0;z-index:9;background:#000a"></div>
    <div id="w" style="position:fixed;top:100px;left:50px;width:300px;z-index:10">${text}</div>`))],
  "wall shown by a class change": ["swept", `<style>#w{display:none;${full}}.on #w{display:block}</style>${page}<div id="w">${text}</div>${later('document.body.className = "on"')}`],
  "modal dialog": ["swept", `${page}<dialog id="w">${text}</dialog>${later("w.showModal()")}`],
  Turkish: ["swept", wall("Lütfen reklam engelleyicinizi kapatın")],
  German: ["swept", wall("Bitte deaktivieren Sie Ihren Werbeblocker")],
  French: ["swept", wall("Veuillez désactiver votre bloqueur de publicité")],
  Spanish: ["swept", wall("Desactiva tu bloqueador de anuncios")],
  Portuguese: ["swept", wall("Desative seu bloqueador de anúncios")],
  Italian: ["swept", wall("Disattiva il blocco degli annunci")],
  Dutch: ["swept", wall("Advertentieblokker gedetecteerd")],
  Russian: ["swept", wall("Отключите блокировщик рекламы")],
  "wall that keeps coming back": ["responsive", page + `<script>
    const put = () => { document.getElementById("w")?.remove(); ${add(`<div id="w" style="${full}">${text}</div>`)} };
    setTimeout(() => { put(); new MutationObserver(() => { if (getComputedStyle(w).display === "none") put(); })
      .observe(document.body, { attributes: true, subtree: true, childList: true }); }, 200)</script>`],
  "window with a sign-in form": ["kept", wall("Disable your ad blocker or sign in <input type='password'>")],
  "cookie notice": ["kept", wall("Allow cookies?")],
  "article about ad blockers": ["kept", `<main id="w"><article><p>How to disable an ad blocker</p></article></main>`],
};

// Pages that send themselves somewhere: "stays" means the redirect is stopped, "leaves" means it goes through.
const other = "http://127.0.0.1:PORT";
const redirects = {
  "replace to a warning page": ["stays", page + later('location.replace("/adblock-detected")')],
  "href to a warning on another site": ["stays", page + later(`location.href = "${other}/disable_adblock.html"`)],
  "warning named in a parameter": ["stays", page + later('location.assign("/notice?reason=antiadblock")')],
  "Turkish warning page": ["stays", page + later('location.href = "/reklam-engelleyici-uyarisi"')],
  "meta refresh to a warning page": ["stays", `<meta http-equiv="refresh" content="0;url=/ad-blocker">${page}`],
  "redirect that keeps trying": ["stays", page + '<script>setInterval(() => { location.href = "/adblock" }, 50)</script>'],
  "redirect to another page": ["leaves", page + later('location.href = "/episode-2"')],
  "redirect to another site": ["leaves", page + later(`location.href = "${other}/episode-2"`)],
  "similar word": ["leaves", page + later('location.href = "/download-blocks"')],
  "sign-in that returns to an article": ["leaves", page + later('location.href = "/login?next=/adblock-guide"')],
  "clicked link to an article": ["leaves", `<a id="go" href="/adblock-guide">Guide</a>${page}`],
  "clicked button to an article": ["leaves", `<button id="go" onclick="location.href='/adblock-guide'">Guide</button>${page}`],
};

const server = http.createServer((req, res) => {
  res.setHeader("content-type", "text/html;charset=utf-8");
  res.end(`<!doctype html><body>${({ ...cases, ...redirects })[decodeURIComponent(req.url.slice(1))]?.[1].replaceAll("PORT", server.address().port) ?? ""}`);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch();
const phone = await browser.newContext(devices["iPhone 15"]);
await phone.addInitScript({
  content: `window.GM = { addStyle: (css) => { const s = document.createElement("style"); s.textContent = css;
    const put = () => document.documentElement ? document.documentElement.append(s) : setTimeout(put); put(); } };\n${userscript}`,
});
const targets = {
  extension: await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  }),
  userscript: phone,
};

let failed = 0;

// The ad hosts are unreachable here, as they are behind a filtering DNS.
const probe = async (context) => {
  const tab = await context.newPage();
  await tab.route(/googlesyndication|doubleclick|amazon-adsystem/, (route) => route.abort());
  await tab.goto(`${base}article about ad blockers`);
  const result = await tab.evaluate(async () => {
    const ads = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";
    const ok = (promise) => promise.then(() => true, () => false);
    return {
      script: await new Promise((done) => {
        document.head.append(Object.assign(document.createElement("script"), { src: ads, onload: () => done(true), onerror: () => done(false) }));
      }),
      loaded: window.adsbygoogle?.loaded === true,
      noCors: await ok(fetch(ads, { mode: "no-cors" })),
      head: await ok(fetch("https://securepubads.g.doubleclick.net/tag/js/gpt.js", { method: "HEAD", mode: "no-cors" })),
      cors: await ok(fetch("https://c.amazon-adsystem.com/aax2/apstag.js")),
      unlisted: await ok(fetch("https://ads.invalid/tag.js", { mode: "no-cors" })),
      // These two must fail everywhere: a normal request and a cancelled one.
      normal: await ok(fetch("https://ads.invalid/data.json")),
      cancelled: await ok(fetch("https://ads.invalid/tag.js", { mode: "no-cors", signal: AbortSignal.abort() })),
    };
  });
  await tab.close();
  return result;
};
const plain = await browser.newContext();
for (const [target, expected] of [["nothing", false], ["extension", true], ["userscript", true]]) {
  const result = await probe(targets[target] ?? plain);
  const { normal, cancelled, ...checks } = result;
  const pass = !normal && !cancelled && Object.values(checks).every((value) => value === expected);
  if (!pass) failed++;
  console.log(`${pass ? "ok   " : "FAIL "} ${target}: ad blocker check ${expected ? "answered" : "fails"} ${JSON.stringify(result)}`);
}

for (const [target, context] of Object.entries(targets)) {
  for (const [name, [expected]] of Object.entries(cases)) {
    const tab = await context.newPage();
    try {
      await tab.goto(base + encodeURIComponent(name));
      await tab.waitForTimeout(500);
      const state = await Promise.race([
        tab.evaluate(() => {
          scrollTo(0, 500);
          return {
            visible: w.getClientRects().length > 0,
            backdrop: !!document.getElementById("b")?.getClientRects().length,
            readable: document.querySelector("main").innerText.trim() !== "",
            scroll: scrollY,
          };
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("page froze")), 4000)),
      ]);
      if (expected === "swept") assert.deepEqual(state, { visible: false, backdrop: false, readable: true, scroll: 500 });
      if (expected === "kept") assert(state.visible);
      console.log(`ok    ${target}: ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${target}: ${name}: ${error.message}`);
    }
    tab.close().catch(() => {});
  }
}
for (const [target, context] of Object.entries({ nothing: plain, ...targets })) {
  for (const [name, [expected]] of Object.entries(redirects)) {
    const tab = await context.newPage();
    try {
      const start = base + encodeURIComponent(name);
      await tab.goto(start, { waitUntil: "commit" });
      await tab.waitForTimeout(150);
      if (name.startsWith("clicked")) await tab.click("#go");
      await tab.waitForTimeout(600);
      const stayed = (await tab.evaluate(() => location.href)) === start;
      assert.equal(stayed ? "stays" : "leaves", target === "nothing" ? "leaves" : expected);
      console.log(`ok    ${target}: ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${target}: ${name}: ${error.message}`);
    }
    tab.close().catch(() => {});
  }
}
{
  const tab = await targets.extension.newPage();
  await tab.goto(base + encodeURIComponent("cookie notice"));
  await tab.waitForTimeout(400);
  const [worker] = targets.extension.serviceWorkers();
  // Playwright cannot press toolbar buttons, so fire the click event itself.
  await worker.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    chrome.action.onClicked.dispatch(active);
  });
  await tab.waitForTimeout(200);
  const pass = await tab.evaluate(() => w.getClientRects().length === 0);
  if (!pass) failed++;
  console.log(`${pass ? "ok   " : "FAIL "} extension: toolbar button hides any window`);
}

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
