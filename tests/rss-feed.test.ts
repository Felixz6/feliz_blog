import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderRssFeed } from "../src/core/rss.ts";

test("renderRssFeed outputs valid RSS 2.0 with escaped XML and encoded non-ASCII slugs", () => {
  const xml = renderRssFeed({
    title: "Feliz Lab & Notes",
    description: "Web <Security> & \"CTF\"",
    siteUrl: "https://felizx.com",
    items: [
      {
        title: "WHUCTF 2026 <新生赛> & WP",
        description: "包含 '单引号' 与 <script> 标签",
        path: "/blog/WHUCTF2026新生赛WP/",
        pubDate: new Date("2026-04-01T08:00:00Z"),
        categories: ["技术开发", "CTF", "CTF"]
      },
      {
        title: "Earlier Post",
        description: "Older entry",
        path: "/blog/earlier/",
        pubDate: new Date("2026-03-01T00:00:00Z")
      }
    ]
  });

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(xml, /<\?xml-stylesheet type="text\/xsl" href="\/rss\.xsl"\?>/);
  assert.match(xml, /<title>Feliz Lab &amp; Notes<\/title>/);
  assert.match(xml, /<description>Web &lt;Security&gt; &amp; &quot;CTF&quot;<\/description>/);
  assert.match(xml, /<atom:link href="https:\/\/felizx\.com\/rss\.xml" rel="self" type="application\/rss\+xml" \/>/);
  assert.match(xml, /<lastBuildDate>Wed, 01 Apr 2026 08:00:00 GMT<\/lastBuildDate>/);
  assert.match(xml, /<link>https:\/\/felizx\.com\/blog\/WHUCTF2026%E6%96%B0%E7%94%9F%E8%B5%9BWP\/<\/link>/);
  assert.match(xml, /<guid isPermaLink="true">https:\/\/felizx\.com\/blog\/WHUCTF2026%E6%96%B0%E7%94%9F%E8%B5%9BWP\/<\/guid>/);
  assert.match(xml, /<description>包含 &apos;单引号&apos; 与 &lt;script&gt; 标签<\/description>/);
  assert.equal((xml.match(/<category>CTF<\/category>/g) ?? []).length, 1, "duplicate categories are deduplicated");
});

test("BaseLayout advertises the RSS feed in document head", async () => {
  const layout = await readFile(new URL("../src/themes/fuyukawa-kagari/layouts/BaseLayout.astro", import.meta.url), "utf8");
  assert.match(layout, /<link rel="alternate" type="application\/rss\+xml"[^>]+rss\.xml/);
  const xsl = await readFile(new URL("../public/rss.xsl", import.meta.url), "utf8");
  assert.match(xsl, /<xsl:stylesheet version="1\.0"/);
});
