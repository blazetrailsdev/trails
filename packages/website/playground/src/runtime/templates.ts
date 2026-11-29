const TEMPLATES = import.meta.glob<string>("../../templates/*/**/*", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** An example app's files, keyed by their path in the app (`/app/models/post.ts`). */
export function templateFiles(example: string): Record<string, string> {
  const prefix = `../../templates/${example}/`;
  return Object.fromEntries(
    Object.entries(TEMPLATES)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, source]) => [`/${key.slice(prefix.length)}`, source]),
  );
}
