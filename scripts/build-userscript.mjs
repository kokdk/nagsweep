// Builds userscript/nagsweep.user.js from the extension source and userscript/decoy.js.
import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../extension/${path}`, import.meta.url), "utf8");
const { name, version, homepage_url } = JSON.parse(read("manifest.json"));
const description = JSON.parse(read("_locales/en/messages.json")).description.message;
const hosts = JSON.parse(read("decoy-rules.json"))[0].condition.requestDomains;
const decoy = readFileSync(new URL("../userscript/decoy.js", import.meta.url), "utf8");
const url = "https://raw.githubusercontent.com/kokdk/nagsweep/main/userscript/nagsweep.user.js";

writeFileSync(new URL("../userscript/nagsweep.user.js", import.meta.url), `// ==UserScript==
// @name         ${name}
// @namespace    ${homepage_url}
// @description  ${description}
// @version      ${version}
// @license      AGPL-3.0-only
// @match        *://*/*
// @run-at       document-start
// @inject-into  content
// @grant        GM.addStyle
// @updateURL    ${url}
// @downloadURL  ${url}
// ==/UserScript==

(() => {
GM.addStyle(${JSON.stringify(read("content.css"))});

${decoy}
function answerProbes() {
${read("page.js")}}

// The page's own fetch can only be replaced from a script inside the page. A strict site policy may refuse it.
const hosts = ${JSON.stringify(hosts)};
const inject = () => {
  if (!document.documentElement) return setTimeout(inject);
  const script = document.createElement("script");
  script.textContent = \`(\${decoy})(\${JSON.stringify(hosts)});(\${answerProbes})()\`;
  document.documentElement.append(script);
  script.remove();
  decoy(hosts);
};
inject();

${read("content.js")}})();
`);
