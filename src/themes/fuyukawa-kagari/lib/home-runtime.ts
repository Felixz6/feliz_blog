interface HomeMountRecord {
  stage: Element;
  cleanup: () => void;
}

export interface HomeRuntimeOptions {
  document?: Document;
  window?: Window & typeof globalThis;
  now?: () => Date;
}

export interface TimeGreeting {
  title: string;
  line: string;
  isLateNight: boolean;
}

export function getTimeGreeting(hour: number): TimeGreeting {
  if (hour >= 5 && hour < 9) {
    return {
      title: "早安，新的一天～",
      line: "趁着晨光清透，记录今天想写下的第一行字吧。",
      isLateNight: false
    };
  }
  if (hour >= 9 && hour < 12) {
    return {
      title: "上午好，状态正好～",
      line: "泡一杯热茶，慢慢折腾手头喜欢的事。",
      isLateNight: false
    };
  }
  if (hour >= 12 && hour < 14) {
    return {
      title: "午安，记得好好吃饭～",
      line: "短暂歇一口气，下午继续带着灵感出发。",
      isLateNight: false
    };
  }
  if (hour >= 14 && hour < 18) {
    return {
      title: "午后好，微风刚好～",
      line: "喜欢的故事、偶然的灵感，还有今天想分享的小事。",
      isLateNight: false
    };
  }
  if (hour >= 18 && hour < 23) {
    return {
      title: "晚上好，欢迎回来～",
      line: "这一天的尾声，适合安静翻几页手账。",
      isLateNight: false
    };
  }
  return {
    title: "夜深啦，还没睡吗？",
    line: "屏幕亮度调低一点，早点休息哦。",
    isLateNight: true
  };
}

export function computeDayProgress(date: Date): number {
  const totalSeconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
  return Math.min(100, Math.max(0, (totalSeconds / 86400) * 100));
}

// Repeated mounts reuse this page's clock; the page owns Astro lifecycle wiring.
const mounts = new WeakMap<Document, HomeMountRecord>();

/** Mount the homepage clock without Canvas or animation dependencies. */
export function mountHomeRuntime({
  document = globalThis.document,
  window = globalThis.window,
  now = () => new Date()
}: HomeRuntimeOptions = {}): () => void {
  const stage = document.querySelector("[data-home-clock]");
  const previous = mounts.get(document);
  if (stage && previous?.stage === stage) return previous.cleanup;
  previous?.cleanup();
  if (!stage) return () => {};

  const dateTarget = document.querySelector("[data-home-date]");
  const timeTarget = document.querySelector("[data-home-time]");
  const nightBadge = document.querySelector("[data-home-night-badge]") as HTMLElement | null;
  const progressText = document.querySelector("[data-home-day-progress-text]");
  const progressFill = document.querySelector("[data-home-day-progress-fill]") as HTMLElement | null;
  const greetingTitle = document.querySelector("[data-home-greeting-title]");
  const greetingLine = document.querySelector("[data-home-greeting-line]");
  if (!dateTarget && !timeTarget) return () => {};
  let disposed = false;
  const homeDateFormatter = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long"
  });
  const homeTimeFormatter = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });

  const updateHomeClock = () => {
    const currentDate = now();
    if (dateTarget) dateTarget.textContent = homeDateFormatter.format(currentDate);
    if (timeTarget) timeTarget.textContent = homeTimeFormatter.format(currentDate);
    const greeting = getTimeGreeting(currentDate.getHours());
    if (greetingTitle) greetingTitle.textContent = greeting.title;
    if (greetingLine) greetingLine.textContent = greeting.line;
    if (nightBadge) nightBadge.hidden = !greeting.isLateNight;
    const progress = computeDayProgress(currentDate);
    if (progressText) progressText.textContent = `${progress.toFixed(1)}%`;
    if (progressFill) progressFill.style.width = `${progress.toFixed(2)}%`;
  };
  let clockTimer: ReturnType<typeof setTimeout> | number = 0;
  const scheduleHomeClock = () => {
    if (disposed) return;
    if (clockTimer) window.clearTimeout(clockTimer);
    clockTimer = 0;
    if (document.visibilityState !== "visible") return;
    updateHomeClock();
    clockTimer = window.setTimeout(scheduleHomeClock, 1000);
  };
  const handleClockVisibility = () => scheduleHomeClock();
  scheduleHomeClock();
  document.addEventListener("visibilitychange", handleClockVisibility);

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (clockTimer) window.clearTimeout(clockTimer);
    document.removeEventListener("visibilitychange", handleClockVisibility);
    if (mounts.get(document)?.cleanup === cleanup) mounts.delete(document);
  };
  mounts.set(document, { stage, cleanup });
  return cleanup;
}
