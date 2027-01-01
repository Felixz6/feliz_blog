const LYRICS_BAR_KEY = "feliz-lyrics-bar-v1";

/**
 * Parse standard LRC text (`[mm:ss.xx] line`) into time-sorted entries.
 * Supports multiple timestamps per line.
 */
export function parseLrc(raw) {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const entries = [];
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const rawLine of raw.split(/\r?\n/)) {
    const timestamps = [];
    let match;
    tagRegex.lastIndex = 0;
    while ((match = tagRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] ? Number(match[3].padEnd(3, "0")) / 1000 : 0;
      timestamps.push(minutes * 60 + seconds + fraction);
    }
    if (!timestamps.length) continue;
    const text = rawLine.replace(tagRegex, "").trim();
    if (!text) continue;
    for (const time of timestamps) {
      entries.push({ time, text });
    }
  }
  return entries.sort((a, b) => a.time - b.time);
}

/** Return the active lyric text for a given playback time in seconds. */
export function getActiveLyricLine(lines, currentTime) {
  if (!Array.isArray(lines) || !lines.length) return "";
  const time = Number.isFinite(currentTime) ? currentTime : 0;
  let active = lines[0].text;
  for (let i = 0; i < lines.length; i += 1) {
    if (time >= lines[i].time) active = lines[i].text;
    else break;
  }
  return active;
}

/** Mount the floating single-line lyrics bar synced to `feliz:music-state`. */
export function installLyricsBar(documentRef = document, windowRef = window) {
  const doc = documentRef;
  const win = windowRef;

  const readEnabled = () => {
    try {
      return win.localStorage?.getItem(LYRICS_BAR_KEY) !== "0";
    } catch {
      return true;
    }
  };
  const writeEnabled = (enabled) => {
    try {
      win.localStorage?.setItem(LYRICS_BAR_KEY, enabled ? "1" : "0");
    } catch {
      // Ignore storage errors.
    }
  };

  let enabled = readEnabled();
  let lastState = { playing: false, title: "", currentTime: 0, lrc: "" };
  let cachedRawLrc = "";
  let cachedLines = [];

  const render = () => {
    const bar = doc.querySelector("[data-lyrics-bar]");
    const textNode = doc.querySelector("[data-lyrics-text]");
    if (!bar || !textNode) return;
    if (!enabled || !lastState.playing) {
      bar.hidden = true;
      return;
    }
    if (lastState.lrc !== cachedRawLrc) {
      cachedRawLrc = lastState.lrc || "";
      cachedLines = parseLrc(cachedRawLrc);
    }
    const line = cachedLines.length
      ? getActiveLyricLine(cachedLines, lastState.currentTime)
      : (lastState.title || "正在播放");
    textNode.textContent = line;
    bar.hidden = !line;
  };

  const setEnabled = (next) => {
    enabled = Boolean(next);
    writeEnabled(enabled);
    render();
  };

  win.addEventListener("feliz:music-state", (event) => {
    const detail = event?.detail;
    if (!detail) return;
    lastState = {
      playing: Boolean(detail.playing),
      title: detail.title ?? "",
      currentTime: Number(detail.currentTime) || 0,
      lrc: detail.lrc ?? ""
    };
    render();
  });

  doc.addEventListener("click", (event) => {
    const closeBtn = event.target instanceof Element ? event.target.closest("[data-lyrics-close]") : null;
    if (!closeBtn) return;
    setEnabled(false);
  });

  doc.addEventListener("astro:page-load", render);
  doc.addEventListener("astro:after-swap", render);
  render();

  return {
    isEnabled: () => enabled,
    setEnabled,
    toggle: () => setEnabled(!enabled)
  };
}
