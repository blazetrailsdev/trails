const BLOG = "../../../../../examples/browser-sqlite/";
const BOOKSHELF = "../../templates/bookshelf/";
const NEW = "../../templates/new/";
const CHAT = "../../../../../examples/chat/";
const DEVISE = "../../../../../examples/devise-gallery/";

const EXAMPLES: Record<string, [string, Record<string, () => Promise<string>>]> = {
  blog: [
    BLOG,
    import.meta.glob<string>(
      [
        "../../../../../examples/browser-sqlite/{app,config,db}/**/*",
        "../../../../../examples/browser-sqlite/{config.ts,tsconfig.json}",
      ],
      { query: "?raw", import: "default" },
    ),
  ],
  bookshelf: [
    BOOKSHELF,
    import.meta.glob<string>("../../templates/bookshelf/**/*", {
      query: "?raw",
      import: "default",
    }),
  ],
  chat: [
    CHAT,
    import.meta.glob<string>(
      [
        "../../../../../examples/chat/{app,config,db,lib,public}/**/*.{ts,tse,yml,json,jbuilder,css,js,svg,html,txt,map}",
        "!../../../../../examples/chat/public/vite-playground/**",
        "../../../../../examples/chat/{config.ts,tsconfig.json,package.json}",
      ],
      { query: "?raw", import: "default" },
    ),
  ],
  devise: [
    DEVISE,
    import.meta.glob<string>(
      [
        "../../../../../examples/devise-gallery/{app,config,db,providers,public}/**/*",
        "!../../../../../examples/devise-gallery/public/vite*/**",
        "../../../../../examples/devise-gallery/{config.ts,tsconfig.json,package.json}",
      ],
      { query: "?raw", import: "default" },
    ),
  ],
  new: [
    NEW,
    import.meta.glob<string>("../../templates/new/**/*", {
      query: "?raw",
      import: "default",
    }),
  ],
};

/** An example app's files, keyed by their path in the app (`/app/models/post.ts`). */
export async function templateFiles(example: string): Promise<Record<string, string>> {
  const [prefix, files] = EXAMPLES[example];
  return Object.fromEntries(
    await Promise.all(
      Object.entries(files).map(async ([key, load]) => [
        `/${key.slice(prefix.length)}`,
        await load(),
      ]),
    ),
  );
}
