import {
  INTERACTIVE_HTML_LINK_MESSAGE,
  INTERACTIVE_HTML_APPLY_CSS,
  INTERACTIVE_HTML_SCROLL,
  INTERACTIVE_HTML_SCROLL_TOP,
  INTERACTIVE_HTML_ZOOM,
  INTERACTIVE_HTML_FIND_OPEN,
  INTERACTIVE_HTML_FIND,
  INTERACTIVE_HTML_FIND_STEP,
  INTERACTIVE_HTML_FIND_CLEAR,
  INTERACTIVE_HTML_FIND_RESULT,
  INTERACTIVE_HTML_SELECT_ALL,
  INTERACTIVE_HTML_INSPECT_MODE,
  INTERACTIVE_HTML_INSPECT_TARGET,
  INTERACTIVE_HTML_INSPECT_MENU,
} from "./htmlInteractiveProtocol";

/**
 * The script injected into the sandboxed interactive preview (opaque-origin iframe). It is the FRAME
 * side of the postMessage protocol in htmlInteractiveProtocol.ts: it intercepts local link clicks and
 * Ctrl+F, runs the in-frame find engine (CSS Custom Highlight API — no DOM mutation), hot-applies live
 * CSS, and reports scroll position so the parent can restore it across a live rebuild.
 *
 * Authored as a template string because it executes in the iframe, not in the app bundle: the per-
 * session id and the protocol message-type constants are interpolated in at build/mount time.
 */
export function bridgeScript(sessionId: string): string {
  return `
(() => {
  const sessionId = ${JSON.stringify(sessionId)};
  // In packaged WebView2, the app's visible origin and the postMessage target origin can diverge
  // enough that a pinned target silently drops child→parent messages. Keep delivery reliable and
  // trust the parent-side event.source + sessionId guards for containment.
  const parentTarget = "*";
  const linkType = ${JSON.stringify(INTERACTIVE_HTML_LINK_MESSAGE)};
  const cssType = ${JSON.stringify(INTERACTIVE_HTML_APPLY_CSS)};
  const scrollType = ${JSON.stringify(INTERACTIVE_HTML_SCROLL)};
  const scrollTopType = ${JSON.stringify(INTERACTIVE_HTML_SCROLL_TOP)};
  const zoomType = ${JSON.stringify(INTERACTIVE_HTML_ZOOM)};
  const findOpenType = ${JSON.stringify(INTERACTIVE_HTML_FIND_OPEN)};
  const findType = ${JSON.stringify(INTERACTIVE_HTML_FIND)};
  const stepType = ${JSON.stringify(INTERACTIVE_HTML_FIND_STEP)};
  const clearType = ${JSON.stringify(INTERACTIVE_HTML_FIND_CLEAR)};
  const resultType = ${JSON.stringify(INTERACTIVE_HTML_FIND_RESULT)};
  const selectAllType = ${JSON.stringify(INTERACTIVE_HTML_SELECT_ALL)};
  const inspectModeType = ${JSON.stringify(INTERACTIVE_HTML_INSPECT_MODE)};
  const inspectTargetType = ${JSON.stringify(INTERACTIVE_HTML_INSPECT_TARGET)};
  const inspectMenuType = ${JSON.stringify(INTERACTIVE_HTML_INSPECT_MENU)};

  const open = window.open;
  window.open = function(url) {
    if (typeof url === "string" && url) {
      parent.postMessage({ type: linkType, sessionId, href: url }, parentTarget);
      return null;
    }
    return open.apply(window, arguments);
  };

  let inspectActive = false;
  function normalizeInspectText(value) {
    return String(value || "").replace(/\\s+/g, " ").trim();
  }
  function inspectTextFromPoint(event) {
    const selectedText = normalizeInspectText(window.getSelection && window.getSelection().toString()).slice(0, 180);
    let targetElement = null;
    try {
      targetElement = document.elementFromPoint ? document.elementFromPoint(event.clientX, event.clientY) : null;
    } catch (_) {}
    targetElement = targetElement || (event.target && event.target.nodeType === Node.ELEMENT_NODE ? event.target : null);
    let node = null;
    try {
      const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(event.clientX, event.clientY) : null;
      node = range && range.startContainer;
    } catch (_) {}
    if (node && targetElement && !targetElement.contains(node)) node = null;
    if (!node || node.nodeType !== Node.TEXT_NODE) {
      const walkerRoot = targetElement || document.body;
      try {
        const walker = document.createTreeWalker(walkerRoot, NodeFilter.SHOW_TEXT, {
          acceptNode(n) {
            return normalizeInspectText(n.nodeValue).length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
          },
        });
        node = walker.nextNode();
      } catch (_) {}
    }
    const text = normalizeInspectText(node && node.nodeValue);
    if (!text) return null;
    const parent = node.parentElement || (targetElement && targetElement.closest ? targetElement.closest("*") : null);
    const anchor = parent && parent.closest ? parent.closest("a[href]") : null;
    const image = parent && parent.closest ? parent.closest("img[src]") : null;
    return {
      text: text.slice(0, 180),
      selectedText: selectedText || undefined,
      tagName: parent && parent.tagName ? parent.tagName.toLowerCase() : undefined,
      id: parent && parent.id ? parent.id : undefined,
      classNames: parent && parent.classList ? Array.from(parent.classList).slice(0, 8) : [],
      href: anchor ? anchor.getAttribute("href") || undefined : undefined,
      src: image ? image.getAttribute("src") || undefined : undefined,
    };
  }

  document.addEventListener("contextmenu", (event) => {
    const target = inspectTextFromPoint(event);
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    parent.postMessage(Object.assign({ type: inspectMenuType, sessionId, x: event.clientX, y: event.clientY }, target), parentTarget);
  }, true);

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (inspectActive) {
      const target = inspectTextFromPoint(event);
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        parent.postMessage(Object.assign({ type: inspectTargetType, sessionId }, target), parentTarget);
        return;
      }
    }
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    const href = anchor.getAttribute("href") || "";
    if (!href) return;
    // In-page fragment links: handle the scroll ourselves. Native #fragment navigation in an
    // opaque-origin srcdoc iframe reloads/blanks the document instead of scrolling, so intercept it
    // and scroll to the target (id, then [name=]) directly. Bare "#" scrolls to top.
    if (href.charAt(0) === "#") {
      event.preventDefault();
      const id = decodeURIComponent(href.slice(1));
      if (!id) { window.scrollTo({ top: 0 }); return; }
      let target = document.getElementById(id);
      if (!target) {
        try { target = document.querySelector('[name="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); } catch (_) { target = null; }
      }
      if (target && target.scrollIntoView) target.scrollIntoView();
      return;
    }
    event.preventDefault();
    parent.postMessage({ type: linkType, sessionId, href }, parentTarget);
  }, true);

  // Ctrl/Cmd+F (and Ctrl+G) pressed with focus inside this sandboxed frame fire HERE, not in the
  // parent window — so the app's window-level find shortcut can't see them and WebView2's native find
  // would pop up. Intercept, suppress the native find, and ask the parent to open the app FindBar
  // (which then drives this frame's find via the messages below).
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = (e.key || "").toLowerCase();
      if (k === "f" || k === "g") {
        e.preventDefault();
        parent.postMessage({ type: findOpenType, sessionId }, parentTarget);
      } else if (k === "a") {
        e.preventDefault();
        selectWholeDocument();
      }
    }
  }, true);

  let pageZoom = 1;
  function applyPageZoom(delta) {
    pageZoom = Math.max(0.5, Math.min(3, Math.round((pageZoom + (delta > 0 ? 0.1 : -0.1)) * 100) / 100));
    try {
      document.documentElement.style.zoom = String(pageZoom);
      document.documentElement.style.transformOrigin = "0 0";
    } catch (_) {}
    parent.postMessage({ type: zoomType, sessionId, percent: Math.round(pageZoom * 100) }, parentTarget);
  }

  window.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    applyPageZoom(e.deltaY < 0 ? 1 : -1);
  }, { capture: true, passive: false });

  function selectWholeDocument() {
    try {
      const root = document.body || document.documentElement;
      if (!root) return;
      const selection = window.getSelection && window.getSelection();
      if (!selection) return;
      const range = document.createRange();
      range.selectNodeContents(root);
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (_) {}
  }

  // In-frame find: the opaque-origin parent can't read this DOM, so search + highlight run here and
  // only {count, activeIndex} travel back. Highlights use the CSS Custom Highlight API (paint-only,
  // no DOM mutation), matching the scriptless Safe viewer.
  let matches = [];
  let nodeIndex = [];
  let active = -1;
  const isWordChar = (ch) => ch != null && /[\\p{L}\\p{N}_]/u.test(ch);
  const buildIndex = () => {
    const root = document.body || document.documentElement;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const tag = n.parentNode && n.parentNode.nodeName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TITLE") return NodeFilter.FILTER_REJECT;
        return n.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    nodeIndex = [];
    let text = "";
    let n;
    while ((n = walker.nextNode())) {
      const v = n.nodeValue || "";
      nodeIndex.push({ node: n, start: text.length, len: v.length });
      text += v;
    }
    return text;
  };
  const mapOffset = (off) => {
    for (let i = 0; i < nodeIndex.length; i++) {
      const e = nodeIndex[i];
      if (off <= e.start + e.len) return { node: e.node, offset: Math.max(0, off - e.start) };
    }
    const last = nodeIndex[nodeIndex.length - 1];
    return last ? { node: last.node, offset: last.len } : null;
  };
  const compute = (text, q, opts) => {
    const out = [];
    if (!q) return out;
    const hay = opts.matchCase ? text : text.toLowerCase();
    const needle = opts.matchCase ? q : q.toLowerCase();
    let i = hay.indexOf(needle);
    while (i !== -1) {
      const s = i, e = i + needle.length;
      if (!opts.wholeWord || (!isWordChar(text[s - 1]) && !isWordChar(text[e]))) out.push({ start: s, end: e });
      i = hay.indexOf(needle, i + (needle.length || 1));
    }
    return out;
  };
  const paint = () => {
    try {
      if (typeof Highlight === "undefined" || !window.CSS || !CSS.highlights) return;
      CSS.highlights.delete("search-match");
      CSS.highlights.delete("search-match-active");
      if (!matches.length) return;
      const all = new Highlight();
      let activeRange = null;
      matches.forEach((m, idx) => {
        const s = mapOffset(m.start), e = mapOffset(m.end);
        if (!s || !e) return;
        let r;
        try { r = document.createRange(); r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); } catch (_) { return; }
        if (idx === active) activeRange = r; else all.add(r);
      });
      CSS.highlights.set("search-match", all);
      if (activeRange) {
        CSS.highlights.set("search-match-active", new Highlight(activeRange));
        try { (activeRange.startContainer.parentElement || activeRange.startContainer).scrollIntoView({ block: "center" }); } catch (_) {}
      }
    } catch (_) {}
  };
  const respond = (requestId) => parent.postMessage({ type: resultType, sessionId, requestId, count: matches.length, activeIndex: active }, parentTarget);

  window.addEventListener("message", (event) => {
    if (event.source !== parent) return;
    const data = event.data;
    if (!data || data.sessionId !== sessionId) return;
    if (data.type === cssType && typeof data.css === "string") {
      // Live CSS hot-apply: set the text of one injected <style>. The parent already authors the whole
      // document, so this grants no capability it didn't already have.
      let el = document.getElementById("__vr_live_css__");
      if (!el) {
        el = document.createElement("style");
        el.id = "__vr_live_css__";
        el.setAttribute("data-vr-live-css", "");
        (document.head || document.documentElement).appendChild(el);
      }
      el.textContent = data.css;
    } else if (data.type === findType) {
      const text = buildIndex();
      matches = compute(text, String(data.query || ""), { matchCase: !!data.matchCase, wholeWord: !!data.wholeWord });
      active = matches.length ? 0 : -1;
      paint();
      respond(data.requestId);
    } else if (data.type === stepType) {
      if (matches.length) active = (((active + (data.delta || 0)) % matches.length) + matches.length) % matches.length;
      paint();
      respond(data.requestId);
    } else if (data.type === clearType) {
      matches = [];
      active = -1;
      try { CSS.highlights.delete("search-match"); CSS.highlights.delete("search-match-active"); } catch (_) {}
    } else if (data.type === selectAllType) {
      selectWholeDocument();
    } else if (data.type === scrollTopType) {
      try {
        const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
      } catch (_) { window.scrollTo(0, 0); }
    } else if (data.type === inspectModeType) {
      inspectActive = !!data.active;
      try { document.documentElement.style.cursor = inspectActive ? "crosshair" : ""; } catch (_) {}
    }
  });

  // Report scroll position to the parent (rAF-throttled) so a live rebuild can restore it — the
  // opaque-origin parent can't read this frame's scrollY directly.
  let scrolling = false;
  window.addEventListener("scroll", () => {
    if (scrolling) return;
    scrolling = true;
    requestAnimationFrame(() => {
      scrolling = false;
      parent.postMessage({ type: scrollType, sessionId, y: window.scrollY || document.documentElement.scrollTop || 0 }, parentTarget);
    });
  }, { passive: true });
})();`;
}
