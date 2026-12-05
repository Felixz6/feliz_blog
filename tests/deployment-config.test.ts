import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const readSource = (relativePath: string) => readFileSync(
  fileURLToPath(new URL(`../${relativePath}`, import.meta.url)),
  "utf8"
).replace(/\r\n/g, "\n");

test("production domain, canonical origin, sitemap, and documented Cloudflare Pages host agree", () => {
  const astroConfig = readSource("astro.config.mjs");
  const robots = readSource("public/robots.txt");
  const readme = readSource("README.md");

  assert.match(astroConfig, /site: "https:\/\/felizx\.com"/);
  assert.match(robots, /^Sitemap: https:\/\/felizx\.com\/sitemap-index\.xml$/m);
  for (const fact of ["www.felizx.com", "feliz-blog", "https://felizx.com/", "npm run verify", "`dist/`"]) {
    assert.ok(readme.includes(fact), `README should mention ${fact}`);
  }
});

test("legacy Vercel integrations and obsolete deployment configs are absent", () => {
  const packageJson = JSON.parse(readSource("package.json"));
  const baseLayout = readSource("src/themes/fuyukawa-kagari/layouts/BaseLayout.astro");

  assert.equal(packageJson.dependencies["@vercel/analytics"], undefined);
  assert.equal(packageJson.dependencies["@vercel/speed-insights"], undefined);
  assert.doesNotMatch(baseLayout, /@vercel\/(?:analytics|speed-insights)/);
  assert.equal(existsSync(new URL("../.github/workflows/deploy.yml", import.meta.url)), false);
  assert.equal(existsSync(new URL("../edgeone.json", import.meta.url)), false);
  assert.equal(existsSync(new URL("../vercel.json", import.meta.url)), false);
});

test("Cloudflare Pages keeps HTML revalidatable and transformable for edge compression", () => {
  const headers = readSource("public/_headers");

  assert.match(headers, /^# Keep pages revalidatable and allow Cloudflare to compress text responses\.\n\/\*\n  Cache-Control: public, max-age=0, must-revalidate$/m);
  assert.doesNotMatch(headers, /^\s+Cache-Control:.*\bno-transform\b/m);
});

test("long-lived caching remains for Astro bundles, generic WebP, and static fonts", () => {
  const headers = readSource("public/_headers");
  const expectedCacheGroups = [
    "/_astro/*",
    "/*.webp",
    "/*.woff2"
  ];

  for (const group of expectedCacheGroups) {
    const escapedGroup = group.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      headers,
      new RegExp(`^${escapedGroup}\\n  ! Cache-Control\\n  Cache-Control: public, max-age=31536000, immutable$`, "m"),
      `${group} should keep the one-year immutable cache policy`
    );
  }
});

test("fixed-name Fuyukawa theme assets revalidate after the generic WebP cache rule", () => {
  const headers = readSource("public/_headers");
  const themeRule = headers.match(/^\/themes\/fuyukawa-kagari\/assets\/\*\n((?:[ \t].*\n?)+)/m);

  assert.ok(themeRule, "the fixed-name theme asset rule should exist");
  assert.match(themeRule[1], /^  ! Cache-Control$/m);
  assert.match(themeRule[1], /^  Cache-Control: public, max-age=0, must-revalidate$/m);
  assert.ok(headers.indexOf("/themes/fuyukawa-kagari/assets/*") > headers.indexOf("/*.webp"),
    "the specific theme rule must follow the greedy generic WebP rule");
});

test("Cloudflare Pages emits baseline HTTP security headers", () => {
  const headers = readSource("public/_headers");
  const rootRule = headers.match(/^\/\*\n((?:[ \t].*\n?)+)/m);

  assert.ok(rootRule, "root header rule should exist");
  assert.match(rootRule[1], /^  X-Content-Type-Options: nosniff$/m);
  assert.match(rootRule[1], /^  Referrer-Policy: strict-origin-when-cross-origin$/m);
  assert.match(rootRule[1], /^  X-Frame-Options: DENY$/m);
  assert.match(rootRule[1], /^  Permissions-Policy: camera=\(\), microphone=\(\), geolocation=\(\)$/m);
});

test("GitHub Actions CI runs npm run verify on push and pull_request to main", () => {
  const workflow = readSource(".github/workflows/verify.yml");
  assert.match(workflow, /branches:\s*\n\s*- main/);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /contents: read/);
  assert.match(workflow, /node-version-file:\s*'\.nvmrc'/);
  assert.match(workflow, /run: npm ci/);
  assert.match(workflow, /run: npm run verify/);
});
