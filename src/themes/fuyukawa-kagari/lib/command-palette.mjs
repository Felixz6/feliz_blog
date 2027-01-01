const STYLE_ID = "feliz-cmd-palette-style";

const PALETTE_CSS = `
dialog.feliz-cmd-palette {
  width: min(600px, calc(100vw - 28px));
  max-height: min(76vh, 560px);
  margin: min(12vh, 96px) auto auto;
  padding: 0;
  border: 1px solid #d7e2ee;
  border-radius: 18px;
  background: #fffffff5;
  color: var(--ink, #31425f);
  box-shadow: 0 24px 60px rgba(49, 66, 95, 0.2);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  overflow: hidden;
  font-family: inherit;
}
dialog.feliz-cmd-palette::backdrop {
  background: rgba(34, 48, 72, 0.32);
  backdrop-filter: blur(4px);
}
dialog.feliz-cmd-palette[open] {
  display: flex;
  flex-direction: column;
}
.feliz-cmd-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--line, #e6edf5);
}
.feliz-cmd-header svg {
  width: 18px;
  height: 18px;
  color: var(--accent, #5585b5);
  flex-shrink: 0;
}
.feliz-cmd-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.96rem;
  outline: none;
}
.feliz-cmd-kbd {
  font-size: 0.72rem;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid #d7e2ee;
  color: var(--ink-soft, #64748b);
  background: #f8fbff;
  flex-shrink: 0;
}
.feliz-cmd-list {
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.feliz-cmd-group {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: var(--ink-soft, #64748b);
  padding: 8px 10px 4px;
}
.feliz-cmd-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 9px 12px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.feliz-cmd-item:hover,
.feliz-cmd-item[aria-selected="true"] {
  background: #f0f6fc;
  border-color: #cfe0f2;
  outline: none;
}
.feliz-cmd-item-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.feliz-cmd-item-title {
  font-size: 0.88rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.feliz-cmd-item-sub {
  font-size: 0.76rem;
  color: var(--ink-soft, #64748b);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.feliz-cmd-item-sub mark {
  background: #ffe4ee;
  color: inherit;
  border-radius: 3px;
  padding: 0 2px;
}
.feliz-cmd-badge {
  font-size: 0.72rem;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef4fb;
  color: var(--accent, #5585b5);
  flex-shrink: 0;
}
.feliz-cmd-empty {
  padding: 22px 12px;
  text-align: center;
  font-size: 0.84rem;
  color: var(--ink-soft, #64748b);
}
.feliz-cmd-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-top: 1px solid var(--line, #e6edf5);
  font-size: 0.73rem;
  color: var(--ink-soft, #64748b);
  background: #fafcff;
}
`;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char] ?? char);

const importPagefindRuntime = () => {
  const path = "/pagefind/pagefind.js";
  return import(/* @vite-ignore */ path);
};

/**
 * Create a lazy-mounted global Ctrl/Cmd+K command palette controller.
 */
export function createCommandPalette({
  documentRef = document,
  windowRef = window,
  loadPagefind: importPagefind = importPagefindRuntime,
  actions = {}
} = {}) {
  const doc = documentRef;
  const win = windowRef;
  let dialog = null;
  let input = null;
  let list = null;
  let pagefindReady = null;
  let rssLinksCache = null;
  let searchTimer = 0;
  let searchVersion = 0;
  let activeIndex = 0;
  let renderedEntries = [];
  let returnFocus = null;

  const ensureStyle = () => {
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = PALETTE_CSS;
    doc.head?.appendChild(style);
  };

  const navigate = (href) => {
    close();
    if (!href) return;
    // Prefer clicking an existing same-origin link or normal navigation.
    win.location.assign(href);
  };

  const openRandomPost = async () => {
    close();
    try {
      if (!rssLinksCache) {
        const response = await win.fetch("/rss.xml");
        if (response.ok) {
          const xml = await response.text();
          const links = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)]
            .map((match) => match[1].trim())
            .filter(Boolean);
          if (links.length) rssLinksCache = links;
        }
      }
      if (rssLinksCache?.length) {
        const current = win.location.href.replace(/\/$/, "");
        const candidates = rssLinksCache.filter((url) => url.replace(/\/$/, "") !== current);
        const pool = candidates.length ? candidates : rssLinksCache;
        const picked = pool[Math.floor(Math.random() * pool.length)];
        const parsed = new URL(picked, win.location.origin);
        win.location.assign(`${parsed.pathname}${parsed.search}${parsed.hash}`);
        return;
      }
    } catch {
      // Fallback below.
    }
    win.location.assign("/blog/");
  };

  const buildCommands = () => {
    const pureEnabled = Boolean(actions.isPureModeEnabled?.());
    const sakuraEnabled = Boolean(actions.isSakuraEnabled?.());
    const lyricsEnabled = actions.isLyricsBarEnabled ? Boolean(actions.isLyricsBarEnabled()) : true;
    return [
      {
        id: "cmd-pure",
        group: "快捷控制",
        title: pureEnabled ? "退出纯净模式" : "开启纯净模式",
        subtitle: "一键关闭/恢复樱花雨与漫画视差动效",
        badge: pureEnabled ? "已开启" : "已关闭",
        keywords: "纯净 低耗能 省电 pure quiet motion",
        run: () => {
          actions.togglePureMode?.();
          close();
        }
      },
      {
        id: "cmd-sakura",
        group: "快捷控制",
        title: sakuraEnabled ? "关闭樱花雨" : "开启樱花雨",
        subtitle: "切换页面飘落的樱花花瓣动画",
        badge: sakuraEnabled ? "开" : "关",
        keywords: "樱花 花瓣 特效 sakura",
        run: () => {
          actions.toggleSakura?.();
          close();
        }
      },
      {
        id: "cmd-music",
        group: "快捷控制",
        title: "播放 / 暂停背景音乐",
        subtitle: "切换右下角黑胶音乐播放状态",
        badge: "♫",
        keywords: "音乐 播放 暂停 bgm music",
        run: () => {
          const toggle = doc.querySelector("[data-music-toggle]");
          if (toggle instanceof HTMLElement) toggle.click();
          close();
        }
      },
      {
        id: "cmd-lyrics",
        group: "快捷控制",
        title: lyricsEnabled ? "隐藏桌面歌词条" : "开启桌面歌词条",
        subtitle: "在页面底部悬浮显示当前播放歌词或曲名",
        badge: lyricsEnabled ? "开" : "关",
        keywords: "歌词 桌面 lrc lyrics",
        run: () => {
          actions.toggleLyricsBar?.();
          close();
        }
      },
      {
        id: "cmd-random",
        group: "快捷控制",
        title: "随机翻一篇笔记",
        subtitle: "从已发布文章里随机抽一篇阅读",
        badge: "手气不错",
        keywords: "随机 漫游 翻页 random post",
        run: () => { void openRandomPost(); }
      },
      {
        id: "cmd-top",
        group: "快捷控制",
        title: "回到页面顶部",
        subtitle: "平滑滚动回当前页面最上方",
        badge: "↑",
        keywords: "顶部 返回 top scroll",
        run: () => {
          close();
          const reduced = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
          win.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        }
      },
      {
        id: "nav-home",
        group: "页面导航",
        title: "首页 · Home",
        subtitle: "返回冬川篝主题首页",
        badge: "/",
        keywords: "首页 home index",
        run: () => navigate("/")
      },
      {
        id: "nav-blog",
        group: "页面导航",
        title: "笔记存档 · Blog",
        subtitle: "浏览全部博客文章与分类时间线",
        badge: "/blog/",
        keywords: "博客 文章 笔记 blog archive",
        run: () => navigate("/blog/")
      },
      {
        id: "nav-projects",
        group: "页面导航",
        title: "项目与笔记 · Works",
        subtitle: "开源项目、CTF 解题笔记与文档",
        badge: "/projects/",
        keywords: "项目 作品 ctf works projects",
        run: () => navigate("/projects/")
      },
      {
        id: "nav-about",
        group: "页面导航",
        title: "关于我 · About",
        subtitle: "个人简介、技术栈与番剧架",
        badge: "/about/",
        keywords: "关于 个人 番剧 about me",
        run: () => navigate("/about/")
      },
      {
        id: "nav-message",
        group: "页面导航",
        title: "给我留言 · Message",
        subtitle: "写一封小纸条留在留言板",
        badge: "/message/",
        keywords: "留言 联系 message guestbook",
        run: () => navigate("/message/")
      }
    ];
  };

  const loadPagefind = async () => {
    if (!pagefindReady) {
      const pending = Promise.resolve().then(importPagefind).then(async (pf) => {
        await pf.options({ excerptLength: 18 });
        return pf;
      });
      pagefindReady = pending;
    }
    const pending = pagefindReady;
    try {
      return await pending;
    } catch (error) {
      if (pagefindReady === pending) pagefindReady = null;
      throw error;
    }
  };

  const updateSelection = () => {
    if (!list) return;
    const buttons = [...list.querySelectorAll("[data-cmd-index]")];
    buttons.forEach((btn, idx) => {
      const selected = idx === activeIndex;
      btn.setAttribute("aria-selected", String(selected));
      if (selected) btn.scrollIntoView({ block: "nearest" });
    });
  };

  const renderEntries = (entries, emptyMessage = "没有找到匹配的笔记或命令。") => {
    renderedEntries = entries;
    activeIndex = 0;
    if (!list) return;
    if (!entries.length) {
      list.innerHTML = `<p class="feliz-cmd-empty">${escapeHtml(emptyMessage)}</p>`;
      return;
    }
    let lastGroup = "";
    list.innerHTML = entries.map((entry, idx) => {
      const groupHtml = entry.group !== lastGroup
        ? `<div class="feliz-cmd-group">${escapeHtml(entry.group)}</div>`
        : "";
      lastGroup = entry.group;
      const subHtml = entry.rawExcerpt ? entry.subtitle : escapeHtml(entry.subtitle || "");
      return `${groupHtml}<button type="button" class="feliz-cmd-item" role="option" data-cmd-index="${idx}" aria-selected="${idx === 0 ? "true" : "false"}">
        <span class="feliz-cmd-item-copy">
          <span class="feliz-cmd-item-title">${escapeHtml(entry.title)}</span>
          <span class="feliz-cmd-item-sub">${subHtml}</span>
        </span>
        ${entry.badge ? `<span class="feliz-cmd-badge">${escapeHtml(entry.badge)}</span>` : ""}
      </button>`;
    }).join("");
  };

  const runQuery = (rawQuery) => {
    const version = ++searchVersion;
    win.clearTimeout(searchTimer);
    const query = rawQuery.trim();
    const lower = query.toLowerCase();
    const commands = buildCommands().filter((cmd) => {
      if (!lower) return true;
      return `${cmd.title} ${cmd.subtitle} ${cmd.keywords}`.toLowerCase().includes(lower);
    });

    if (!query) {
      renderEntries(commands);
      return;
    }

    renderEntries(commands, "正在检索全站笔记...");
    searchTimer = win.setTimeout(async () => {
      if (version !== searchVersion) return;
      try {
        const pagefind = await loadPagefind();
        if (version !== searchVersion) return;
        const result = await pagefind.search(query);
        if (version !== searchVersion) return;
        const top = result.results.slice(0, 6);
        const items = await Promise.all(top.map((match) => match.data()));
        if (version !== searchVersion) return;
        const postEntries = items.map((item, idx) => ({
          id: `pf-${idx}`,
          group: `全站笔记（共 ${result.results.length} 条）`,
          title: item.meta?.title || "Untitled",
          subtitle: item.excerpt || "",
          rawExcerpt: true,
          badge: "文章",
          run: () => navigate(item.url || "/blog/")
        }));
        renderEntries([...postEntries, ...commands], `未找到与「${query}」相关的笔记。`);
      } catch {
        if (version !== searchVersion) return;
        if (!commands.length) {
          renderEntries([{
            id: "fallback-blog-search",
            group: "全站检索",
            title: `前往笔记存档搜索「${query}」`,
            subtitle: "当前预览环境未加载 Pagefind 索引，点击跳转至归档页检索",
            badge: "前往",
            run: () => navigate(`/blog/?q=${encodeURIComponent(query)}`)
          }]);
        }
      }
    }, 180);
  };

  const ensureDialog = () => {
    ensureStyle();
    if (!dialog) {
      dialog = doc.createElement("dialog");
      dialog.className = "feliz-cmd-palette";
      dialog.setAttribute("data-command-palette", "");
      dialog.setAttribute("aria-label", "全站命令与搜索面板");
      dialog.innerHTML = `
        <div class="feliz-cmd-header">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input class="feliz-cmd-input" type="search" placeholder="搜索全站笔记，或输入命令（纯净 / 樱花 / 音乐 / 随机）..." autocomplete="off" aria-label="搜索笔记或命令" />
          <kbd class="feliz-cmd-kbd">Esc</kbd>
        </div>
        <div class="feliz-cmd-list" role="listbox" aria-label="搜索与命令结果"></div>
        <div class="feliz-cmd-footer">
          <span>↑↓ 选择 · Enter 确认 · Esc 关闭</span>
          <span>Ctrl / ⌘ + K</span>
        </div>
      `;
      input = dialog.querySelector(".feliz-cmd-input");
      list = dialog.querySelector(".feliz-cmd-list");

      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) {
          close();
          return;
        }
        const item = event.target instanceof Element ? event.target.closest("[data-cmd-index]") : null;
        if (!item) return;
        const entry = renderedEntries[Number(item.dataset.cmdIndex)];
        entry?.run?.();
      });

      dialog.addEventListener("close", () => {
        win.clearTimeout(searchTimer);
        if (returnFocus instanceof HTMLElement && returnFocus.isConnected) {
          returnFocus.focus({ preventScroll: true });
        }
        returnFocus = null;
      });

      input?.addEventListener("input", () => runQuery(input.value));
      input?.addEventListener("keydown", (event) => {
        if (!renderedEntries.length) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          activeIndex = (activeIndex + 1) % renderedEntries.length;
          updateSelection();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          activeIndex = (activeIndex - 1 + renderedEntries.length) % renderedEntries.length;
          updateSelection();
        } else if (event.key === "Enter") {
          event.preventDefault();
          renderedEntries[activeIndex]?.run?.();
        }
      });
    }
    if (!dialog.isConnected) doc.body?.appendChild(dialog);
  };

  const open = () => {
    ensureDialog();
    if (!dialog) return;
    if (dialog.open) {
      input?.focus();
      input?.select();
      return;
    }
    returnFocus = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    if (input) input.value = "";
    runQuery("");
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    input?.focus();
  };

  const close = () => {
    if (!dialog) return;
    if (dialog.open && typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  };

  return { open, close, isOpen: () => Boolean(dialog?.open) };
}
