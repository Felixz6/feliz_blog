export interface RssItem {
  title: string;
  description: string;
  path: string;
  pubDate: Date;
  categories?: string[];
}

export interface RssFeedOptions {
  title: string;
  description: string;
  siteUrl: URL | string;
  feedPath?: string;
  language?: string;
  items: RssItem[];
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderRssFeed(options: RssFeedOptions): string {
  const siteRoot = new URL("/", options.siteUrl);
  const feedUrl = new URL(options.feedPath ?? "/rss.xml", siteRoot).toString();
  const language = options.language ?? "zh-CN";
  const lastBuildDate = options.items.reduce<Date | null>(
    (latest, item) => (!latest || item.pubDate > latest ? item.pubDate : latest),
    null
  );

  const itemsXml = options.items
    .map((item) => {
      const link = new URL(item.path, siteRoot).toString();
      const categories = Array.from(new Set((item.categories ?? []).map((entry) => entry.trim()).filter(Boolean)));
      const categoryLines = categories.map((category) => `      <category>${escapeXml(category)}</category>`).join("\n");
      return [
        "    <item>",
        `      <title>${escapeXml(item.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <description>${escapeXml(item.description)}</description>`,
        `      <pubDate>${item.pubDate.toUTCString()}</pubDate>`,
        ...(categoryLines ? [categoryLines] : []),
        "    </item>"
      ].join("\n");
    })
    .join("\n");

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/rss.xsl"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(options.title)}</title>`,
    `    <link>${escapeXml(siteRoot.toString())}</link>`,
    `    <description>${escapeXml(options.description)}</description>`,
    `    <language>${escapeXml(language)}</language>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    ...(lastBuildDate ? [`    <lastBuildDate>${lastBuildDate.toUTCString()}</lastBuildDate>`] : []),
    ...(itemsXml ? [itemsXml] : []),
    "  </channel>",
    "</rss>",
    ""
  ];

  return lines.join("\n");
}
