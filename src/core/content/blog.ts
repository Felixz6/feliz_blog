import { getCollection, type CollectionEntry } from "astro:content";

export type BlogPost = CollectionEntry<"blog">;

// Article presentation also accepts chapter collections without blog publication fields.
export type ArticleData = Omit<BlogPost["data"], "draft" | "seoKeywords"> & { seoKeywords?: string[] };

export interface AdjacentArticle {
  title: string;
  href: string;
  pubDate: Date;
}

export function getPostHref(post: Pick<BlogPost, "id" | "data">): string {
  return `/blog/${post.data.slug ?? post.id}/`;
}

export function countPostWords(body?: string): number {
  const rawText = (body ?? "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[#>*_\-[\]()`~]/g, "")
    .trim();
  const cjk = rawText.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const words = rawText.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return cjk + words;
}

export function estimateReadingMinutes(wordCount: number): number {
  return Math.max(1, Math.ceil(Math.max(0, wordCount) / 350));
}

export async function getPublishedPosts() {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts.sort((a, b) => {
    const dateA = (a.data.updatedDate ?? a.data.pubDate).valueOf();
    const dateB = (b.data.updatedDate ?? b.data.pubDate).valueOf();
    return dateB - dateA;
  });
}

export async function getPublishedPostPaths() {
  const posts = await getPublishedPosts();
  return posts.map((post, index) => {
    const wordCount = countPostWords(post.body);
    const newer = posts[index - 1];
    const older = posts[index + 1];
    return {
      params: { slug: post.data.slug ?? post.id },
      props: {
        post,
        wordCount,
        readingMinutes: estimateReadingMinutes(wordCount),
        prevPost: newer
          ? { title: newer.data.title, href: getPostHref(newer), pubDate: newer.data.pubDate }
          : undefined,
        nextPost: older
          ? { title: older.data.title, href: getPostHref(older), pubDate: older.data.pubDate }
          : undefined
      }
    };
  });
}
