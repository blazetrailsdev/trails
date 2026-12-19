/**
 * The playground's starters: the title it shows, what it holds, the file it
 * opens first, and the page it previews first. The New app dialog lists them
 * in this order, except one marked `starter: false`. An unlisted example opens
 * only by deep link (`#app=<id>`).
 */
export const EXAMPLES: Record<
  string,
  { title: string; blurb: string; open: string; path: string; listed?: false; starter?: false }
> = {
  new: {
    title: "New",
    blurb: "One route and one page, no models. Grow it with Generate.",
    open: "/config/routes.ts",
    path: "/",
    listed: false,
  },
  blog: {
    title: "Blog",
    blurb: "Posts and comments, with seed data.",
    open: "/app/controllers/posts-controller.ts",
    path: "/",
  },
  bookshelf: {
    title: "Bookshelf",
    blurb: "Books, authors, genres, readers and reviews, with seed data.",
    open: "/app/models/book.ts",
    path: "/",
  },
  chat: {
    title: "Chat",
    blurb: "examples/chat, booted in its playground environment.",
    open: "/app/models/message.ts",
    path: "/",
    listed: false,
    starter: false,
  },
};
