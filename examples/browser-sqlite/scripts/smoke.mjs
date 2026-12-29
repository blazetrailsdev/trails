import * as playwright from "playwright";
import { createServer } from "vite";

let server;
let url = process.argv[2];
let broken = null;
const breakPostsIndex = {
  name: "smoke-break-posts-index",
  enforce: "pre",
  transform: (code, id) =>
    broken && /\/app\/views\/posts\/index\.html\.tse\?/.test(id)
      ? code.replace("<h1>Posts</h1>", `<h1>${broken}</h1>`)
      : null,
};
if (!url) {
  server = await createServer({
    root: "web",
    plugins: [breakPostsIndex],
    server: { port: 4189, strictPort: true },
  });
  await server.listen();
  url = "http://localhost:4189/";
}
const isPlaywright160FirefoxWorkerConsoleRace = (error) =>
  /reading 'attribution'/.test(error?.message) && /FFSession/.test(error?.stack);
process.on("uncaughtException", (error) => {
  if (isPlaywright160FirefoxWorkerConsoleRace(error)) return;
  console.error(error);
  process.exit(1);
});
const browser = await playwright[process.env.BROWSER ?? "chromium"].launch();
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
try {
  await page.goto(url);
  const app = page.frameLocator("#app");
  await app.locator("h1", { hasText: "Posts" }).waitFor({ timeout: 120_000 });
  await app.locator("article", { hasText: "Wonderland Trail" }).first().waitFor();
  console.log("the blog booted in the page and rendered its posts");
  for (const tool of ["#editor-pane", "#tree", "#console", "#problems", "#share", "#download"]) {
    if (await page.locator(tool).count())
      throw new Error(`the example has the playground's ${tool}`);
  }
  console.log("the page is the app alone: no editor, files, console, problems, share or download");
  if (server) {
    for (broken of ["<%= 1 + %>", "<%= capture(() => { %>"]) {
      server.moduleGraph.invalidateAll();
      await page.reload();
      await app
        .locator("h1", { hasText: "ActionView::SyntaxErrorInTemplate" })
        .waitFor({ timeout: 120_000 });
      await app.locator("body", { hasText: "/app/views/posts/index.html.tse" }).waitFor();
      console.log(`${broken} in a view answers the debug page`);
    }
  }
} finally {
  await browser.close();
  await server?.close();
}
