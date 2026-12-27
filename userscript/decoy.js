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
