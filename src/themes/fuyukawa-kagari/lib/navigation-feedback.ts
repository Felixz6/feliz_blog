interface AstroBeforePreparationEvent extends Event {
  sourceElement?: Element | null;
  signal?: AbortSignal;
  loader?: (...args: unknown[]) => Promise<unknown>;
}

interface AstroBeforeSwapEvent extends Event {
  newDocument?: Document;
}

const CONTENT_SELECTOR = "#page-content";
const BOOKMARK_DELAY = 500;

export function installNavigationFeedback(doc: Document, win: Window & typeof globalThis): void {
  let generation = 0;
  let activeGeneration: number | null = null;
  let bookmarkTimer: ReturnType<typeof setTimeout> | number | null = null;
  let pendingLink: HTMLElement | null = null;
  let contentAnimation: Animation | null = null;

  const clearPendingLink = () => {
    if (pendingLink) delete pendingLink.dataset.navigationPending;
    pendingLink = null;
  };
  const setBookmarkVisible = (root: Document | undefined, visible: boolean) => {
    const bookmark = root?.querySelector<HTMLElement>("[data-navigation-bookmark]");
    if (!bookmark) return;
    if (visible) bookmark.dataset.visible = "true";
    else delete bookmark.dataset.visible;
    const message = bookmark.querySelector("[data-navigation-message]");
    if (message) message.textContent = visible ? "次の頁をめくる…" : "";
  };
  const clearBookmark = () => {
    if (bookmarkTimer !== null) win.clearTimeout(bookmarkTimer);
    bookmarkTimer = null;
    setBookmarkVisible(doc, false);
  };
  const clearGeneration = (id: number) => {
    if (activeGeneration !== id) return;
    clearBookmark();
    clearPendingLink();
    activeGeneration = null;
    doc.body?.removeAttribute("data-navigating");
  };

  doc.addEventListener("astro:before-preparation", (rawEvent) => {
    const event = rawEvent as AstroBeforePreparationEvent;
    clearBookmark();
    clearPendingLink();
    contentAnimation?.cancel();
    contentAnimation = null;
    const id = ++generation;
    activeGeneration = id;
    doc.body?.setAttribute("data-navigating", "true");
    pendingLink = event.sourceElement?.closest?.<HTMLElement>(".nav-links a") ?? null;
    if (pendingLink) pendingLink.dataset.navigationPending = "true";

    bookmarkTimer = win.setTimeout(() => {
      if (activeGeneration !== id) return;
      bookmarkTimer = null;
      setBookmarkVisible(doc, true);
    }, BOOKMARK_DELAY);

    event.signal?.addEventListener("abort", () => clearGeneration(id), { once: true });

    const originalLoader = event.loader;
    if (typeof originalLoader === "function") {
      event.loader = async (...args) => {
        try {
          return await originalLoader(...args);
        } catch (error) {
          clearGeneration(id);
          throw error;
        } finally {
          if (event.signal?.aborted || event.defaultPrevented) clearGeneration(id);
        }
      };
    }

    queueMicrotask(() => {
      if (event.defaultPrevented && !event.signal?.aborted) clearGeneration(id);
    });
  });

  doc.addEventListener("astro:after-preparation", () => {
    if (activeGeneration === null) return;
    clearBookmark();
  });

  doc.addEventListener("astro:before-swap", (rawEvent) => {
    const event = rawEvent as AstroBeforeSwapEvent;
    if (activeGeneration === null) return;
    clearBookmark();
    event.newDocument?.body?.setAttribute("data-navigating", "true");
    setBookmarkVisible(event.newDocument, false);
    clearPendingLink();
  });

  doc.addEventListener("astro:after-swap", () => {
    clearBookmark();
    clearPendingLink();
    doc.body?.removeAttribute("data-navigating");
    if (activeGeneration === null || win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const content = doc.querySelector(CONTENT_SELECTOR);
    if (typeof content?.animate !== "function") return;

    const animation = content.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "translateY(0)" }
      ],
      {
        duration: 240,
        easing: "cubic-bezier(0.2, 0.7, 0.25, 1)",
        fill: "both"
      }
    );
    contentAnimation = animation;
    animation.onfinish = () => {
      if (contentAnimation !== animation) return;
      animation.cancel();
      contentAnimation = null;
    };
    animation.oncancel = () => {
      if (contentAnimation === animation) contentAnimation = null;
    };
  });

  doc.addEventListener("astro:page-load", () => {
    if (activeGeneration === null) return;
    clearBookmark();
    clearPendingLink();
    activeGeneration = null;
    doc.body?.removeAttribute("data-navigating");
  });

  win.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    contentAnimation?.cancel();
    contentAnimation = null;
    generation += 1;
    activeGeneration = null;
    clearBookmark();
    clearPendingLink();
    doc.body?.removeAttribute("data-navigating");
  });
}
