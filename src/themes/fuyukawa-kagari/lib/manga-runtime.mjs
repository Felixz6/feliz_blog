export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function springStep(position, velocity, target, seconds) {
  const dt = clamp(seconds, 0, 1 / 30);
  // Fixed substeps keep the spring stable after a slow frame or interrupted input.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  for (let i = 0; i < steps; i++) {
    velocity += ((target - position) * 100 - velocity * 10) * dt / steps;
    position += velocity * dt / steps;
  }
  return { position: clamp(position, -1.08, 1.08), velocity };
}

export function layerOffsets(x, y, scroll = 0) {
  return {
    back: { x: -clamp(x, -1.08, 1.08) * 4, y: -clamp(y, -1.08, 1.08) * 3 - clamp(scroll, 0, 1) * 5 },
    front: { x: clamp(x, -1.08, 1.08) * 9, y: clamp(y, -1.08, 1.08) * 6 + clamp(scroll, 0, 1) * 8 }
  };
}

export function mountMangaScene(root, win = window, doc = document) {
  const front = root.querySelector("[data-manga-front]");
  const back = root.querySelector("[data-manga-back]");
  const surface = root.parentElement ?? root;
  if (!front || !back) return () => {};
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  const pointer = win.matchMedia("(hover: hover) and (pointer: fine)");
  const removers = [];
  let disposed = false, loaded = false, visible = true, raf = 0, last = 0;
  let targetX = 0, targetY = 0, x = 0, y = 0, vx = 0, vy = 0;
  let rect = { left: 0, top: 0, width: 1, height: 1 }, documentTop = 0;
  const listen = (node, event, callback, options) => {
    node.addEventListener(event, callback, options);
    removers.push(() => node.removeEventListener(event, callback, options));
  };
  const allowed = () => loaded && !disposed && visible && !doc.hidden && !reduced.matches && pointer.matches
    && doc.documentElement.dataset.yuimiPerformance !== "lite"
    && doc.documentElement.dataset.pureMode !== "1"
    && !win.navigator?.connection?.saveData;
  const paint = () => {
    const scroll = clamp((win.scrollY - documentTop) / Math.max(rect.height, 1), 0, 1);
    const offsets = layerOffsets(x, y, scroll);
    for (const [image, offset] of [[front, offsets.front], [back, offsets.back]]) {
      image.style.transform = `translate3d(${offset.x.toFixed(3)}px, ${offset.y.toFixed(3)}px, 0)`;
    }
  };
  const stop = (reset = false) => {
    win.cancelAnimationFrame(raf);
    raf = 0; last = 0;
    if (reset) {
      x = y = vx = vy = targetX = targetY = 0;
      front.style.transform = back.style.transform = "";
    }
  };
  const frame = (now) => {
    raf = 0;
    if (!allowed()) { stop(true); return; }
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    ({ position: x, velocity: vx } = springStep(x, vx, targetX, dt));
    ({ position: y, velocity: vy } = springStep(y, vy, targetY, dt));
    paint();
    if (Math.abs(x - targetX) + Math.abs(y - targetY) + Math.abs(vx) + Math.abs(vy) > .002) {
      raf = win.requestAnimationFrame(frame);
    } else {
      x = targetX; y = targetY; vx = vy = 0; last = 0; paint();
    }
  };
  const wake = () => { if (allowed() && !raf) raf = win.requestAnimationFrame(frame); };
  const measure = () => {
    rect = root.getBoundingClientRect();
    documentTop = rect.top + win.scrollY;
    wake();
  };
  const changeMode = () => { if (!allowed()) stop(true); else { measure(); wake(); } };
  listen(surface, "pointermove", (event) => {
    if (!allowed() || event.pointerType === "touch") return;
    targetX = clamp((event.clientX - rect.left) / Math.max(rect.width, 1) * 2 - 1, -1, 1);
    targetY = clamp((event.clientY - (documentTop - win.scrollY)) / Math.max(rect.height, 1) * 2 - 1, -1, 1);
    wake();
  }, { passive: true });
  listen(surface, "pointerleave", () => { targetX = targetY = 0; wake(); });
  listen(win, "scroll", wake, { passive: true });
  listen(win, "resize", measure, { passive: true });
  listen(doc, "visibilitychange", changeMode);
  listen(reduced, "change", changeMode);
  listen(pointer, "change", changeMode);
  listen(win, "pagehide", () => stop(true));
  listen(win, "pageshow", changeMode);
  listen(win, "feliz:pure-mode-change", changeMode);
  const observer = win.IntersectionObserver ? new win.IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    changeMode();
  }, { threshold: 0 }) : null;
  observer?.observe(root);
  const decode = (image) => {
    if (typeof image.decode === "function") return image.decode().then(() => {
      if (!image.naturalWidth) throw new Error("Empty image");
    });
    if (image.complete) return image.naturalWidth ? Promise.resolve() : Promise.reject(new Error("Image unavailable"));
    return new Promise((resolve, reject) => {
      listen(image, "load", resolve, { once: true });
      listen(image, "error", reject, { once: true });
    });
  };
  Promise.all([decode(front), decode(back)]).then(() => {
    if (disposed || !root.isConnected) return;
    loaded = true;
    root.dataset.ready = "true";
    measure();
  }).catch(() => {
    if (!disposed) { root.dataset.ready = "false"; stop(true); }
  });
  measure();
  return () => {
    disposed = true;
    stop(true);
    observer?.disconnect();
    removers.splice(0).forEach((remove) => remove());
  };
}

export function mountAlbum(root) {
  const tabs = [...root.querySelectorAll("[data-album-tab]")];
  const pages = [...root.querySelectorAll("[data-album-page]")];
  const prevButton = root.querySelector("[data-album-prev]");
  const stepNextButton = root.querySelector("[data-album-step-next]");
  const handlers = [];
  let currentIndex = 0;
  const choosePage = (index) => {
    if (!pages.length) return;
    currentIndex = (index + pages.length) % pages.length;
    tabs.forEach((item, i) => item.setAttribute("aria-pressed", String(i === currentIndex)));
    pages.forEach((item, i) => { item.hidden = i !== currentIndex; });
  };
  tabs.forEach((tab, index) => {
    const choose = () => choosePage(index);
    tab.addEventListener("click", choose);
    handlers.push(() => tab.removeEventListener("click", choose));
  });
  if (prevButton && pages.length > 1) {
    const prev = () => choosePage(currentIndex - 1);
    prevButton.addEventListener("click", prev);
    handlers.push(() => prevButton.removeEventListener("click", prev));
  }
  if (stepNextButton && pages.length > 1) {
    const next = () => choosePage(currentIndex + 1);
    stepNextButton.addEventListener("click", next);
    handlers.push(() => stepNextButton.removeEventListener("click", next));
  }
  pages.forEach((page, index) => {
    const nextButton = page.querySelector("[data-album-next]");
    if (!nextButton || pages.length < 2) return;
    const next = () => choosePage((index + 1) % pages.length);
    nextButton.addEventListener("click", next);
    handlers.push(() => nextButton.removeEventListener("click", next));
  });
  return () => handlers.forEach((remove) => remove());
}

export function mountArchive(root) {
  const tabs = [...root.querySelectorAll("[data-archive-category]")];
  const entries = [...root.querySelectorAll("[data-entry-category]")];
  const count = root.querySelector("[data-archive-count]");
  const view = root.ownerDocument?.defaultView ?? globalThis.window;
  const validCategories = new Set(tabs.map((tab) => tab.dataset.archiveCategory));
  const renderCategory = (category) => {
    const selected = validCategories.has(category) ? category : "all";
    let visible = 0;
    tabs.forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.archiveCategory === selected)));
    entries.forEach((entry) => {
      entry.hidden = selected !== "all" && entry.dataset.entryCategory !== selected;
      if (!entry.hidden) visible++;
    });
    if (count) count.textContent = `${visible} 篇笔记`;
  };
  const writeCategoryToUrl = (category) => {
    if (!view?.location || !view?.history) return;
    const url = new URL(view.location.href);
    if (category === "all") url.searchParams.delete("category");
    else url.searchParams.set("category", category);
    view.history.replaceState(view.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  };
  const readCategoryFromUrl = () => {
    if (!view?.location) return "all";
    return new URL(view.location.href).searchParams.get("category") ?? "all";
  };
  const handlers = tabs.map((tab) => {
    const choose = () => {
      const category = tab.dataset.archiveCategory ?? "all";
      renderCategory(category);
      writeCategoryToUrl(category);
    };
    tab.addEventListener("click", choose);
    return () => tab.removeEventListener("click", choose);
  });
  const restoreCategoryFromUrl = () => renderCategory(readCategoryFromUrl());
  view?.addEventListener?.("popstate", restoreCategoryFromUrl);
  restoreCategoryFromUrl();
  return () => {
    handlers.forEach((remove) => remove());
    view?.removeEventListener?.("popstate", restoreCategoryFromUrl);
  };
}

export function mountArticleToc(root, win = globalThis.window) {
  const navigationRoots = [...root.querySelectorAll("[data-article-toc]")];
  const headingById = new Map(
    [...root.querySelectorAll(".prose h2[id], .prose h3[id]")].map((heading) => [heading.id, heading])
  );
  const groups = navigationRoots.map((navigation) =>
    [...navigation.querySelectorAll('a[href^="#"]')]
      .map((link) => {
        const href = link.getAttribute("href") ?? "";
        let id = href.slice(1);
        try { id = decodeURIComponent(id); } catch {}
        return { link, heading: headingById.get(id) };
      })
      .filter((entry) => entry.heading)
  ).filter((group) => group.length);
  if (!groups.length || !win) return () => {};

  let frame = 0;
  const update = () => {
    frame = 0;
    // Account for the combined root scroll-padding and heading scroll-margin on hash jumps.
    const activationLine = Math.max(220, Math.min(360, (win.innerHeight || 0) * 0.32));
    for (const group of groups) {
      let active = group[0];
      for (const entry of group) {
        if (entry.heading.getBoundingClientRect().top <= activationLine) active = entry;
        else break;
      }
      for (const entry of group) {
        const wasActive = entry.link.getAttribute("aria-current") === "location";
        if (entry === active) {
          entry.link.setAttribute("aria-current", "location");
          if (!wasActive) {
            const container = entry.link.closest?.(".article-toc");
            if (container && container.scrollHeight > container.clientHeight + 4) {
              entry.link.scrollIntoView?.({ block: "nearest" });
            }
          }
        } else {
          entry.link.removeAttribute("aria-current");
        }
      }
    }
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  win.addEventListener("scroll", schedule, { passive: true });
  win.addEventListener("resize", schedule, { passive: true });
  win.addEventListener("hashchange", schedule);
  schedule();
  return () => {
    win.cancelAnimationFrame(frame);
    win.removeEventListener("scroll", schedule);
    win.removeEventListener("resize", schedule);
    win.removeEventListener("hashchange", schedule);
  };
}
