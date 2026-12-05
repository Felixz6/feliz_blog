interface WindowEventMap {
  "yuimi:context-menu-request": CustomEvent<{
    clientX: number;
    clientY: number;
    source: string;
  }>;
  "yuimi:music-autoplay-change": CustomEvent<{
    enabled: boolean;
  }>;
  "yuimi:web-vitals": CustomEvent<Record<string, unknown>>;
}

interface Window {
  __yuimiConsoleEasterEggShown?: boolean;
  __yuimiPerformanceProfileCleanup?: (() => void) | null;
  __yuimiThemeLongPressCleanup?: (() => void) | null;
  __yuimiWebVitalsCleanup?: (() => void) | null;
  __yuimiWebVitals?: Record<string, unknown>;
  __yuimiHeroCleanup?: (() => void) | null;
  __yuimiSakuraController?: unknown;
}

interface Document {
  __yuimiArticleImageViewerInstalled?: boolean;
}
