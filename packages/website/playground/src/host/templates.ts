const BLOG = "../../../../../examples/browser-sqlite/";
const BOOKSHELF = "../../templates/bookshelf/";
const EMPTY = "../../templates/empty/";

const EXAMPLES: Record<string, [string, Record<string, string>]> = {
  blog: [
    BLOG,
    import.meta.glob<string>(
      [
        "../../../../../examples/browser-sqlite/{app,config,db}/**/*",
        "../../../../../examples/browser-sqlite/{config.ts,tsconfig.json}",
      ],
      { query: "?raw", import: "default", eager: true },
    ),
  ],
  bookshelf: [
    BOOKSHELF,
    import.meta.glob<string>("../../templates/bookshelf/**/*", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ],
  empty: [
    EMPTY,
    import.meta.glob<string>("../../templates/empty/**/*", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ],
};

/** An example app's files, keyed by their path in the app (`/app/models/post.ts`). */
export function templateFiles(example: string): Record<string, string> {
  const [prefix, files] = EXAMPLES[example];
  return Object.fromEntries(
    Object.entries(files).map(([key, source]) => [`/${key.slice(prefix.length)}`, source]),
  );
}
