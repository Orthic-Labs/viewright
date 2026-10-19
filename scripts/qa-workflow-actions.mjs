import {
  evaluateJson,
  key,
  mouseClick,
  mouseMove,
  waitFor,
  waitForAnimationFrames,
  keyTap,
  insertText,
} from "./qa-browser-functional-helpers.mjs";

export function workflowActions(cdp) {
  async function stationary(selector) {
    await waitFor(
      cdp,
      `control stationary: ${selector}`,
      `(() => {
      const el=document.querySelector(${JSON.stringify(selector)});
      if(!el) return false;
      for(let owner=el;owner;owner=owner.parentElement) {
        if(owner.getAnimations().some(animation=>animation.playState==='running'&&Number.isFinite(animation.effect?.getComputedTiming().endTime))) return false;
      }
      return true;
    })()`,
    );
  }
  async function click(selector) {
    console.log(JSON.stringify({ event: "journey_action", action: "click", selector }));
    await waitForAnimationFrames(cdp, "control layout paint", 3);
    await waitFor(
      cdp,
      `control ready: ${selector}`,
      `!!document.querySelector(${JSON.stringify(selector)})`,
    );
    await stationary(selector);
    const rect = await evaluateJson(
      cdp,
      `control bounds: ${selector}`,
      `(() => {
      const el = document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({block:'center',behavior:'instant'});
      const r = el.getBoundingClientRect(); return {x:(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2,y:(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2,w:r.width,h:r.height};
    })()`,
    );
    if (!rect.w || !rect.h) throw new Error(`Control is hidden: ${selector}`);
    // A closing @rightkit/react-shell menu keeps its click-away scrim for its exit animation.
    await waitFor(
      cdp,
      `menu scrim gone before clicking ${selector}`,
      `(() => !document.querySelector('.rk-menu-scrim') || !!document.querySelector(${JSON.stringify(selector)})?.closest('[role="menu"]'))()`,
    );
    await mouseMove(cdp, rect.x, rect.y);
    await waitForAnimationFrames(cdp, "pointer hover paint", 2);
    await stationary(selector);
    const target = await evaluateJson(
      cdp,
      "painted pointer target",
      `(() => {const el=document.querySelector(${JSON.stringify(selector)});const r=el.getBoundingClientRect();const x=(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2,y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2;const hit=document.elementFromPoint(x,y);return {x,y,hit:hit?.outerHTML.slice(0,250),valid:!!hit&&(hit===el||el.contains(hit))};})()`,
    );
    if (!target.valid) throw new Error(`Pointer occluded ${selector}: ${JSON.stringify(target)}`);
    await mouseClick(cdp, target.x, target.y);
  }
  async function button(text, scope = "") {
    console.log(JSON.stringify({ event: "journey_action", action: "button", text, scope }));
    await waitForAnimationFrames(cdp, "button layout paint", 3);
    await waitFor(
      cdp,
      `button painted and stationary: ${text}`,
      `(() => {
        const el=[...document.querySelectorAll(${JSON.stringify(`${scope} button`.trim())})].find(node=>node.textContent.trim()===${JSON.stringify(text)});
        if(!el) return false;
        const r=el.getBoundingClientRect(); if(!r.width||!r.height) return false;
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        if(!hit || !(hit===el||el.contains(hit))) return false;
        for(let owner=el;owner;owner=owner.parentElement) {
          if(owner.getAnimations().some(animation=>animation.playState==='running'&&Number.isFinite(animation.effect?.getComputedTiming().endTime))) return false;
        }
        return true;
      })()`,
    );
    const index = await evaluateJson(
      cdp,
      `button ${text}`,
      `(() => {
      const buttons = [...document.querySelectorAll(${JSON.stringify(`${scope} button`.trim())})];
      return buttons.findIndex(el => el.textContent.trim() === ${JSON.stringify(text)});
    })()`,
    );
    if (index < 0) throw new Error(`Missing button: ${text}`);
    // Resolve rectangle by same scoped enumeration (not nth-child, which counts non-buttons).
    const rect = await evaluateJson(
      cdp,
      `button bounds ${text}`,
      `(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(`${scope} button`.trim())})][${index}];
      el.scrollIntoView({block:'center',behavior:'instant'}); const r=el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`,
    );
    await mouseMove(cdp, rect.x, rect.y);
    await waitForAnimationFrames(cdp, "pointer hover paint", 2);
    await mouseClick(cdp, rect.x, rect.y);
  }
  async function replace(selector, text) {
    await click(selector);
    await keyTap(cdp, { key: "a", code: "KeyA", commands: ["selectAll"], modifiers: process.platform === "darwin" ? 4 : 2 });
    await key(cdp, "Backspace", "Backspace", 8);
    if (text) await insertText(cdp, text);
    console.log(
      JSON.stringify({
        event: "journey_action",
        action: "replace_completed",
        selector,
        length: text.length,
      }),
    );
  }
  return {
    click,
    button,
    replace,
    shortcut: (letter, modifiers = 2) =>
      key(cdp, letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), modifiers),
    // Platform redo: Cmd+Shift+Z on macOS; Ctrl+Y elsewhere (CodeMirror's Windows/Linux binding,
    // and what ViewRight advertises). Ctrl+Shift+Z falls through to Undo on Windows.
    redo: () =>
      process.platform === "darwin"
        ? key(cdp, "z", "KeyZ", 90, 12)
        : key(cdp, "y", "KeyY", 89, 2),
  };
}
