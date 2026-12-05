import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const readSource = (relativePath: string) => readFileSync(
  fileURLToPath(new URL(`../${relativePath}`, import.meta.url)),
  "utf8"
);

const layoutSource = readSource("src/themes/fuyukawa-kagari/layouts/BaseLayout.astro");
const musicPlayerSource = readSource("src/themes/fuyukawa-kagari/lib/music-player.mjs");
const layoutRuntimeSource = readSource("src/themes/fuyukawa-kagari/lib/layout-runtime.mjs");
const homeSource = readSource("src/themes/fuyukawa-kagari/pages/HomePage.astro");
const homeRuntimeSource = readSource("src/themes/fuyukawa-kagari/lib/home-runtime.ts");
const refreshStyles = readSource("src/themes/fuyukawa-kagari/styles/core.css");
const layeredHeroSource = readSource("src/themes/fuyukawa-kagari/components/LayeredHero.astro");

test("Fuyukawa has no Live2D widget or external loader and retains the music dock", () => {
  assert.doesNotMatch(layoutSource, /live.?2d|waifu|initWidget|cubismcore/i);
  assert.match(layoutSource, /class="toy-widget music-widget"/);
  assert.match(layoutSource, /tabler:player-play/);
});

test("homepage local signal uses only the date and time", () => {
  assert.doesNotMatch(homeSource, /本地时间/);
  assert.match(homeSource, /data-home-date/);
  assert.match(homeSource, /data-home-time/);
  assert.match(homeRuntimeSource, /const homeDateFormatter = new Intl\.DateTimeFormat/);
  assert.match(homeRuntimeSource, /const homeTimeFormatter = new Intl\.DateTimeFormat/);
  assert.doesNotMatch(homeSource, /data-home-weather|api\.open-meteo\.com|ipwho\.is|apis\.map\.qq\.com/);
});

test("static homepage and widget markup starts with useful defaults before JavaScript", () => {
  const manifest = JSON.parse(readSource("public/themes/fuyukawa-kagari/music/manifest.json")) as { title: string }[];
  assert.match(homeSource, /const initialHomeDate = new Intl\.DateTimeFormat\("zh-CN"/);
  assert.match(homeSource, /const initialHomeTime = new Intl\.DateTimeFormat\("zh-CN"/);
  assert.match(homeSource, /data-home-date>\{initialHomeDate\}/);
  assert.match(homeSource, /data-home-time>\{initialHomeTime\}/);
  assert.match(layoutSource, /formatInitialElapsed\(voyagerOneStart, "minute"\)/);
  assert.match(layoutSource, /formatInitialElapsed\(voyagerTwoStart, "minute"\)/);
  assert.match(layoutSource, /formatInitialElapsed\(contractStart, "days"\)/);
  assert.ok(layoutSource.includes(`<p class="music-track">${manifest[0].title}</p>`));
  assert.match(layoutSource, /data-music-status>已暂停/);
  assert.match(layoutSource, /data-music-note>点击播放即可聆听/);
  assert.doesNotMatch(homeSource, /---- 年|--:--:--/);
  assert.doesNotMatch(layoutSource, /计算中\.\.\.|待播放|lofi sakura loop|打开音乐工具时读取歌单/);
});

test("homepage prioritizes the comic hero scene and defers the below-fold background", () => {
  assert.match(layoutSource, /href=\{kagariAssets\.mobileHeroManga\}[\s\S]*?media="\(max-width: 760px\) and \(orientation: portrait\) and \(max-aspect-ratio: 3\/5\)"/);
  assert.match(layoutSource, /href=\{heroCharacter\.src\}[\s\S]*?media="\(min-width: 761px\)"/);
  assert.match(layoutSource, /href=\{heroManga\.src\}[\s\S]*?media="\(min-width: 761px\)"/);
  assert.doesNotMatch(layoutSource, /mobileHeroWallpaper|hero-wallpaper-mobile\.webp/);
  assert.doesNotMatch(refreshStyles, /hero-wallpaper(?:-mobile)?\.webp|fuyukawa-kagari-bg\.webp/);
  assert.match(homeSource, /class="home-content-bg__image"[^>]*src=\{kagariAssets\.pageBackground\}[^>]*loading="lazy"[^>]*decoding="async"[^>]*fetchpriority="low"/);
});

test("mobile homepage cards use separate grid rows in a right-top to left-bottom diagonal", () => {
  const breakpoint = refreshStyles.indexOf("@media (max-width: 760px)");
  const selector = "body[data-fuyukawa] .home-signal-card,\n  body[data-fuyukawa] .home-welcome-bubble";
  const ruleStart = refreshStyles.indexOf(selector, breakpoint);
  const ruleEnd = refreshStyles.indexOf("}", ruleStart);
  const mobileRules = refreshStyles.slice(breakpoint);
  const mobileCardRule = refreshStyles.slice(ruleStart, ruleEnd + 1);

  assert.ok(breakpoint >= 0, "mobile breakpoint should exist");
  assert.ok(ruleStart > breakpoint, "card flow reset should be inside the mobile breakpoint");
  assert.match(mobileCardRule, /position:\s*static/);
  assert.match(mobileCardRule, /inset:\s*auto/);
  assert.match(mobileCardRule, /transform:\s*none/);
  assert.match(mobileRules, /body\[data-fuyukawa\] \.home-signal-card \{ justify-self: end; \}/);
  assert.match(mobileRules, /body\[data-fuyukawa\] \.home-welcome-bubble \{ justify-self: start; \}/);
  assert.match(mobileRules, /body\[data-fuyukawa\] \.home-signal-card \{ margin-top: clamp\(36px, 6vh, 52px\); \}/);
  assert.match(mobileRules, /@media \(max-width: 760px\) and \(orientation: portrait\) \{\s*body\[data-fuyukawa\] \.home-welcome-bubble \{ transform: translateY\(clamp\(96px, 16vh, 144px\)\); \}/);
});

test("portrait mobile hero uses its own manga crop while desktop keeps the original asset", () => {
  const mobileHeroManga = statSync(fileURLToPath(new URL(
    "../public/themes/fuyukawa-kagari/assets/manga/hero-manga-mobile.webp",
    import.meta.url
  ))).size;
  const desktopHeroManga = statSync(fileURLToPath(new URL(
    "../public/themes/fuyukawa-kagari/assets/manga/hero-manga.webp",
    import.meta.url
  ))).size;

  assert.match(layeredHeroSource, /<source\s+srcset=\{kagariAssets\.mobileHeroManga\}\s+media="\(max-width: 760px\) and \(orientation: portrait\) and \(max-aspect-ratio: 3\/5\)"/);
  assert.match(layeredHeroSource, /<img \{\.\.\.mangaArt\("hero-manga"\)\} class="manga-scene-back" data-manga-back/);
  assert.match(layoutSource, /href=\{kagariAssets\.mobileHeroManga\}[\s\S]*?media="\(max-width: 760px\) and \(orientation: portrait\) and \(max-aspect-ratio: 3\/5\)"/);
  assert.match(layoutSource, /href=\{heroManga\.src\}[\s\S]*?media="\(min-width: 761px\)"/);
  assert.match(refreshStyles, /background-image:\s*url\(["']?\/themes\/fuyukawa-kagari\/assets\/manga\/hero-character\.webp(?:\?v=\w+)?["']?\),\s*url\(["']?\/themes\/fuyukawa-kagari\/assets\/manga\/hero-manga\.webp(?:\?v=\w+)?["']?\)/);
  assert.ok(mobileHeroManga < desktopHeroManga * 0.45, `mobile manga hero (${mobileHeroManga}) should be at least 55% smaller than desktop hero (${desktopHeroManga})`);
});

test("Fuyukawa pauses the second-by-second clock while hidden", () => {
  assert.match(homeRuntimeSource, /const scheduleHomeClock =/);
  assert.match(homeRuntimeSource, /document\.visibilityState !== "visible"/);
  assert.match(homeRuntimeSource, /document\.addEventListener\("visibilitychange", handleClockVisibility\)/);
  assert.doesNotMatch(homeRuntimeSource, /setInterval\(updateHomeClock, 1000\)/);
});

test("music manifest and audio source are deferred until music-player intent", () => {
  const initStart = musicPlayerSource.indexOf("const initMusicPlayer =");
  const initEnd = musicPlayerSource.indexOf("const ensureCurrentTrackSource =", initStart);
  assert.ok(initStart >= 0 && initEnd > initStart);
  assert.match(musicPlayerSource, /audio\.preload = "none"/);
  assert.match(musicPlayerSource, /const musicProgressPersistInterval = 5000/);
  assert.match(musicPlayerSource, /audio\.addEventListener\("timeupdate", \(\) => \{\s*updateMusicProgressUi\(\);\s*saveMusicProgress\(\);/);
  assert.doesNotMatch(musicPlayerSource.slice(initStart, initEnd), /audio\.load\(|loadMusicTrack\(/);
  assert.match(musicPlayerSource, /const playersByDocument = new WeakMap\(\)/);
  assert.match(musicPlayerSource, /player = createRadioPlayer\(documentRef, windowRef\)/);
  assert.match(musicPlayerSource, /documentRef\.addEventListener\("astro:page-load", \(\) => player\.bind\(\)\)/);
  assert.match(musicPlayerSource, /if \(pinned\) void player\?\.init\(\)/);
  assert.doesNotMatch(musicPlayerSource, /window\.__yuimiRadio/);

  assert.match(layoutSource, /import \{ installLayoutRuntime \} from "\.\.\/lib\/layout-runtime\.mjs"/);
  assert.match(layoutSource, /installLayoutRuntime\(\{ endpoint:/);
  assert.doesNotMatch(layoutSource, /initMusicPlayer|installContextMenu|window\.__yuimiRadio/);
  assert.match(layoutRuntimeSource, /export function installContextMenu\(/);
  assert.match(layoutRuntimeSource, /installContextMenu\(\{ documentRef, windowRef, musicPlayer, debugSakura \}\)/);
  assert.match(layoutRuntimeSource, /const musicPlayer = installMusicPlayer\(documentRef, windowRef\)/);
});
