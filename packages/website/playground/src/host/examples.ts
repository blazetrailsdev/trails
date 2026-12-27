/**
 * The playground's starters: the title it shows, what it holds, the file it
 * opens first, and the page it previews first. The New app dialog lists them
 * in this order. The app list shows one marked `listed: false` only while it is
 * open. One marked `precache: false` is fetched only when it is opened. `newest`
 * names the column whose newest value every seeded timestamp is shifted to the
 * current time by; nothing is shifted while its table is missing or empty.
 * `signIn` is the email address and password the preview signs in with, when the
 * app is first opened and after Reset database. Each new Share app guest signs
 * in with the next of `guestSignIns`. `isolate` marks one that needs
 * `SharedArrayBuffer`.
 */
export const EXAMPLES: Record<
  string,
  {
    title: string;
    blurb: string;
    open: string;
    path: string;
    listed?: false;
    precache?: false;
    isolate?: true;
    newest?: string;
    signIn?: [string, string];
    guestSignIns?: [string, string][];
  }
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
    blurb:
      "Rooms, direct messages, mentions, boosts and uploads, live over Action Cable. Opens signed in as Mara; sign out, then sign in as theo@example.com or any other seeded user with the password secret123456.",
    open: "/app/controllers/messages-controller.ts",
    path: "/",
    precache: false,
    isolate: true,
    newest: "messages.created_at",
    signIn: ["mara@example.com", "secret123456"],
    guestSignIns: ["theo", "priya", "jonas", "lucia", "sam", "hana", "diego", "ines", "kofi"].map(
      (name): [string, string] => [`${name}@example.com`, "secret123456"],
    ),
  },
  devise: {
    title: "Devise gallery",
    blurb:
      "An account with ten Devise modules: sign up, reset a password, lock it and unlock it. Also magic links, invitations, a strict account and OmniAuth. Each email opens in a new tab.",
    open: "/app/controllers/classic-account-controller.ts",
    path: "/",
    precache: false,
    newest: "admins.created_at",
  },
};
