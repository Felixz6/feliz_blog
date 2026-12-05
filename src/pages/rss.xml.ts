import type { APIRoute } from "astro";
import { getPublishedPosts } from "@/core/content/blog";
import { renderRssFeed } from "@/core/rss";
import { categoryLabel, site } from "@/lib/site";

export const GET: APIRoute = async ({ site: configuredSite, url }) => {
  const posts = await getPublishedPosts();
  const xml = renderRssFeed({
    title: site.title,
    description: site.description,
    siteUrl: configuredSite ?? url,
    items: posts.map((post) => {
      const slug = post.data.slug ?? post.id;
      const category = categoryLabel[post.data.category] ?? post.data.category;
      return {
        title: post.data.title,
        description: post.data.description,
        path: `/blog/${slug}/`,
        pubDate: post.data.pubDate,
        categories: [category, ...post.data.tags]
      };
    })
  });

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8"
    }
  });
};
