process.env.TRAILS_ENV ??= "production";

const { default: handler } = await import("../../dist/handler.mjs");

export default handler;

export const config = { path: "/*", preferStatic: true, nodeBundler: "none" };
