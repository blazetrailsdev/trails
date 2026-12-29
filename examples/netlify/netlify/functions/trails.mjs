/** `netlify.toml` sets variables for the build only. `Trails.env` is read as the bundle loads, so this comes first. */
process.env.TRAILS_ENV ??= "production";

const { default: handler } = await import("../../dist/handler.mjs");

export default handler;

/** Vite has already bundled `dist/`, so Netlify traces nothing: `netlify.toml` names the files to copy. */
export const config = { path: "/*", preferStatic: true, nodeBundler: "none" };
