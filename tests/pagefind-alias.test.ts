import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import test from "node:test";

const layout = new URL("../src/themes/fuyukawa-kagari/layouts/ArticleLayout.astro", import.meta.url);
const dist = new URL("../dist/", import.meta.url);
const entry = new URL("pagefind/pagefind-entry.json", dist);
const blogDirectory = new URL("blog/", dist);
const redirectsFile = new URL("../public/_redirects", import.meta.url);
const builtIndexIsCurrent = existsSync(entry)
  && existsSync(blogDirectory)
  && statSync(entry).mtimeMs >= statSync(layout).mtimeMs;

test("legacy /themes/fuyukawa-kagari paths redirect via Cloudflare Pages _redirects without intercepting theme assets", () => {
  const redirects = readFileSync(redirectsFile, "utf8");
  assert.match(redirects, /^\/themes\/fuyukawa-kagari\s+\/\s+301$/m);
  assert.match(redirects, /^\/themes\/fuyukawa-kagari\/\s+\/\s+301$/m);
  assert.match(redirects, /^\/themes\/fuyukawa-kagari\/blog\/\*\s+\/blog\/:splat\s+301$/m);
  assert.doesNotMatch(
    redirects,
    /^\/themes\/fuyukawa-kagari\/\*\s+/m,
    "a broad wildcard under /themes/fuyukawa-kagari/* would redirect /assets/* and /music/* on Cloudflare Pages"
  );
  assert.equal(existsSync(new URL("../src/pages/themes/fuyukawa-kagari", import.meta.url)), false);
});

test("built Pagefind indexes canonical articles without legacy theme aliases", {
  skip: builtIndexIsCurrent ? false : "run npm run build before checking the generated index"
}, () => {
  assert.equal(
    existsSync(new URL("themes/fuyukawa-kagari/blog/", dist)),
    false,
    "legacy theme routes should be 301 redirects rather than duplicate built HTML"
  );

  const fragmentsDirectory = new URL("pagefind/fragment/", dist);
  const fragments = readdirSync(fragmentsDirectory)
    .filter((name) => name.endsWith(".pf_fragment"))
    .map((name) => {
      const compressed = readFileSync(new URL(name, fragmentsDirectory));
      const decoded = gunzipSync(compressed).toString();
      return JSON.parse(decoded.slice(decoded.indexOf("{")));
    });
  const indexedUrls = new Set(fragments.map((fragment) => fragment.url));
  const pageCount = JSON.parse(readFileSync(entry, "utf8")).languages.zh.page_count;
  const articleSlugs = readdirSync(blogDirectory, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .filter((slug) => {
      const html = readFileSync(new URL(`blog/${slug}/index.html`, dist), "utf8");
      return /<article\b[^>]*\bdata-pagefind-body(?:\s|>|=)/.test(html);
    });

  assert.ok(articleSlugs.length > 0, "expected generated canonical article pages");
  assert.equal(fragments.length, pageCount);
  assert.equal(indexedUrls.size, pageCount);

  for (const slug of articleSlugs) {
    const primaryUrl = `/blog/${slug}/`;
    assert.ok(indexedUrls.has(primaryUrl), `${primaryUrl} must remain searchable`);
  }

  const knownPrimary = fragments.find((fragment) => fragment.url === "/blog/risc-v-xv6-learning-notes/");
  assert.ok(knownPrimary, "known RISC-V article must remain in the generated index");
  assert.match(knownPrimary.meta.title, /RISC-V/);
  assert.equal(
    [...indexedUrls].filter((url) => url.startsWith("/themes/")).length,
    0,
    "legacy theme prefixes must not appear in search results"
  );
});
