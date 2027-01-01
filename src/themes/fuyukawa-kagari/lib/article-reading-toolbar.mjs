const FONT_SIZE_KEY = "feliz-article-font-size-v1";
const VALID_SIZES = new Set(["sm", "md", "lg"]);

const installedWindows = new WeakSet();

/**
 * Mount the magazine-style article reading toolbar (font size, pure reading mode, copy link).
 * Safe to call repeatedly across Astro ClientRouter transitions.
 */
export function installArticleReadingToolbar(documentRef = document, windowRef = window) {
  const doc = documentRef;
  const win = windowRef;

  const readSavedSize = () => {
    try {
      const value = win.localStorage?.getItem(FONT_SIZE_KEY);
      return value && VALID_SIZES.has(value) ? value : "md";
    } catch {
      return "md";
    }
  };

  const writeSavedSize = (size) => {
    try {
      win.localStorage?.setItem(FONT_SIZE_KEY, size);
    } catch {
      // Ignore storage errors in private browsing.
    }
  };

  const applyFontSize = (size) => {
    const valid = VALID_SIZES.has(size) ? size : "md";
    const shell = doc.querySelector("[data-article-shell]");
    if (shell) shell.dataset.readingFont = valid;
    doc.querySelectorAll("[data-reading-font]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.readingFont === valid));
    });
  };

  const setFocusMode = (enabled) => {
    if (enabled) {
      doc.documentElement.dataset.readingFocus = "1";
    } else {
      delete doc.documentElement.dataset.readingFocus;
    }
    doc.querySelectorAll("[data-reading-focus-toggle]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(enabled));
      const label = btn.querySelector("[data-reading-focus-label]");
      if (label) label.textContent = enabled ? "退出纯净阅读" : "纯净阅读";
    });
  };

  const syncToolbar = () => {
    if (!doc.querySelector("[data-article-reading-toolbar]")) {
      delete doc.documentElement.dataset.readingFocus;
      return;
    }
    applyFontSize(readSavedSize());
    setFocusMode(doc.documentElement.dataset.readingFocus === "1");
  };

  syncToolbar();

  if (installedWindows.has(win)) return;
  installedWindows.add(win);

  let copyTimer = 0;

  doc.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const fontBtn = target.closest("button[data-reading-font]");
    if (fontBtn instanceof HTMLElement) {
      const next = fontBtn.dataset.readingFont ?? "md";
      writeSavedSize(next);
      applyFontSize(next);
      return;
    }

    const focusBtn = target.closest("[data-reading-focus-toggle]");
    if (focusBtn instanceof HTMLElement) {
      const next = doc.documentElement.dataset.readingFocus !== "1";
      setFocusMode(next);
      return;
    }

    const copyBtn = target.closest("[data-reading-copy-link]");
    if (copyBtn instanceof HTMLElement) {
      const url = win.location.href;
      let copied = false;
      try {
        await win.navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        const ta = doc.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        doc.body.appendChild(ta);
        ta.select();
        try {
          copied = doc.execCommand("copy");
        } finally {
          doc.body.removeChild(ta);
        }
      }
      if (copied) {
        copyBtn.dataset.copied = "true";
        const label = copyBtn.querySelector("[data-reading-copy-label]");
        if (label) label.textContent = "已复制链接";
        if (copyTimer) win.clearTimeout(copyTimer);
        copyTimer = win.setTimeout(() => {
          delete copyBtn.dataset.copied;
          if (label) label.textContent = "复制链接";
        }, 1800);
      }
    }
  });

  win.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && doc.documentElement.dataset.readingFocus === "1") {
      setFocusMode(false);
    }
  });

  doc.addEventListener("astro:before-swap", () => {
    delete doc.documentElement.dataset.readingFocus;
  });
  doc.addEventListener("astro:page-load", syncToolbar);
}
