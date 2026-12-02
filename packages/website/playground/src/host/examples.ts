/** The playground's examples: the title it shows, the file it opens first, and the page it previews first. */
export const EXAMPLES: Record<string, { title: string; open: string; path: string }> = {
  blog: { title: "Blog", open: "/app/controllers/posts-controller.ts", path: "/" },
  library: { title: "Library API", open: "/app/models/author.ts", path: "/authors" },
};
