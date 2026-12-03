/** The playground's examples: the title it shows, the file it opens first, and the page it previews first. */
export const EXAMPLES: Record<string, { title: string; open: string; path: string }> = {
  blog: { title: "Blog", open: "/app/controllers/posts-controller.ts", path: "/" },
  bookshelf: { title: "Bookshelf", open: "/app/models/book.ts", path: "/" },
};
