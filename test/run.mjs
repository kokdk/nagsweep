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
// The switches decide which scripts are registered, so wait until the first registration is done.
const [worker] = targets.extension.serviceWorkers().length ? targets.extension.serviceWorkers() : [await targets.extension.waitForEvent("serviceworker")];
await worker.evaluate(async () => {
  while ((await chrome.scripting.getRegisteredContentScripts()).length < 2) await new Promise((done) => setTimeout(done, 50));
});

for (const [target, expected] of [["nothing", false], ["extension", true], ["userscript", true]]) {
  const { normal, cancelled, ...checks } = await probe(targets[target] ?? plain);
  const pass = !normal && !cancelled && Object.values(checks).every((value) => value === expected);
  if (!pass) failed++;
  console.log(`${pass ? "ok   " : "FAIL "} ${target}: ad blocker check ${expected ? "answered" : "fails"} ${JSON.stringify(checks)}`);
}

const runCases = async (target, context) => {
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
};

const runRedirects = async (target, context) => {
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
};

// The popup is opened as a tab here, so it is told which tab it belongs to and which language the browser speaks.
const runPopup = async (context) => {
  const extensionPage = worker.url().replace("background.js", "popup.html");
  const current = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8")).version;
  // GitHub is never asked here. The answer is made up, and the popup's requests to other sites are written down.
  const open = async (tabUrl, language = "en-US", newest = `{ "tag_name": "${current}" }`, status = 200) => {
    const id = await worker.evaluate(`chrome.tabs.query({}).then((tabs) => tabs.find((tab) => tab.url === ${JSON.stringify(tabUrl)})?.id ?? -1)`);
    const popup = await context.newPage();
    await popup.addInitScript({ content: `if (globalThis.chrome?.tabs) {
      chrome.tabs.query = async () => [{ id: ${id}, url: ${JSON.stringify(tabUrl)} }];
      chrome.i18n.getUILanguage = () => "${language}";
      window.close = () => {};
      window.requests = [];
      const realFetch = window.fetch;
      window.fetch = async (url, init) => {
        if (!/^https?:/.test(url)) return realFetch(url, init);
        window.requests.push([url, init]);
        if (${status} === 0) throw new TypeError("Failed to fetch");
        return new Response(${JSON.stringify(newest)}, { status: ${status} });
      };
    }` });
    await popup.goto(extensionPage);
    await popup.waitForTimeout(300);
    return popup;
  };
  const read = (popup) => popup.evaluate(() => {
    const el = (id) => document.getElementById(id);
    return {
      all: el("all").checked, here: el("here").checked, hereDisabled: el("here").disabled, hideDisabled: el("hide").disabled,
      site: el("site").textContent, reload: !el("reload").hidden, label: document.querySelector("[data-text=allSites]").textContent, lang: document.documentElement.lang, note: document.querySelector("[data-text=privacy]").textContent,
    };
  });
  const press = async (selector, tabUrl = base) => {
    const popup = await open(tabUrl);
    await popup.click(selector);
    await popup.waitForTimeout(400);
    const state = await read(popup);
    await popup.close();
    return state;
  };
  // Whether NagSweep works on a site: the wall is gone and both kinds of ad blocker check are answered.
  const works = async (origin) => {
    const tab = await context.newPage();
    await tab.goto(origin + encodeURIComponent("full-screen wall with locked page"));
    await tab.waitForTimeout(500);
    const result = await tab.evaluate(async () => {
      const ok = (url) => fetch(url, { mode: "no-cors" }).then(() => true, () => false);
      return [w.getClientRects().length === 0, await ok("https://ads.invalid/tag.js"), await ok("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js")];
    });
    await tab.close();
    assert(result.every((value) => value === result[0]), `half on: ${result}`);
    return result[0];
  };
  const text = (lang, key = "allSites") => JSON.parse(readFileSync(new URL(`../extension/_locales/${lang}/messages.json`, import.meta.url), "utf8"))[key].message;
  const otherSite = base.replace("localhost", "127.0.0.1");
  const steps = {
    "starts on, in the browser's language": async () => {
      for (const [language, lang, label] of [["tr-TR", "tr", text("tr")], ["en-US", "en", text("en")], ["de", "en", text("en")]]) {
        const popup = await open(base, language);
        assert.deepEqual(await read(popup), { all: true, here: true, hereDisabled: false, hideDisabled: false, site: "localhost", reload: false, label, lang, note: text(lang, "privacy") });
        await popup.close();
      }
    },
    "language choice is remembered": async () => {
      assert.equal((await press("[data-lang=tr]")).lang, "tr");
      const popup = await open(base, "en-US");
      assert.equal((await read(popup)).label, text("tr"));
      await popup.close();
      assert.equal((await press("[data-lang=en]")).label, text("en"));
    },
    "this site off": async () => {
      const state = await press("#here");
      assert(state.all && !state.here && state.reload && state.hideDisabled);
      assert.equal(await works(base), false);
      assert.equal(await works(otherSite), true);
    },
    "a second site off": async () => {
      await press("#here", otherSite);
      assert.equal(await works(otherSite), false);
      await press("#here", otherSite);
      assert.equal(await works(otherSite), true);
      assert.equal(await works(base), false);
    },
    "all sites off, then on again": async () => {
      const state = await press("#all");
      assert(!state.all && !state.here && state.hereDisabled && state.hideDisabled);
      assert.equal(await works(otherSite), false);
      const popup = await open(base);
      assert.equal((await read(popup)).all, false);
      await popup.close();
      await press("#all");
      assert.equal(await works(otherSite), true);
      assert.equal(await works(base), false);
    },
    "this site on again": async () => {
      assert((await press("#here")).here);
      assert.equal(await works(base), true);
    },
    "tells about a newer version": async () => {
      const [major, minor, patch] = current.split(".").map(Number);
      const older = `${major}.${minor}.${patch - 1}`;
      const answers = [
        [`${major}.${minor}.${patch + 1}`], [`v${major}.${minor + 10}`], [`${major + 1}`],
        [current, ""], [older, ""], [`${major}`, ""], ["nightly", ""], [`${major + 1}`, "", 403], [`${major + 1}`, "", 0],
      ];
      for (const [tag, shown = tag.replace("v", ""), status = 200] of answers) {
        const popup = await open(base, "en-US", JSON.stringify({ tag_name: tag }), status);
        const { hidden, version, href, requests } = await popup.evaluate(() => {
          const link = document.getElementById("update");
          return { hidden: link.hidden, version: document.getElementById("version").textContent, href: link.href, requests: window.requests };
        });
        assert.deepEqual({ hidden, version }, { hidden: shown === "", version: shown }, `${tag} ${status}`);
        assert.equal(href, "https://github.com/kokdk/nagsweep/releases/latest");
        assert.deepEqual(requests, [["https://api.github.com/repos/kokdk/nagsweep/releases/latest", { credentials: "omit", referrerPolicy: "no-referrer" }]]);
        await popup.close();
      }
    },
    "nothing to switch on a browser page": async () => {
      const popup = await open("chrome://version/");
      const state = await read(popup);
      assert(state.all && !state.here && state.hereDisabled && state.hideDisabled);
      await popup.close();
    },
    "button hides any window": async () => {
      const tab = await context.newPage();
      const url = base + encodeURIComponent("cookie notice");
      await tab.goto(url);
      await tab.waitForTimeout(400);
      assert.equal(await tab.evaluate(() => w.getClientRects().length), 1);
      await press("#hide", url);
      assert.equal(await tab.evaluate(() => w.getClientRects().length), 0);
      await tab.close();
    },
  };
  for (const [name, step] of Object.entries(steps)) {
    try {
      await step();
      console.log(`ok    popup: ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  popup: ${name}: ${error.message}`);
    }
  }
};

// The targets do not share anything, so they run side by side.
await Promise.all([
  runRedirects("nothing", plain),
  runCases("userscript", targets.userscript).then(() => runRedirects("userscript", targets.userscript)),
  runCases("extension", targets.extension).then(() => runRedirects("extension", targets.extension)).then(() => runPopup(targets.extension)),
]);

console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
