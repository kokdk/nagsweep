<p align="center">
  <img src="docs/logo.svg" alt="NagSweep logo" width="96" height="96">
</p>

<h1 align="center">NagSweep</h1>

<p align="center">
  <b>Clears the "turn off your ad blocker" wall and gives you the page back.</b><br>
  A tiny browser extension, plus a userscript for Safari on iPhone.
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-V3-FF2D55">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-10B981">
  <img alt="No data collected" src="https://img.shields.io/badge/data%20collected-none-10B981">
  <img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-4F46E5">
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> ·
  <a href="#install">Install</a> ·
  <a href="#limits">Limits</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#development">Development</a>
</p>

---

<p align="center">
  <img src="docs/before-after.png" alt="Left: a demo page covered by an Ad blocker detected window. Right: the same page with NagSweep, readable and scrollable" width="900">
</p>

## What it does

- **Hides the wall**, usually before it is drawn, along with the dark layer behind it.
- **Unlocks the page**: scrolling, clicking, and content the site had hidden or blurred.
- **Works by reading the text of the window**, not from a list of sites. It knows English, Turkish, German, French, Spanish, Portuguese, Italian, Dutch and Russian.
- **Answers ad blocker checks**: requests to a few common ad hosts get an empty, successful reply from inside the browser, so many sites never raise the wall. The extension replies without contacting those servers, the userscript steps in only when such a request fails. Checks that only ask whether some other address answers get the same empty reply when they fail.
- **Stops redirects to a warning page**: when a page sends itself to an address that names an ad blocker, you stay where you are. Links and buttons you press work as usual.
- **Has switches** (extension only): press the toolbar icon to turn NagSweep on or off for all sites or just for the site you are on. The choice is remembered. The popup is in English and Turkish.
- **Has a manual button** (extension only): the same popup can hide the window in the middle of the screen, whatever it says. Reload the page to bring it back.
- **Leaves other windows alone** unless you press the button: anything with a sign-in or payment form, cookie notices, and articles about ad blockers.

It is not an ad blocker: the extension stops ads from those few hosts, and everything else stays. Keep using your own ad blocker or filtering DNS.

## What's new in 27.1.1

- The popup tells you when a newer version is on GitHub and opens the download page with one click. Installing it is still up to you.
- To know that, the popup asks GitHub for the newest version each time you open it. See [Privacy](#privacy).
- The popup has a short privacy note, and there is now a [privacy policy](PRIVACY.md).

## What's new in 27.1.0

- The toolbar icon now opens a small popup instead of hiding a window right away.
- Two switches in the popup: **All sites** and **This site**. Both are remembered.
- The popup speaks English and Turkish. It starts in your browser's language, and **TR | EN** changes it.
- Hiding a window by hand is now a button in the popup.
- The Safari userscript works as before and has no switches.

## Install

First download the repository with **Code → Download ZIP** and unzip it somewhere you will keep it.

### Chrome, Edge, Brave, Opera and other Chromium browsers

1. Open the extensions page, for example `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `extension` folder.

To update, replace the files in that folder and press the reload button on the extension's card.

### Firefox 140 or newer

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and pick `extension/manifest.json`.
3. In the add-on's permissions, allow access to all websites.

Firefox removes temporary add-ons when it closes. A permanent install needs a copy signed by Mozilla.

### Safari on iPhone and iPad

1. Install the free [Userscripts](https://github.com/quoid/userscripts) app and allow its extension on all websites in Safari's settings.
2. Open [nagsweep.user.js](https://raw.githubusercontent.com/kokdk/nagsweep/main/userscript/nagsweep.user.js) in Safari, then open the Userscripts popup and accept the install.

Pages opened from a Home Screen icon do not run Safari extensions, so open the site in Safari itself.

## Tested on

| Where | Status |
| --- | --- |
| Chromium, as an extension | Automated tests |
| Userscript, iPhone-sized page in Chromium | Automated tests |
| Edge, Brave, Opera, Firefox, real Safari | Not tested yet |

## Limits

- In Safari, a site with a strict content policy may refuse the part that answers ad blocker checks. Hiding walls and stopping redirects do not depend on it.
- Sites that load a script from an ad host outside the list, or check on their own server, can still notice an ad blocker.
- A redirect is stopped only if the page itself makes it, its address names an ad blocker, and you have not just clicked or typed. A redirect sent by the server cannot be stopped.
- Stopping redirects needs a browser with the Navigation API. Older browsers skip that part.
- It cannot bring back content that the site never sent, or a video that only plays after its ad loads.
- A site that keeps restoring its wall can win.
- Walls built into the page itself, instead of floating above it, are not detected.
- Walls inside a shadow DOM are not detected automatically. Try the button in the popup.
- A switch takes effect when the page is loaded again. Turning off a site covers its subdomains, but not frames it shows from other sites.

Found a site where it fails? Open an issue with the address and the text of the wall.

## Privacy

The full text is in the [privacy policy](PRIVACY.md). In short:

NagSweep collects no data and has no analytics. The extension makes one network request of its own: each time you open its popup, it asks GitHub's public API for the newest version number. The request holds nothing about you, your settings or the page you are on, but like any web request it shows GitHub your IP address and browser version. Nothing is requested while the popup is closed, and the userscript makes no requests of its own, though a userscript app may look for updates itself.

NagSweep stores only your switches, the sites you turned off and your language, inside your browser. The browser warns that it can read data on all websites, because a wall can appear on any of them. The source is a handful of short files in [`extension/`](extension).

## Development

```sh
npm install
npx playwright install chromium
npm run build   # rebuilds the userscript from the extension source
npm test
```

| Folder | What it holds |
| --- | --- |
| [`extension/`](extension) | The browser extension, load this folder |
| [`userscript/`](userscript) | The Safari userscript, built from the extension source and `decoy.js` |

Edit the source files, never `nagsweep.user.js` itself. The popup texts are in `extension/_locales`. To recognize walls in another language, add its words to both lists at the top of `extension/content.js` and a case to `test/run.mjs`.

## License

Copyright (C) 2026 kokdk. No code from other projects is included. NagSweep is free software under the [GNU Affero General Public License, version 3](LICENSE) (AGPL-3.0-only). It comes with no warranty.

<p align="center"><sub>Made with Claude.</sub></p>
