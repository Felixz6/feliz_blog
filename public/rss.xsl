<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html lang="zh-CN">
      <head>
        <meta charset="UTF-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
        <title><xsl:value-of select="/rss/channel/title"/> · RSS 订阅</title>
        <style>
          :root {
            --ink: #31425f;
            --ink-soft: #657491;
            --rose: #d96b8c;
            --sky: #5b9bd5;
            --line: #d7e2ee;
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            min-height: 100vh;
            color: var(--ink);
            background:
              radial-gradient(circle at 16% 8%, rgba(255, 226, 234, 0.72), transparent 280px),
              radial-gradient(circle at 86% 12%, rgba(220, 238, 250, 0.78), transparent 320px),
              linear-gradient(180deg, #fffaf3, #f4f8fc);
            font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
            line-height: 1.7;
          }
          .shell {
            width: min(860px, calc(100% - 32px));
            margin: 48px auto 72px;
          }
          .topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 18px;
            font-size: 0.9rem;
          }
          .back-link {
            color: var(--ink-soft);
            text-decoration: none;
            font-weight: 600;
          }
          .back-link:hover { color: var(--rose); }
          .card {
            border: 1px solid var(--line);
            border-radius: 16px;
            background: rgba(255, 255, 255, 0.88);
            box-shadow: 0 18px 42px rgba(49, 66, 95, 0.08);
            overflow: hidden;
          }
          .hero {
            padding: 28px 32px 24px;
            border-bottom: 1px dashed var(--line);
            background: linear-gradient(135deg, rgba(255, 245, 248, 0.76), rgba(242, 248, 255, 0.76));
          }
          .kicker {
            margin: 0 0 6px;
            font-size: 0.76rem;
            font-weight: 700;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: var(--rose);
          }
          h1 {
            margin: 0 0 8px;
            font-size: clamp(1.5rem, 3vw, 2rem);
            line-height: 1.25;
          }
          .desc {
            margin: 0 0 16px;
            color: var(--ink-soft);
            font-size: 0.95rem;
          }
          .feed-box {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
            padding: 10px 14px;
            border-radius: 12px;
            border: 1px solid var(--line);
            background: #ffffff;
          }
          .feed-url {
            flex: 1 1 240px;
            font-family: "Cascadia Code", "Fira Code", Consolas, monospace;
            font-size: 0.86rem;
            color: var(--ink);
            word-break: break-all;
          }
          .copy-btn {
            border: 0;
            border-radius: 999px;
            padding: 8px 18px;
            background: var(--rose);
            color: #ffffff;
            font-size: 0.84rem;
            font-weight: 700;
            cursor: pointer;
            transition: transform 160ms ease, opacity 160ms ease;
          }
          .copy-btn:hover { transform: translateY(-1px); opacity: 0.94; }
          .list {
            list-style: none;
            margin: 0;
            padding: 12px 32px 28px;
          }
          .item {
            padding: 20px 0;
            border-bottom: 1px solid rgba(215, 226, 238, 0.72);
          }
          .item:last-child { border-bottom: 0; }
          .item-title {
            margin: 0 0 6px;
            font-size: 1.12rem;
            line-height: 1.4;
          }
          .item-title a {
            color: var(--ink);
            text-decoration: none;
          }
          .item-title a:hover { color: var(--rose); }
          .item-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin-bottom: 8px;
            font-size: 0.78rem;
            color: var(--ink-soft);
          }
          .tag {
            display: inline-block;
            padding: 2px 9px;
            border-radius: 999px;
            border: 1px solid var(--line);
            background: #f8fbff;
            color: var(--ink-soft);
            font-size: 0.74rem;
          }
          .item-desc {
            margin: 0;
            color: var(--ink-soft);
            font-size: 0.92rem;
          }
          @media (max-width: 640px) {
            .hero, .list { padding-inline: 20px; }
          }
        </style>
      </head>
      <body>
        <main class="shell">
          <div class="topbar">
            <a class="back-link">
              <xsl:attribute name="href"><xsl:value-of select="/rss/channel/link"/></xsl:attribute>
              ← 返回 <xsl:value-of select="/rss/channel/title"/>
            </a>
            <span style="color: var(--ink-soft);">RSS 2.0 Feed</span>
          </div>

          <section class="card">
            <header class="hero">
              <p class="kicker">RSS FEED · SUBSCRIPTION</p>
              <h1><xsl:value-of select="/rss/channel/title"/></h1>
              <p class="desc">
                <xsl:value-of select="/rss/channel/description"/>
                <br/>
                复制下方地址到 Follow、Inoreader、Feedly 或 NetNewsWire 等阅读器即可订阅更新。
              </p>
              <div class="feed-box">
                <code class="feed-url" id="rss-url">
                  <xsl:value-of select="/rss/channel/atom:link/@href"/>
                </code>
                <button type="button" class="copy-btn" id="copy-rss-btn">复制订阅链接</button>
              </div>
            </header>

            <ul class="list">
              <xsl:for-each select="/rss/channel/item">
                <li class="item">
                  <h2 class="item-title">
                    <a>
                      <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                      <xsl:value-of select="title"/>
                    </a>
                  </h2>
                  <div class="item-meta">
                    <span><xsl:value-of select="pubDate"/></span>
                    <xsl:for-each select="category">
                      <span class="tag">#<xsl:value-of select="."/></span>
                    </xsl:for-each>
                  </div>
                  <p class="item-desc"><xsl:value-of select="description"/></p>
                </li>
              </xsl:for-each>
            </ul>
          </section>
        </main>
        <script>
          const btn = document.getElementById("copy-rss-btn");
          const url = document.getElementById("rss-url")?.textContent?.trim() || window.location.href;
          if (btn) {
            btn.addEventListener("click", async () => {
              try {
                await navigator.clipboard.writeText(url);
                btn.textContent = "已复制 ✓";
                setTimeout(() => { btn.textContent = "复制订阅链接"; }, 1800);
              } catch {
                btn.textContent = "请手动复制";
              }
            });
          }
        </script>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
