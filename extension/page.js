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
