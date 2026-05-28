const WAITLIST_ENDPOINT = "https://api.viewright.cc/waitlist";

document.querySelectorAll("[data-waitlist-form]").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const input = form.querySelector('input[type="email"]');
    const button = form.querySelector("button");
    const note = form.querySelector("[data-waitlist-note]");
    const email = input ? input.value.trim() : "";
    const source = form.getAttribute("data-waitlist-source") || "site";

    if (!email) return;

    const setNote = (text) => {
      if (note) note.textContent = text;
    };
    const originalButton = button ? button.textContent : "";

    if (button) {
      button.disabled = true;
      button.textContent = "Joining…";
    }

    try {
      const res = await fetch(WAITLIST_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.ok) {
        if (input) input.disabled = true;
        if (button) button.textContent = data.already_subscribed ? "Already on the list" : "You're on the list";
        setNote(
          data.already_subscribed
            ? "You're already on the waitlist — we'll be in touch."
            : "You're in. We'll email you when the Windows build is ready.",
        );
        return;
      }

      if (data.error === "invalid_email") {
        setNote("That email doesn't look right — check it and try again.");
      } else if (data.error === "rate_limited") {
        setNote("Too many tries from this network. Give it a minute and try again.");
      } else {
        throw new Error(data.error || "request_failed");
      }
      if (button) {
        button.disabled = false;
        button.textContent = originalButton;
      }
    } catch (err) {
      // Worker unreachable — fall back to mailto so a signup is never silently lost.
      setNote("Couldn't reach the server — opening your email app instead.");
      if (button) {
        button.disabled = false;
        button.textContent = originalButton;
      }
      window.location.href =
        "mailto:hello@viewright.cc?subject=Join%20the%20ViewRight%20waitlist&body=" +
        encodeURIComponent("Please add " + email + " to the ViewRight waitlist.");
    }
  });
});

document.querySelectorAll(".reader-switcher").forEach((switcher) => {
  const states = [
    ["markdown", "source"],
    ["markdown", "rendered"],
    ["html", "source"],
    ["html", "rendered"],
  ];

  let activeIndex = 0;
  let cycleTimer = null;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const formatButtons = Array.from(switcher.querySelectorAll("[data-demo-format]"));
  const modeButtons = Array.from(switcher.querySelectorAll("[data-demo-mode]"));
  const panes = Array.from(switcher.querySelectorAll("[data-demo-pane]"));
  const title = switcher.querySelector("[data-demo-title]");
  const status = switcher.querySelector("[data-demo-status]");

  const labels = {
    "markdown:source": ["roadmap.md / source", "Markdown source"],
    "markdown:rendered": ["roadmap.md / rendered", "Markdown rendered"],
    "html:source": ["brief.html / source", "HTML source"],
    "html:rendered": ["brief.html / rendered", "HTML rendered"],
  };

  function setState(format, mode, shouldPause = true) {
    const key = `${format}:${mode}`;
    const label = labels[key];
    if (!label) return;

    switcher.dataset.format = format;
    switcher.dataset.mode = mode;
    activeIndex = states.findIndex(([stateFormat, stateMode]) => stateFormat === format && stateMode === mode);

    formatButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.demoFormat === format));
    });
    modeButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.demoMode === mode));
    });
    panes.forEach((pane) => {
      pane.classList.toggle("is-active", pane.dataset.demoPane === key);
    });
    if (title) title.textContent = label[0];
    if (status) status.textContent = label[1];

    if (shouldPause) stopCycle();
  }

  function nextState() {
    const next = states[(activeIndex + 1) % states.length];
    setState(next[0], next[1], false);
  }

  function startCycle() {
    if (prefersReducedMotion || cycleTimer) return;
    cycleTimer = window.setInterval(nextState, 2800);
  }

  function stopCycle() {
    if (!cycleTimer) return;
    window.clearInterval(cycleTimer);
    cycleTimer = null;
  }

  formatButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setState(button.dataset.demoFormat, switcher.dataset.mode || "source");
    });
  });

  modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setState(switcher.dataset.format || "markdown", button.dataset.demoMode);
    });
  });

  switcher.addEventListener("mouseenter", stopCycle);
  switcher.addEventListener("focusin", stopCycle);

  const debugState = new URLSearchParams(window.location.search).get("demo");
  const debugMatch = debugState && debugState.match(/^(markdown|html)-(source|rendered)$/);

  if (debugMatch) {
    setState(debugMatch[1], debugMatch[2], false);
  } else {
    setState("markdown", "source", false);
    startCycle();
  }
});

document.querySelectorAll(".source-switcher").forEach((switcher) => {
  const formats = ["markdown", "html"];
  let activeIndex = 0;
  let cycleTimer = null;
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const buttons = Array.from(switcher.querySelectorAll("[data-source-format-button]"));
  const panes = Array.from(switcher.querySelectorAll("[data-source-pane]"));
  const title = switcher.querySelector("[data-source-title]");
  const titles = {
    markdown: "viewright.md",
    html: "viewright.html",
  };

  function setFormat(format, shouldPause = true) {
    if (!formats.includes(format)) return;

    switcher.dataset.sourceFormat = format;
    activeIndex = formats.indexOf(format);
    buttons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.sourceFormatButton === format));
    });
    panes.forEach((pane) => {
      pane.classList.toggle("is-active", pane.dataset.sourcePane === format);
    });
    if (title) title.textContent = titles[format];

    if (shouldPause) stopCycle();
  }

  function nextFormat() {
    setFormat(formats[(activeIndex + 1) % formats.length], false);
  }

  function startCycle() {
    if (prefersReducedMotion || cycleTimer) return;
    cycleTimer = window.setInterval(nextFormat, 3200);
  }

  function stopCycle() {
    if (!cycleTimer) return;
    window.clearInterval(cycleTimer);
    cycleTimer = null;
  }

  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      setFormat(button.dataset.sourceFormatButton);
    });
  });

  switcher.addEventListener("mouseenter", stopCycle);
  switcher.addEventListener("focusin", stopCycle);

  const debugFormat = new URLSearchParams(window.location.search).get("source");
  setFormat(debugFormat || "markdown", false);
  startCycle();
});
