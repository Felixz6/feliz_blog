import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { computeDayProgress, getTimeGreeting } from "../src/themes/fuyukawa-kagari/lib/home-runtime.ts";
import { getActiveLyricLine, parseLrc } from "../src/themes/fuyukawa-kagari/lib/lyrics-bar.mjs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("home time greeting covers all 6 time bands and flags late-night hours", () => {
  assert.equal(getTimeGreeting(6).isLateNight, false);
  assert.match(getTimeGreeting(6).title, /早安/);
  assert.match(getTimeGreeting(10).title, /上午好/);
  assert.match(getTimeGreeting(12).title, /午安/);
  assert.match(getTimeGreeting(15).title, /午后好/);
  assert.match(getTimeGreeting(20).title, /晚上好/);

  for (const hour of [23, 0, 2, 4]) {
    const greeting = getTimeGreeting(hour);
    assert.equal(greeting.isLateNight, true);
    assert.match(greeting.title, /夜深/);
  }
});

test("day progress computes accurate percentage across the day", () => {
  assert.equal(computeDayProgress(new Date(2026, 0, 1, 0, 0, 0)), 0);
  assert.equal(computeDayProgress(new Date(2026, 0, 1, 12, 0, 0)), 50);
  const late = computeDayProgress(new Date(2026, 0, 1, 23, 59, 59));
  assert.ok(late > 99.9 && late <= 100);
});

test("article layout includes reading toolbar controls and lazy runtime wiring", () => {
  const articleLayout = read("../src/themes/fuyukawa-kagari/layouts/ArticleLayout.astro");
  const pagesCss = read("../src/themes/fuyukawa-kagari/styles/pages.css");
  const layoutRuntime = read("../src/themes/fuyukawa-kagari/lib/layout-runtime.mjs");

  assert.match(articleLayout, /data-article-reading-toolbar/);
  assert.match(articleLayout, /data-reading-font="sm"/);
  assert.match(articleLayout, /data-reading-font="md"/);
  assert.match(articleLayout, /data-reading-font="lg"/);
  assert.match(articleLayout, /data-reading-focus-toggle/);
  assert.match(articleLayout, /data-reading-copy-link/);
  assert.match(pagesCss, /html\[data-reading-focus="1"\]/);
  assert.match(layoutRuntime, /article-reading-toolbar\.mjs/);
  const toolbarRuntime = read("../src/themes/fuyukawa-kagari/lib/article-reading-toolbar.mjs");
  assert.match(toolbarRuntime, /target\.closest\("button\[data-reading-font\]"\)/);
});

test("base layout exposes visible pure mode toggle and lazy Ctrl/Cmd+K command palette", () => {
  const baseLayout = read("../src/themes/fuyukawa-kagari/layouts/BaseLayout.astro");
  const layoutRuntime = read("../src/themes/fuyukawa-kagari/lib/layout-runtime.mjs");
  const mangaRuntime = read("../src/themes/fuyukawa-kagari/lib/manga-runtime.mjs");

  assert.match(baseLayout, /data-pure-mode-toggle/);
  assert.match(baseLayout, /data-pure-mode-toast/);
  assert.doesNotMatch(baseLayout, /data-search-trigger/);
  assert.match(layoutRuntime, /command-palette\.mjs/);
  assert.match(layoutRuntime, /feliz-pure-mode-v1/);
  assert.match(layoutRuntime, /feliz:pure-mode-change/);
  assert.match(mangaRuntime, /dataset\.pureMode !== "1"/);
  assert.match(mangaRuntime, /feliz:pure-mode-change/);
});

test("LRC parser handles standard and multi-timestamp lines and selects active lyric", () => {
  const lines = parseLrc("[00:05.50]First line\n[00:12.00][01:02.25]Chorus line\n[00:20.00]Verse two");
  assert.equal(lines.length, 4);
  assert.equal(getActiveLyricLine(lines, 0), "First line");
  assert.equal(getActiveLyricLine(lines, 13), "Chorus line");
  assert.equal(getActiveLyricLine(lines, 25), "Verse two");
  assert.equal(getActiveLyricLine(lines, 63), "Chorus line");
  assert.equal(parseLrc("").length, 0);
});

test("mobile bottom dock, lyrics bar, MemoryAlbum flip controls, and About copy chips are wired", () => {
  const baseLayout = read("../src/themes/fuyukawa-kagari/layouts/BaseLayout.astro");
  const album = read("../src/themes/fuyukawa-kagari/components/MemoryAlbum.astro");
  const about = read("../src/themes/fuyukawa-kagari/pages/AboutPage.astro");
  const musicPlayer = read("../src/themes/fuyukawa-kagari/lib/music-player.mjs");

  assert.match(baseLayout, /data-mobile-bottom-dock/);
  assert.match(baseLayout, /data-mobile-music-btn/);
  assert.match(baseLayout, /data-lyrics-bar/);
  assert.match(musicPlayer, /feliz:music-state/);
  assert.match(album, /data-album-prev/);
  assert.match(album, /data-album-step-next/);
  assert.match(about, /data-copy-chip=/);
});
