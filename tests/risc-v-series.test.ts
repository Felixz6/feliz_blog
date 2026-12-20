import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const blogDir = new URL("../src/content/blog/", import.meta.url);
const notesDir = new URL("../src/content/risc-v-notes/", import.meta.url);
const coverPath = new URL("../public/blog-covers/cover-11.webp", import.meta.url);
const chapters = [
  "cs61c-01-data-representation-and-floating-point",
  "cs61c-02-riscv-isa-encoding-and-call",
  "cs61c-03-digital-logic-and-single-cycle-cpu",
  "cs61c-04-pipelining-hazards-and-parallelism",
  "cs61c-05-caches-and-virtual-memory"
];
const readPost = (slug: string) => readFileSync(new URL(`${slug}.md`, blogDir), "utf8");
const readNote = (slug: string) => readFileSync(new URL(`${slug}.md`, notesDir), "utf8");

test("Blog archive exposes one RISC-V / CS61C series entrance while all 5 chapters use the selected cover", () => {
  assert.equal(existsSync(coverPath), true);
  assert.deepEqual(
    readdirSync(blogDir).filter((name) => name.startsWith("risc-v-")).sort(),
    ["risc-v-xv6-learning-notes.md"]
  );
  assert.deepEqual(
    readdirSync(notesDir).filter((name) => name.endsWith(".md")).sort(),
    chapters.map((slug) => `${slug}.md`)
  );
  const index = readPost("risc-v-xv6-learning-notes");
  assert.match(index, /title: "RISC-V 与计算机组成核心复习笔记（CS 61C）"/);
  assert.match(index, /cover: "\/blog-covers\/cover-11\.webp"/);
  for (const slug of chapters) {
    assert.match(index, new RegExp(`/risc-v-notes/${slug}/`));
    const chapter = readNote(slug);
    assert.match(chapter, new RegExp(`slug: ${slug}`));
    assert.match(chapter, /cover: "\/blog-covers\/cover-11\.webp"/);
    assert.match(chapter, /category: "tech"/);
    assert.match(chapter, /## /);
    assert.doesNotMatch(chapter, /\]\([^)]*\.md(?:#[^)]*)?\)/);
    assert.doesNotMatch(chapter, /\.\.\/course-notes\//);
    assert.doesNotMatch(chapter, /\$\$[ \t]*\\begin\{|\\end\{[^}]*\}[ \t]*\$\$/);
  }
});

test("chapter routes render the separate collection and return readers to the series choices", () => {
  const route = readFileSync(new URL("../src/pages/risc-v-notes/[slug].astro", import.meta.url), "utf8");
  const contentSchema = readFileSync(new URL("../src/content.config.ts", import.meta.url), "utf8");
  const articlePage = readFileSync(new URL("../src/themes/fuyukawa-kagari/pages/ArticlePage.astro", import.meta.url), "utf8");
  const articleLayout = readFileSync(new URL("../src/themes/fuyukawa-kagari/layouts/ArticleLayout.astro", import.meta.url), "utf8");
  const astroConfig = readFileSync(new URL("../astro.config.mjs", import.meta.url), "utf8");
  assert.match(contentSchema, /riscVNotes = defineCollection/);
  assert.match(route, /getCollection\("riscVNotes"\)/);
  assert.match(route, /archiveHref="\/blog\/risc-v-xv6-learning-notes\/"/);
  assert.match(route, /archiveLabel="回到学习目录"/);
  assert.match(articlePage, /archiveHref/);
  assert.match(articleLayout, /href=\{returnHref\}/);
  assert.match(articleLayout, /katex\/dist\/katex\.min\.css/);
  assert.match(astroConfig, /remarkMath/);
  assert.match(astroConfig, /rehypeKatex/);
});
