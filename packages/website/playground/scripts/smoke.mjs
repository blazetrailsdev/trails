import * as playwright from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { createLogger, createServer, preview } from "vite";
import { smokeDevise } from "./smoke-devise.mjs";
import { requestsNoWebauthn } from "./smoke-devise-webauthn.mjs";

let server;
let url = process.argv[2];
const dist = process.env.DIST;
const signaling =
  !dist && ["chromium", "firefox"].includes(process.env.BROWSER ?? "chromium")
    ? await (
        await import("../signaling/local.ts")
      ).localSignaling(undefined, {
        ALLOWED_ORIGINS: ["localhost", "*.localhost"]
          .map((host) => `http://${host}:${process.env.PORT ?? 4179}`)
          .join(),
      })
    : null;
if (signaling) {
  process.env.VITE_SHARE_SIGNALING_URL = (await signaling.ready).origin;
  process.env.VITE_SHARE_ORIGIN = `http://*.localhost:${process.env.PORT ?? 4179}`;
}
const port = Number(process.env.PORT ?? 4179);
let virtualizerFailures = 0;
let droppedModule = null;
let droppedRequests = 0;
const lateDependencies = [];
let virtualizerHeld = null;
const failModules = {
  name: "smoke-fail-modules",
  configureServer: ({ middlewares }) => {
    middlewares.use(async (request, response, next) => {
      if (droppedModule?.test(request.url)) {
        droppedRequests++;
        return request.socket.destroy();
      }
      if (!virtualizerFailures || !/\/model-types\/virtualizer\.ts/.test(request.url))
        return next();
      virtualizerFailures--;
      await virtualizerHeld;
      response.statusCode = 503;
      response.end();
    });
  },
};
if (dist) {
  const base = process.env.BASE ?? "/";
  server = await preview({
    base,
    build: { outDir: dist },
    preview: { port, strictPort: true },
  });
  url = `http://localhost:${port}${base}`;
} else if (!url) {
  const customLogger = createLogger();
  const info = customLogger.info;
  customLogger.info = (message, options) => {
    if (/dependenc(y|ies) optimized|optimized dependencies changed/.test(message))
      lateDependencies.push(message);
    info(message, options);
  };
  server = await createServer({
    customLogger,
    plugins: [failModules],
    server: { port, strictPort: true, host: true },
  });
  await server.listen();
  url = `http://localhost:${port}/`;
}
const shots = process.env.SCREENSHOTS;
const engine = process.env.BROWSER ?? "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine)) {
  throw new Error(`BROWSER must be chromium, firefox or webkit, not ${engine}`);
}
const isPlaywright160FirefoxWorkerConsoleRace = (error) =>
  /reading 'attribution'/.test(error?.message) && /FFSession/.test(error?.stack);
process.on("uncaughtException", (error) => {
  if (isPlaywright160FirefoxWorkerConsoleRace(error)) return;
  console.error(error);
  process.exit(1);
});
const browser = await playwright[engine].launch();
console.log("browser:", engine);
const colorScheme = process.env.COLOR_SCHEME === "dark" ? "dark" : "light";
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, colorScheme });
const bootOnly = process.env.REGEXP_MODIFIERS === "off";
if (bootOnly) {
  await context.addInitScript(() => {
    const Native = RegExp;
    const hasModifierGroup = (source) => {
      let inClass = false;
      for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (c === "\\") i++;
        else if (inClass) inClass = c !== "]";
        else if (c === "[") inClass = true;
        else if (c === "(" && /^\(\?(?!:)[ims]*(?:-[ims]+)?:/.test(source.slice(i))) return true;
      }
      return false;
    };
    const reject = (pattern) => {
      const source = pattern instanceof Native ? pattern.source : String(pattern);
      if (hasModifierGroup(source)) {
        throw new SyntaxError("Invalid regular expression: unrecognized character after (?");
      }
    };
    globalThis.RegExp = new Proxy(Native, {
      construct: (target, args, newTarget) => (
        reject(args[0]),
        Reflect.construct(target, args, newTarget)
      ),
      apply: (target, self, args) => (reject(args[0]), Reflect.apply(target, self, args)),
    });
  });
  console.log("regexp modifier groups: rejected, as Safari before 26 does");
}
const failures = process.env.FAILURE_DIR;
if (failures) {
  await context.tracing.start({ screenshots: true, snapshots: true });
}
const bounded = async (promise, what, ms = 30_000) => {
  const error = new Error(`${what} did not settle in ${ms}ms`);
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(error), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};
const page = await context.newPage();
for (const [target, what] of [
  [page, "page"],
  [page.locator("body"), "locator"],
  [page.keyboard, "keyboard"],
  [context, "context"],
]) {
  const prototype = Object.getPrototypeOf(target);
  for (const [name, { value: method }] of Object.entries(
    Object.getOwnPropertyDescriptors(prototype),
  )) {
    if (typeof method !== "function" || /^(_|constructor$)/.test(name)) continue;
    prototype[name] = function (...args) {
      const result = method.apply(this, args);
      if (typeof result?.then !== "function") return result;
      const ms = name.startsWith("evaluate") ? 30_000 : (args.at(-1)?.timeout ?? 30_000) + 5000;
      return bounded(result, `${what}.${name}`, ms);
    };
  }
}
const consoleMessages = [];
context.on("console", (m) =>
  consoleMessages.push(`[${m.type()}] ${m.location().url || "?"}: ${m.text()}`),
);
const pageErrors = [];
page.on("pageerror", (e) => {
  pageErrors.push(e.message);
  console.log("[pageerror]", e.message);
});
let typeChecks = 0;
page.on("worker", (worker) => {
  if (/type-check\.worker/.test(worker.url())) typeChecks++;
});
const mailerRequests = [];
const infoRequests = [];
const starterRequests = [];
const declarationRequests = [];
const GALLERY =
  /\/starter-devise-|\/images\/devise\.sqlite|\/examples\/devise-gallery\/|\/packages\/(devise|webauthn|cbor|tpm-key|android-key|omniauth|letter-opener|warden|email-validator)[\w-]*\//;
const CHAT = /\/starter-chat-|\/images\/chat\.sqlite|\/vite-playground\//;
const MB = 1024 * 1024;
const transferred = { chat: new Map(), devise: new Map() };
const transfers = [];
const unreadTransfers = [];
const requestedUrls = new Set();
const galleryUrls = new Set();
let blogUrls = null;
let openingGallery = false;
const transferredBody = async (r, response) => {
  const read = await response.body().catch((e) => e);
  const failed = read instanceof Error;
  if (!failed && (read.length || (await response.headerValue("content-length")) === "0"))
    return read;
  const reason = failed ? read.message.split("\n")[0] : "an empty body";
  console.log(`the browser gave no body for ${r.url()} (${reason}); reading it from the server`);
  try {
    const again = await fetch(r.url());
    const body = Buffer.from(await again.arrayBuffer());
    if (again.ok && body.length) return body;
    throw new Error(`${again.status} with ${body.length} bytes`);
  } catch (e) {
    unreadTransfers.push(`${r.url()}: ${reason}, then ${e.message}`);
    return null;
  }
};
const countTransfer = async (r) => {
  const starter = CHAT.test(r.url()) ? "chat" : galleryUrls.has(r.url()) ? "devise" : null;
  if (!starter) return;
  const response = await r.response().catch(() => null);
  if (!response || response.fromServiceWorker()) return;
  const encoded = (await response.allHeaders())["content-encoding"];
  let bytes;
  if (encoded) {
    bytes = (await r.sizes()).responseBodySize;
  } else {
    const body = await transferredBody(r, response);
    if (!body) return;
    bytes = gzipSync(body).length;
  }
  const url = r.url().replace(/[?#].*/, "");
  const [counted = 0, count = 0] = transferred[starter].get(url) ?? [];
  transferred[starter].set(url, [Math.max(counted, bytes), count + 1]);
};
const checkTransfer = async (starter, least, budget, what) => {
  await bounded(Promise.all(transfers), `reading ${starter}'s transfers`, 60_000);
  if (engine !== "chromium" && (engine !== "webkit" || dist)) return;
  if (unreadTransfers.length) {
    throw new Error(
      `opening ${starter}'s transfer was not measured:\n${unreadTransfers.join("\n")}`,
    );
  }
  const requests = [...transferred[starter]].sort((a, b) => b[1][0] - a[1][0]);
  const total = requests.reduce((sum, [, [bytes]]) => sum + bytes, 0);
  for (const [url, [bytes, count]] of requests.slice(0, 15)) {
    console.log(`  ${(bytes / 1024).toFixed(0)} KB in ${count} request(s): ${url}`);
  }
  if (total < least)
    throw new Error(`opening ${starter} counted only ${total} bytes; it was not measured`);
  if (total > budget)
    throw new Error(`opening ${starter} transferred ${total} bytes, over ${budget}`);
  console.log(`opening ${starter} transferred ${(total / MB).toFixed(1)} MB of ${what}`);
};
context.on("requestfinished", (r) =>
  transfers.push(countTransfer(r).catch((e) => unreadTransfers.push(`${r.url()}: ${e.message}`))),
);
context.on("request", (r) => {
  if (openingGallery && !blogUrls.has(r.url()) && !/\/editor-|declarations/.test(r.url()))
    galleryUrls.add(r.url());
  requestedUrls.add(r.url());
  if (r.serviceWorker()) return;
  if (
    /\/templates\/(bookshelf|new)\/|\/starter-(bookshelf|new|chat)-|\/examples\/chat\//.test(
      r.url(),
    ) ||
    GALLERY.test(r.url())
  )
    starterRequests.push(r.url());
  if (/mailers-controller|\/actionmailer\//.test(r.url())) mailerRequests.push(r.url());
  if (/\/editor-(chat|devise)-|trails-declarations\/(chat|devise)/.test(r.url()))
    declarationRequests.push(r.url());
  if (/info-controller/.test(r.url())) infoRequests.push(r.url());
});
if (process.env.VERBOSE)
  page.on("response", (r) => r.status() >= 400 && console.log("[bad]", r.status(), r.url()));
if (process.env.VERBOSE) page.on("console", (m) => console.log(`[${m.type()}]`, m.text()));
const overlaps = [];
const failedRequests = [];
const guard = async (ctx) => {
  ctx.on("requestfailed", (r) => {
    const reason = r.failure()?.errorText ?? "no reason given";
    if (!/abort|cancell?ed/i.test(reason)) failedRequests.push(`${reason} ${r.url()}`);
  });
  await ctx.exposeFunction("smokeOverlap", (text) => overlaps.push(text));
  await ctx.addInitScript(() => {
    globalThis.addEventListener("message", (event) => {
      const text = event.data?.type === "console" ? event.data.text : null;
      if (typeof text === "string" && text.includes("Overlapping async context scopes"))
        globalThis.smokeOverlap(text);
    });
  });
};
await guard(context);
await context.addInitScript(() => {
  const held = { type: null, events: [], releasing: false };
  globalThis.smokeHeld = held;
  globalThis.addEventListener("message", (event) => {
    if (held.releasing || held.type === null || event.data?.type !== held.type) return;
    event.stopImmediatePropagation();
    held.events.push(event);
  });
});
const frame = page.frameLocator("#preview");
const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(500);
  await page.evaluate(() => globalThis.scrollTo(0, 0));
  await page.screenshot({ path: `${shots}/${name}-editor-${colorScheme}.png` });
  await page
    .locator("#preview")
    .screenshot({ path: `${shots}/${name}-preview-${colorScheme}.png` });
};
const running = async (p, timeout = 120_000) => {
  const status = p.locator("#status");
  await status
    .filter({ hasText: /^(Running|Boot failed|Could not start)$/ })
    .waitFor({ state: "attached", timeout });
  const text = await status.textContent();
  if (/^(Boot failed|Could not start)$/.test(text))
    throw new Error(
      `the app did not boot: ${text}: ${await p.locator("#overlay-text").textContent()}`,
    );
};
const source = () => page.evaluate(() => globalThis.playgroundEditor.value());
const type = (text) =>
  page.evaluate((value) => {
    const view = globalThis.playgroundEditor.view;
    view.executeEdits("smoke", [{ range: view.getModel().getFullModelRange(), text: value }]);
  }, text);
const typeChecked = () =>
  page.locator("#problems[aria-busy=false]").waitFor({ state: "attached", timeout: 60_000 });
const session = () =>
  page.evaluate(() =>
    new URL(document.querySelector("#runtime-holder iframe").src).searchParams.get("session"),
  );
const answerPath = async (path) => {
  await page.locator("#path-dialog input[name=path]").fill(path);
  await page.locator("#path-dialog-ok").click();
};
const rebootedFrom = async (before) => {
  await page.waitForFunction(
    (b) =>
      new URL(document.querySelector("#runtime-holder iframe").src).searchParams.get("session") !==
      b,
    before,
    { timeout: 120_000 },
  );
  await running(page);
};
const confirmAndReboot = async () => {
  const before = await session();
  await page.locator("#confirm-dialog-ok").click();
  await rebootedFrom(before);
};
const restartWithEdits = async (whileWaiting) => {
  const before = await page.evaluate(() => {
    document.getElementById("run").click();
    return new URL(document.querySelector("#runtime-holder iframe").src).searchParams.get(
      "session",
    );
  });
  await whileWaiting?.();
  await rebootedFrom(before);
};
const holdMessages = (type) =>
  page.evaluate((held) => {
    globalThis.smokeHeld.type = held;
  }, type);
const releaseMessages = (count) =>
  page.evaluate((n) => {
    const { smokeHeld } = globalThis;
    if (n === undefined) smokeHeld.type = null;
    smokeHeld.releasing = true;
    for (const { data, origin, source } of smokeHeld.events.splice(0, n ?? Infinity))
      globalThis.dispatchEvent(new globalThis.MessageEvent("message", { data, origin, source }));
    smokeHeld.releasing = false;
  }, count);
const heldMessages = (count) =>
  page.waitForFunction((n) => globalThis.smokeHeld.events.length >= n, count, { timeout: 60_000 });
const debug = failures && engine === "chromium" ? await context.newCDPSession(page) : null;
const scripts = new Map();
debug?.on("Debugger.scriptParsed", (script) => scripts.set(script.scriptId, script.url));
await debug?.send("Debugger.enable");
const blockedStack = async () => {
  const paused = new Promise((resolve) => debug.once("Debugger.paused", resolve));
  await debug.send("Debugger.pause");
  const { callFrames } = await paused;
  return callFrames
    .map(
      ({ functionName, location }) =>
        `    at ${functionName || "<anonymous>"} (${scripts.get(location.scriptId)}:${location.lineNumber + 1}:${location.columnNumber + 1})`,
    )
    .join("\n");
};
const see = (selector, hasText) =>
  frame.locator(selector, { hasText }).first().waitFor({ timeout: 30_000 });
let failed = true;
try {
  await page.goto(url);
  const splash = page.locator("#splash[open]");
  await splash.waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await splash.waitFor();
  await page.waitForLoadState("networkidle");
  const appData =
    /\/images\/\w+\.sqlite|\/runtime\.html|\/starter-|\/examples\/|\/templates\/|\/editor-|\/host\/main\.ts|\/assets\/main-|monaco/;
  const eager = [...requestedUrls].find((u) => appData.test(u));
  if (eager) throw new Error(`the splash loaded an app's data: ${eager}`);
  if (shots) await page.screenshot({ path: `${shots}/splash-editor-${colorScheme}.png` });
  console.log("the bare URL shows the splash and loads no app's data");
  const mainModule = /\/host\/main\.ts|\/assets\/main-/;
  let releaseMain;
  const mainReleased = new Promise((resolve) => (releaseMain = resolve));
  await page.route(mainModule, async (route) => {
    await mainReleased;
    await route.continue().catch(() => null);
  });
  await Promise.all([
    page.waitForRequest(mainModule),
    splash.locator("a", { hasText: "Blog" }).click(),
  ]);
  await page.goBack();
  releaseMain();
  await splash.waitFor();
  await page.waitForLoadState("networkidle");
  await page.unroute(mainModule);
  if ([...requestedUrls].some((u) => /\/runtime\.html/.test(u)))
    throw new Error("Back before the playground loaded started an app");
  console.log("Back before the playground has loaded returns to the splash and starts no app");
  await splash.locator("a", { hasText: "Blog" }).click();
  await page.locator('[data-loading="window"] #loading .flame').waitFor();
  if (shots) await page.screenshot({ path: `${shots}/loading-editor-${colorScheme}.png` });
  await page.locator('[data-loading="preview"] #loading .flame').waitFor({ timeout: 120_000 });
  if (!(await page.locator("#tree").isVisible()))
    throw new Error("the files are hidden while the app boots");
  if (shots) await page.screenshot({ path: `${shots}/booting-editor-${colorScheme}.png` });
  await running(page);
  await page.locator("#loading").waitFor({ state: "hidden" });
  await see("h1", "Posts");
  console.log("a chosen app shows the loading screen in the window, then in the preview");
  await page.goBack();
  await splash.waitFor();
  console.log("Back returns to the splash");
  await holdMessages("files");
  await splash.locator("a", { hasText: "Blog" }).click();
  await heldMessages(1);
  await page.locator('[data-loading="window"]').waitFor();
  await page
    .frames()
    .find((f) => /\/runtime\.html/.test(f.url()))
    .evaluate(() => console.error("smoke: the runtime failed early"));
  await page.locator('[data-loading="preview"]').waitFor({ timeout: 10_000 });
  await releaseMessages();
  await running(page);
  console.log("an error before the files arrive shows the console behind the loading screen");
  await page.goto(`${url.split("#")[0]}#app=no-such-app`);
  await page.locator('[data-loading="window"] #loading .flame').waitFor();
  await splash.waitFor({ timeout: 120_000 });
  if (new URL(page.url()).hash) throw new Error(`the splash kept the dead link ${page.url()}`);
  console.log("a link to an app that does not exist opens the splash");
  url = `${url.split("#")[0]}#app=blog`;
  await page.goto(url);
  await running(page);
  await page.waitForFunction(() => globalThis.navigator.serviceWorker.controller !== null, null, {
    timeout: 30_000,
  });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const status = page.locator("#status");
  const menu = async (item) => {
    await page.locator("#app-button").click();
    await page.locator(`#app-menu ${item}`).click();
  };
  const chooseApp = (id) => menu(`[data-app="${id}"]`);
  await running(page);
  if (!infoRequests.length) throw new Error("boot fetched no info controller to compare with");
  if (mailerRequests.length) throw new Error(`boot fetched the mailers: ${mailerRequests[0]}`);
  console.log("boot loaded no mailers controller");

  await see("h1", "Posts");
  await see("article", "Three days on the Wonderland Trail");
  await see("article", "Draft: winter trip planning");
  console.log("db/seeds.ts seeded the new database");
  await shot("index");
  await page.waitForFunction(() => document.title === "Posts · trails · trails playground");
  console.log("the tab shows the app's title:", await page.title());

  await frame.locator("article a", { hasText: "Wonderland Trail" }).click();
  await see("h2", "3 comments");
  await shot("show");
  await frame.locator("nav a", { hasText: "New post" }).click();
  await see("h1", "New post");
  await page.waitForFunction(() => document.title === "New post · trails · trails playground");
  console.log("the tab title follows in-app navigation");
  await frame.locator("input[type=submit]").click();
  await see(".errors", "Title can't be blank");
  await frame.locator(".field_with_errors input[name='post[title]']").waitFor();
  console.log("field_error_proc wraps the invalid title field");
  console.log("a blank title re-renders the form with its error");
  await shot("validation");

  await frame.locator("input[name='post[title]']").fill("  Hello   from the smoke test ");
  await frame.locator("textarea[name='post[body]']").fill("First paragraph.\n\nSecond paragraph.");
  await frame.locator("input[type=submit]").click();
  await see(".notice", "Post was successfully created.");
  await see("h1", "Hello from the smoke test");
  console.log("created a post; the beforeValidation callback squished its title");

  await frame.locator("input[value='Add comment']").click();
  await see(".errors", "Author can't be blank");
  console.log("an invalid comment re-renders the post with its errors");

  await frame.locator("input[name='comment[author]']").fill("Ada");
  await frame.locator("textarea[name='comment[body]']").fill("Runs in a tab. Nice.");
  await frame.locator("input[value='Add comment']").click();
  await see(".notice", "Thanks for your comment.");
  await see("h2", "1 comment");
  console.log("commented through the nested resource; the counter cache counted it");

  await frame.locator("a", { hasText: "Edit this post" }).click();
  await frame.locator("input[name='post[published]'][type=checkbox]").check();
  await frame.locator("input[type=submit]").click();
  await see(".notice", "Post was successfully updated.");
  await see(".badge.published", "published");
  console.log("edited the post and published it");

  await frame.locator("nav a", { hasText: "All posts" }).click();
  await see("article", "Hello from the smoke test");

  await page.locator("#tree .file", { hasText: "_form.html.tse" }).first().click();
  await page.waitForFunction(
    () =>
      new Set(
        [...document.querySelectorAll("#code .view-line span[class^=mtk]")].map((e) => e.className),
      ).size > 2,
    null,
    { timeout: 30_000 },
  );
  console.log("Monaco highlights a .tse view");
  await shot("view");

  await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
  await type((await source()).replace("<h1>Posts</h1>", "<h1>Edited posts</h1>"));
  await see("h1", "Edited posts");
  await see("article", "Hello from the smoke test");
  console.log("an edit to a view restarted the app, and the post survived the restart");

  const consoleHas = (text) =>
    page.locator("#console", { hasText: text }).waitFor({ timeout: 30_000 });
  const answered = (input, result) =>
    page
      .locator(`#console .input[data-text=${JSON.stringify(`› ${input}`)}]`)
      .last()
      .locator("xpath=following-sibling::div[contains(@class, 'result')]")
      .first()
      .filter({ hasText: result })
      .waitFor({ timeout: 30_000 });
  await page.locator("#repl-input").fill("await Post.count()");
  await page.locator("#repl-input").press("Enter");
  await answered("await Post.count()", /^7$/);
  console.log("the console ran a query against the app's models");
  for (const [code, result] of [
    [
      "const t = new Post({}); [await t.save(), t.errors.fullMessages]",
      /^\[false, \[.*can't be blank/,
    ],
    ["t.errors.fullMessages", /^\[.*can't be blank/],
  ]) {
    await page.locator("#repl-input").fill(code);
    await page.locator("#repl-input").press("Enter");
    await answered(code, result);
  }
  console.log("the console answers a block's last expression and keeps its declarations");
  await typeChecked();
  blogUrls = new Set(requestedUrls);
  behaviour: {
    if (bootOnly) break behaviour;

    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    const index = await source();
    await type(`<% throw new Error("raised by the smoke test"); %>\n${index}`);
    await see("h1", "Error in Posts#index");
    await see("body", "raised by the smoke test");
    await see("body", "where line #1 raised");
    await see("body", "Extracted source (around line #1)");
    await see(".source .line.active", 'throw new Error("raised by the smoke test")');
    console.log("the error page names the template line and shows its source");
    await consoleHas(/GET \/posts → 500/);
    await shot("exception");
    await type(index);
    await see("h1", "Edited posts");
    console.log("a raising route renders the debug exceptions page, and logs → 500");

    await page.locator("#tab-database").click();
    if (await page.locator("#database .tables button", { hasText: "sqlar" }).count())
      throw new Error("the database tab lists the playground's own tables");
    await page.locator("#database .system-toggle").click();
    await page.locator("#database .tables button", { hasText: "sqlar" }).waitFor();
    await page.locator("#database .system-toggle").click();
    await page.locator("#database .tables button", { hasText: "posts (7)" }).click();
    await page.locator("#database td", { hasText: "Hello from the smoke test" }).waitFor();
    await shot("database");
    await page.locator("#tab-console").click();
    console.log("the database tab lists the tables and their rows");

    const popout = await page.locator("#popout").getAttribute("title");
    const offersShare = await page.locator("#share-app").isVisible();
    if (!popout.includes("this browser only") || popout.includes("Share app") !== offersShare)
      throw new Error(`the new-tab button's title is ${popout}`);
    console.log(
      `the new-tab button's title ${offersShare ? "points" : "does not point"} to Share app`,
    );

    if (signaling) {
      await page.locator("#share-app").click();
      await page.waitForFunction(() => document.querySelector("#share-link").value !== "");
      const link = await page.locator("#share-link").inputValue();
      await page.locator("#share-dialog button[value=close]").click();
      const guests = await browser.newContext({ viewport: { width: 1200, height: 800 } });
      const guest = await guests.newPage();
      await guest.goto(link);
      const shared = guest.frameLocator("#share-view");
      await shared.locator("h1", { hasText: "Edited posts" }).waitFor({ timeout: 60_000 });
      if (await guest.locator("#tree, #code, #console, #database").count())
        throw new Error("the guest page shows the editor");
      await page.locator("#share-app", { hasText: "Sharing (1)" }).waitFor();
      const key = new URL(guest.url()).searchParams.get("tab");
      for (const path of [
        "preview/KEY/trails/info/routes",
        "preview/KEY//trails/info/routes",
        "preview/KEY/%74rails/info/properties",
        "rt/KEY/1/vfs/config/routes.ts",
        "rt/KEY/1/vfs/app/javascript/..%2F..%2Fconfig%2Froutes.ts",
        "rt/KEY/1/vfs/app/javascript/a%5Cb%5Cc%5Cd%2F..%2F..%2F..%2F..%2Fconfig%2Froutes.ts",
        "preview/KEY/no-such-page",
      ]) {
        const [code, text] = await guest.evaluate(
          async (href) => {
            const response = await fetch(href);
            return [response.status, await response.text()];
          },
          new URL(path.replace("KEY", key), link).href,
        );
        if (path.endsWith("no-such-page") ? /Routes|postsPath/.test(text) : code !== 403)
          throw new Error(`a guest reached ${path}: ${code}`);
      }
      const runtimeFrame = page.frames().find((f) => /\/runtime\.html/.test(f.url()));
      await runtimeFrame.evaluate(() => {
        globalThis.__smokeUpgrades = [];
        globalThis.addEventListener("message", ({ data }) => {
          if (data?.type === "host:socket") globalThis.__smokeUpgrades.push(data.url);
        });
      });
      const dial = (path) =>
        shared.locator("body").evaluate(
          async (_, href) => {
            if (document.readyState !== "complete")
              await new Promise((resolve) =>
                globalThis.addEventListener("load", resolve, { once: true }),
              );
            return new Promise((resolve) => {
              const socket = new globalThis.WebSocket(href);
              socket.onclose = ({ code }) => resolve(code);
              setTimeout(() => resolve("no close in 15s"), 15_000);
            });
          },
          new URL(path.replace("KEY", key), link).href.replace(/^http/, "ws"),
        );
      await dial("preview/KEY/no-such-socket");
      const refused = await dial("preview/KEY/trails/cable");
      if (refused !== 1006) throw new Error(`a guest's refused socket closed with ${refused}`);
      const upgrades = await runtimeFrame.evaluate(() => globalThis.__smokeUpgrades);
      if (upgrades.length !== 1 || !upgrades[0].endsWith("/no-such-socket"))
        throw new Error(`the runtime was asked to upgrade ${upgrades.join(", ") || "nothing"}`);
      const upgradeLogged = await page.locator("#console", { hasText: "/trails/cable" }).count();
      if (upgradeLogged) throw new Error("the runtime logged a refused guest socket's upgrade");
      console.log("a guest's socket to a path the host does not share closes with 1006");
      await shared.locator("nav a", { hasText: "New post" }).click();
      await shared.locator("input[name='post[title]']").fill("Shared from a guest");
      await shared.locator("input[type=submit]").click();
      await shared.locator(".notice", { hasText: "Post was successfully created." }).waitFor();
      await page.locator("#url").fill("/posts");
      await page.locator("#url").press("Enter");
      await see("article", "Shared from a guest");
      await page.locator("#tab-database").click();
      await page.locator("#database .tables button", { hasText: "posts (8)" }).click();
      await page.locator("#database td", { hasText: "Shared from a guest" }).waitFor();
      await page.locator("#tab-console").click();
      console.log(
        "a guest created a post through the shared app; the host's preview and database show it",
      );
      const stores = (plant) =>
        guest
          .frameLocator("#share-view")
          .locator("body")
          .evaluate(async (_, plant) => {
            if (plant) {
              localStorage.setItem("planted", "1");
              await (
                await caches.open("trails-playground-planted")
              ).put("/planted", new Response());
              await new Promise((resolve, reject) => {
                const open = globalThis.indexedDB.open("planted");
                open.onsuccess = () => resolve(open.result.close());
                open.onerror = () => reject(open.error);
              });
            }
            return [
              localStorage.getItem("planted") && "localStorage",
              (await caches.has("trails-playground-planted")) && "Cache Storage",
              (await globalThis.indexedDB.databases()).some(({ name }) => name === "planted") &&
                "IndexedDB",
            ].filter(Boolean);
          }, plant);
      if ((await stores(true)).length !== 3) throw new Error("the first share stored nothing");
      await page.locator("#share-app").click();
      await page.locator("#share-end").click();
      await guest.locator("#share-ended", { hasText: "The host stopped sharing" }).waitFor();
      console.log("ending the share shows the guest that the host stopped sharing");
      const destroy =
        'await (await Post.findBy({ title: "Shared from a guest" })).destroy(); await Post.count()';
      await page.locator("#repl-input").fill(destroy);
      await page.locator("#repl-input").press("Enter");
      await answered(destroy, /^7$/);

      await page.locator("#share-app").click();
      await page.waitForFunction(() => document.querySelector("#share-link").value !== "");
      const again = await page.locator("#share-link").inputValue();
      await page.locator("#share-dialog button[value=close]").click();
      const crossed = new URL(again);
      crossed.host = new URL(link).host;
      await guest.goto(crossed.href);
      await guest.locator("#share-status", { hasText: "another share's origin" }).waitFor();
      await guest.goto(again);
      await shared.locator("h1", { hasText: "Edited posts" }).waitFor({ timeout: 60_000 });
      const reached = await stores(false);
      if (reached.length) throw new Error(`one share reached another's ${reached.join(", ")}`);
      console.log("a second share's app sees none of the first share's storage");
      await page.locator("#share-app", { hasText: "Sharing (1)" }).waitFor({ timeout: 60_000 });
      await page.reload();
      await guest
        .locator("#share-ended", { hasText: "The host stopped sharing" })
        .waitFor({ timeout: 15_000 });
      await guests.close();
      await running(page);
      console.log("reloading the host tab ends the share for its guests");
    }

    await page.locator("#tree .file", { hasText: "post.ts" }).click();
    const model = await source();
    const firstLineTop = () =>
      page.locator("#code").evaluate((code) => code.getBoundingClientRect().top);
    const topBefore = await firstLineTop();
    await type(model.replace("export class Post", "export clas Post"));
    await page
      .locator("#overlay", { hasText: "/app/models/post.ts:4:" })
      .waitFor({ timeout: 30_000 });
    if ((await status.getAttribute("data-state")) !== "error") throw new Error("status is not red");
    await page.locator("#problems", { hasText: "Line 4" }).waitFor();
    if ((await firstLineTop()) !== topBefore)
      throw new Error("the problems strip pushed the editor's lines down");
    console.log("diagnostics leave the editor's lines where they were");
    await shot("syntax-error");
    await type(model);
    await page.locator("#overlay").waitFor({ state: "hidden", timeout: 30_000 });
    await see("h1", "Edited posts");
    console.log("a syntax error names its file and line over the preview, and fixing it recovers");

    const typed = async (text) => {
      await type("");
      await page.evaluate(() => globalThis.playgroundEditor.focus());
      await page.waitForTimeout(1000);
      await page.keyboard.type(text, { delay: 5 });
      return source();
    };
    const braces = await typed('export function f() {\nreturn foo(1,\n2);\ng("{");\n}\n');
    if (braces !== 'export function f() {\n  return foo(1,\n  2);\n  g("{");\n}\n')
      throw new Error(`typing a block left ${JSON.stringify(braces)}`);
    await type(model);
    await page.locator('#tree .file[title="/app/views/posts/index.html.tse"]').click();
    const indexView = await source();
    const tags = await typed(
      '<div>\n<div\nclass="a">\n</div>\n</div>\n<header class="<%= 1 %>">\n<%= 1 %>\n</header>\n<% if (3 % 2) { %>\n<p>a</p>\n<% } %>\n',
    );
    if (
      tags !==
      '<div>\n  <div\n  class="a">\n  </div>\n</div>\n<header class="<%= 1 %>">\n  <%= 1 %>\n</header>\n<% if (3 % 2) { %>\n  <p>a</p>\n<% } %>\n'
    )
      throw new Error(`typing a view left ${JSON.stringify(tags)}`);
    await type(indexView);
    await page.locator("#tree .file", { hasText: "post.ts" }).first().click();
    console.log("typed braces and view tags stay balanced and indent alike");

    const runs = page.locator("#console .system", { hasText: "starting trails" });
    await type(model.replace("export class Post", 'const typo: number = "x";\nexport class Post'));
    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    const typedView = await source();
    await type(`<% const typo: number = "x"; %>\n${typedView}`);
    await page
      .locator("#problems button.warning", { hasText: "Line 1: Type 'string' is not assignable" })
      .waitFor({ timeout: 60_000 });
    await page.locator("#code .squiggly-warning").first().waitFor();
    await running(page, 30_000);
    await see("h1", "Edited posts");
    await page.locator("#tree .file", { hasText: "post.ts" }).first().click();
    await page
      .locator("#problems button.warning", { hasText: "Line 4: Type 'string' is not assignable" })
      .waitFor({ timeout: 60_000 });
    await page.locator("#code .squiggly-warning").first().waitFor();
    await shot("type-error");
    const started = await runs.count();
    await page.evaluate(() => {
      document.querySelector("#preview").contentWindow.beforeRestart = true;
    });
    await type(model);
    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    await type(typedView);
    await page.locator("#problems").waitFor({ state: "hidden", timeout: 60_000 });
    await runs.nth(started).waitFor({ state: "attached", timeout: 30_000 });
    await running(page, 60_000);
    await page.waitForFunction(
      () => {
        const { beforeRestart, document: shown } = document.querySelector("#preview").contentWindow;
        return !beforeRestart && shown.readyState === "complete";
      },
      null,
      { timeout: 30_000 },
    );
    await see("h1", "Edited posts");
    await page.locator("#tree .file", { hasText: "post.ts" }).first().click();
    await page.locator("#problems").waitFor({ state: "hidden", timeout: 30_000 });
    console.log("a type error is a warning in the editor, and the app keeps running");
    console.log(
      "a type error in a view is a warning on the view's own line, and the app keeps running",
    );

    const checksBefore = typeChecks;
    if (!checksBefore) throw new Error("the smoke counted no type checks");
    const runsBefore = await runs.count();
    await page.locator("#run").click();
    await runs.nth(runsBefore).waitFor({ state: "attached", timeout: 30_000 });
    await running(page, 60_000);
    await see("h1", "Edited posts");
    if (typeChecks !== checksBefore) {
      throw new Error("a restart checked the types of unchanged files again");
    }
    console.log("a restart on unchanged files keeps the type check it has");

    await page.locator("#autorun").uncheck();
    if (server && !dist) {
      await type(
        model.replace("export class Post", 'const typo: number = "x";\nexport class Post'),
      );
      await page.locator("#problems button.warning", { hasText: "Line 4" }).waitFor();
      const errorsBefore = pageErrors.length;
      virtualizerFailures = 1;
      await type(model);
      await page.locator("#problems").waitFor({ state: "hidden", timeout: 60_000 });
      if (virtualizerFailures) throw new Error("the check loaded no model virtualizer to fail");
      if (pageErrors.length > errorsBefore) {
        throw new Error(`a failed virtualizer load was unhandled: ${pageErrors.at(-1)}`);
      }
      console.log(
        "a type check whose virtualizer fails to load runs again and clears its warnings",
      );

      await type(
        model.replace("export class Post", 'const typo: number = "x";\nexport class Post'),
      );
      await page.locator("#problems button.warning", { hasText: "Line 4" }).waitFor();
      const viewport = page.viewportSize();
      let release;
      virtualizerHeld = new Promise((resolve) => {
        release = resolve;
      });
      virtualizerFailures = 1;
      await type(model);
      for (const deadline = Date.now() + 30_000; virtualizerFailures;) {
        if (Date.now() > deadline) throw new Error("the check loaded no model virtualizer to fail");
        await page.waitForTimeout(20);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      release();
      await page.waitForTimeout(2000);
      if (await page.locator("#problems").evaluate((problems) => problems.hidden)) {
        throw new Error("a type check ran again on a narrow window");
      }
      await page.setViewportSize(viewport);
      await page.locator("#problems").waitFor({ state: "hidden", timeout: 60_000 });
      console.log("a type check dropped on a narrow window runs again when the window widens");
    }
    await type(
      model.replace(
        'this.order({ created_at: "desc" });',
        'this.order({ created_at: "desc" }).limit(1);',
      ),
    );
    const reloadsTo = async (rendered) => {
      for (let attempt = 0; ; attempt++) {
        await page.locator("#clear").click();
        await page.locator("#reload").click();
        await see("h1", "Edited posts");
        try {
          await page.locator("#console", { hasText: rendered }).waitFor({ timeout: 2_000 });
          return;
        } catch (e) {
          if (attempt === 15) throw e;
        }
      }
    };
    const newPost = await frame.locator('a[href$="/posts/new"]').first().getAttribute("href");
    const forms = await page.evaluate(async (url) => {
      const statuses = [];
      for (let request = 0; request < 12; request++) {
        statuses.push((await fetch(url)).status);
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return statuses;
    }, newPost);
    if (forms.some((status) => status !== 200))
      throw new Error(`the new post form answered ${forms.join(", ")} across a reload`);
    await reloadsTo(/_post\.html\.tse \[1 times\]/);
    await type(model);
    await reloadsTo(/_post\.html\.tse \[(?:[2-9]|\d{2,}) times\]/);
    await page.locator("#autorun").check();
    console.log("editing a watched file without a restart reloads it on the next request");

    await page.locator("#tree .file", { hasText: "posts-controller.ts" }).click();
    const controller = await source();
    await page.locator("#new-file").click();
    await answerPath("/app/controllers/posts-controller.ts");
    await page
      .locator("#path-dialog-error", {
        hasText: "/app/controllers/posts-controller.ts already exists.",
      })
      .waitFor();
    if (!(await page.locator("#path-dialog").evaluate((d) => d.open))) {
      throw new Error("the path dialog closed on an existing path");
    }
    await holdMessages("reply");
    await answerPath("/app/controllers/smoke-helper-draft.ts");
    await page.locator("#tree .file", { hasText: "smoke-helper-draft.ts" }).waitFor();
    await page.locator("#rename-file").click();
    await answerPath("/app/controllers/smoke-helper.ts");
    await page
      .locator("#tree .file", { hasText: "smoke-helper-draft.ts" })
      .waitFor({ state: "detached" });
    await page.waitForFunction(() =>
      /smoke-helper/.test(document.getElementById("tree").textContent),
    );
    await type('export const SmokeHelper = { greeting: "first greeting" };\n');
    await page.locator("#tree .file", { hasText: "posts-controller.ts" }).click();
    await type(
      `import { SmokeHelper } from "./smoke-helper";\n${controller}`
        .replace(
          "  declare posts: Post[];",
          "  declare greeting: string;\n  declare posts: Post[];",
        )
        .replace(
          "    this.posts = await",
          "    this.greeting = SmokeHelper.greeting;\n    this.posts = await",
        ),
    );
    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    const greetingView = await source();
    await type(
      greetingView.replace(
        "<h1>Edited posts</h1>",
        '<h1>Edited posts</h1>\n<p class="greeting"><%= greeting %></p>',
      ),
    );
    await restartWithEdits(async () => {
      await heldMessages(5);
      await releaseMessages(1);
      await page.waitForTimeout(500);
      await releaseMessages();
    });
    await see(".greeting", "first greeting");
    console.log("a file created, renamed and edited during a restart boots on its newest text");
    await page.locator("#autorun").uncheck();
    await page.locator("#tree .file", { hasText: "smoke-helper.ts" }).click();
    await type('export const SmokeHelper = { greeting: "second greeting" };\n');
    for (let attempt = 0; ; attempt++) {
      await page.locator("#reload").click();
      try {
        await frame
          .locator(".greeting", { hasText: "second greeting" })
          .waitFor({ timeout: 2_000 });
        break;
      } catch (e) {
        if (attempt === 15) throw e;
      }
    }
    await page.locator("#autorun").check();
    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    await type(greetingView);
    await page.locator("#tree .file", { hasText: "posts-controller.ts" }).click();
    await type(controller);
    await restartWithEdits();
    await page.locator("#tree .file", { hasText: "smoke-helper.ts" }).click();
    await page.locator("#delete-file").click();
    const beforeDelete = await session();
    await page.locator("#confirm-dialog-ok").click();
    await page.locator("#undo button").hover();
    await page
      .locator("#tree .file", { hasText: "smoke-helper.ts" })
      .waitFor({ state: "detached" });
    await rebootedFrom(beforeDelete);
    await see("h1", "Edited posts");
    console.log("an extensionless app import reloads after its file is edited");

    const beforeUndo = await session();
    await page.locator("#undo button", { hasText: "Undo" }).click();
    await page.locator("#editor-path", { hasText: "smoke-helper.ts" }).waitFor();
    if (!/second greeting/.test(await source()))
      throw new Error(`undoing a delete restored: ${await source()}`);
    await page.locator("#undo button").waitFor({ state: "detached" });
    await rebootedFrom(beforeUndo);
    console.log("undoing a delete restores the file and restarts the app");

    await page.locator("#autorun").uncheck();
    for (const held of ["runtime:waiting", "boot-failed"]) {
      await type("export const SmokeHelper = {;\n");
      await holdMessages(held);
      await page.locator("#run").click();
      await heldMessages(1);
      await type('export const SmokeHelper = { greeting: "third greeting" };\n');
      await releaseMessages();
      await running(page);
    }
    await page.locator("#autorun").check();
    console.log("an app that failed to boot on a file's old text boots again on the queued text");

    await page.locator("#delete-file").click();
    await confirmAndReboot();
    await see("h1", "Edited posts");

    await page.locator("#new-file").click();
    await answerPath("/app/models/banner.d.ts");
    await page.locator("#tree .file", { hasText: "banner.d.ts" }).waitFor();
    if (await source()) throw new Error(`a new declaration file starts with ${await source()}`);
    const beforeDeclaration = await session();
    await page.locator("#run").click();
    await rebootedFrom(beforeDeclaration);
    await page.locator("#delete-file").click();
    await confirmAndReboot();
    await see("h1", "Edited posts");
    console.log("a new declaration file starts empty, and the app boots with it");

    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    const view = await source();

    await page.locator("#tree .file", { hasText: "posts-controller.ts" }).hover();
    await page.mouse.down();
    await type(view.replace("<h1>Edited posts</h1>", "<h1><%= posts.length %</h1>"));
    await page
      .locator("#problems button:not(.warning)", { hasText: "Line 3: Type expected." })
      .waitFor({ timeout: 60_000 });
    await page.locator("#tree .file.broken", { hasText: "index.html.tse" }).waitFor();
    await page.mouse.up();
    await page
      .locator("#editor-path", { hasText: "posts-controller.ts" })
      .waitFor({ timeout: 5_000 });
    await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
    console.log("a click on a file opens it when the tree re-renders before the mouse is up");
    await page.locator("#code .squiggly-error").first().waitFor();
    await see("h1", "ActionView::SyntaxErrorInTemplate");
    await see("body", "located at: /app/views/posts/index.html.tse");
    await type(view);
    await page.locator("#problems").waitFor({ state: "hidden", timeout: 30_000 });
    await see("h1", "Edited posts");
    console.log(
      "a syntax error in a view names its line in the editor and its view on the error page",
    );

    await page.locator("#tree .file", { hasText: "_form.html.tse" }).first().click();
    await page.locator("#editor-path", { hasText: "_form.html.tse" }).waitFor();
    if (await page.locator("#problems").isVisible()) {
      throw new Error(
        `a template view has type problems: ${await page.locator("#problems").innerText()}`,
      );
    }
    console.log("the template's views type-check with no warnings");

    await page.locator("#generate").click();
    await page.locator("#generate-dialog[open]").waitFor({ timeout: 1000 });
    await page
      .locator("#generator-list button", { hasText: "scaffold" })
      .first()
      .waitFor({ timeout: 60_000 });
    await shot("generate");
    await page.locator("#generate-dialog button[value=cancel]").click();
    console.log("the generate dialog opens at once and lists the generators once loaded");

    if (engine === "chromium") {
      const cdp = await context.newCDPSession(page);
      await cdp.send("ServiceWorker.enable");
      await cdp.send("ServiceWorker.stopAllWorkers");
      await page.locator("#reload").click();
      await see("h1", "Edited posts");
      console.log("the preview survives the browser stopping the service worker");
    }

    const other = await context.newPage();
    await other.goto(url);
    await running(other);
    await other
      .locator("#console", { hasText: "open in another tab" })
      .waitFor({ timeout: 30_000 });
    await other.close();
    await page.locator("#reload").click();
    await see("h1", "Edited posts");
    console.log("a second tab runs its own app and leaves this one serving");

    await page.locator("#code .monaco-editor").click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.activeElement?.id === "back")))
      throw new Error("Escape, then Tab, did not leave the editor");
    console.log("Escape, then Tab, leaves the editor");

    await page.locator("#generate").click();
    const dialog = page.locator("#generate-dialog");
    await dialog
      .locator("#generator-list button", { hasText: /^scaffold$/ })
      .waitFor({ timeout: 60_000 });
    await dialog.locator("[name=search]").fill("model");
    await dialog.locator("#generator-list button", { hasText: /^model$/ }).hover();
    await page.mouse.down();
    await dialog.locator("[name=search]").dispatchEvent("input");
    await page.mouse.up();
    await dialog.locator("[data-arg=name]").waitFor({ timeout: 5_000 });
    await dialog.locator("[data-arg=name]").fill("Tag");
    const attributes = dialog.locator("[data-arg=attributes]");
    if (
      (await attributes.getAttribute("placeholder")) !== "title:string body:text published:boolean"
    )
      throw new Error("the attributes field shows no example placeholder");
    if (await dialog.locator("#generator-form label", { hasText: "field[:type]" }).count())
      throw new Error("the attributes field is labelled with the Thor banner");
    if (await dialog.locator("#generator-form .desc", { hasText: "destroy" }).count())
      throw new Error("the Generate dialog mentions bin/trails destroy, which it does not offer");
    console.log("the attributes field has a readable label and an example");
    await attributes.fill("name:string");
    try {
      await dialog
        .locator("#generator-command", { hasText: "$ bin/trails generate model Tag name:string" })
        .waitFor();
    } catch (error) {
      try {
        const preview = await dialog.locator("#generator-command").textContent({ timeout: 5_000 });
        const pressed = await dialog
          .locator('#generator-list button[aria-pressed="true"]')
          .allTextContents();
        const fields = await dialog
          .locator("#generator-form input")
          .evaluateAll((inputs) =>
            inputs.map(
              (i) =>
                `${i.dataset.arg ?? i.dataset.option}=${i.type === "checkbox" ? i.checked : i.value}`,
            ),
          );
        console.error(
          `the Generate dialog shows ${JSON.stringify(preview)} for ${JSON.stringify(pressed)} with ${fields.join(" ")}`,
        );
        await shot("generate-failed");
      } catch (diagnostic) {
        console.error("the Generate dialog diagnostics failed:", diagnostic);
      }
      throw error;
    }
    await shot("generate");
    await dialog.locator("button[value=run]").click();
    await page
      .locator("#console .input", { hasText: "$ bin/trails generate model Tag name:string" })
      .waitFor();
    await page.locator("#tree .file", { hasText: "tag.ts" }).first().waitFor({ timeout: 60_000 });
    await page.locator("#tree .file", { hasText: "_create_tags.ts" }).waitFor();
    await running(page, 60_000);
    await page.locator("#repl-input").fill("await Tag.count()");
    await page.locator("#repl-input").press("Enter");
    await answered("await Tag.count()", /^0$/);
    console.log("bin/trails generate model wrote a model and a migration, and the migration ran");

    await page.locator("#generate").click();
    await dialog.locator("[name=search]").fill("scaffold");
    await dialog.locator("#generator-list button", { hasText: /^scaffold$/ }).click();
    await dialog.locator("[data-arg=name]").fill("Note");
    await dialog.locator("[data-arg=attributes]").fill("body:string stars:integer pinned:boolean");
    const rebooted = async (before, timeout = 120_000) => {
      await page.waitForFunction(
        (b) =>
          new URL(document.querySelector("#runtime-holder iframe").src).searchParams.get(
            "session",
          ) !== b,
        before,
        { timeout },
      );
      await running(page, timeout);
    };
    let before = await session();
    await dialog.locator("button[value=run]").click();
    const file = (path) => page.locator(`#tree .file[title="${path}"]`);
    await file("/app/views/notes/index.html.tse").waitFor({ timeout: 60_000 });
    await rebooted(before);
    await see("h1", "Notes");
    console.log("after generate scaffold the preview opens the route it added");
    await file("/app/controllers/notes-controller.ts").click();
    await page.locator("#editor-path", { hasText: "notes-controller.ts" }).waitFor();
    await page
      .waitForFunction(
        (s) => {
          const problems = document.querySelector("#problems");
          return problems.dataset.checkedSession === s && problems.hidden;
        },
        await session(),
        { timeout: 60_000 },
      )
      .catch(async () => {
        throw new Error(
          `the scaffold controller has type problems: ${await page.locator("#problems").innerText()}`,
        );
      });
    console.log(
      "the scaffold controller type-checks, its route helpers typed from config/routes.ts",
    );
    await page.locator("#url").fill("/notes/new");
    await page.evaluate(
      () =>
        new Promise((loaded) => {
          const preview = document.querySelector("#preview");
          preview.addEventListener("load", loaded, { once: true });
          preview.contentWindow.location.reload();
        }),
    );
    if ((await page.locator("#url").inputValue()) !== "/notes/new")
      throw new Error("a preview load replaced the address being typed");
    await page.locator("#url").dispatchEvent("blur");
    if ((await page.locator("#url").inputValue()) !== "/notes/new")
      throw new Error("the window losing focus replaced the address being typed");
    await page.locator("#url").blur();
    if ((await page.locator("#url").inputValue()) === "/notes/new")
      throw new Error("an abandoned address outlived the preview load it held off");
    await page.locator("#url").fill("/notes/new");
    await page.locator("#url").press("Enter");
    await see("h1", "New note");
    await frame.locator('input[type="number"][name="note[stars]"]').waitFor();
    await frame.locator('input[type="checkbox"][name="note[pinned]"]').waitFor();
    console.log("a preview load leaves an address being typed alone");
    console.log("the scaffold form renders number and checkbox fields on its first render");
    await frame.locator("body").evaluate((body) => {
      const home = body.ownerDocument.createElement("a");
      home.id = "smoke-home";
      home.href = "/";
      home.textContent = "home";
      body.append(home);
    });
    await frame.locator("#smoke-home").click();
    await see("h1", "Posts");
    await page
      .waitForFunction(() => document.querySelector("#url")?.value === "/", null, {
        timeout: 10_000,
      })
      .catch(() => {
        throw new Error('an href="/" link did not land on the app root');
      });
    if (!(await page.locator("#left-app").isHidden()))
      throw new Error('an href="/" link left the app');
    console.log('an href="/" link in the preview stays in the app');
    await page.locator("#autorun").uncheck();
    before = await session();
    await page.locator("#new-file").click();
    await answerPath("/config/cable.ts");
    await file("/config/cable.ts").waitFor();
    await rebooted(before);
    await type('export default {\n  development: { adapter: "async" },\n};\n');
    await file("/config/application.ts").click();
    await type(
      (await source())
        .replace(
          'import "@blazetrails/trailties/trails";',
          'import "@blazetrails/trailties/trails";\nimport "@blazetrails/actioncable/engine";\nimport "@blazetrails/trailties/trailties/active-job";\nimport "@blazetrails/turbo/engine";',
        )
        .replace(
          "this.config.hosts.push(location.hostname);",
          "this.config.hosts.push(location.hostname);\n    this.config.actionCable.allowedRequestOrigins = [location.origin];",
        ),
    );
    await file("/app/models/note.ts").click();
    await type(
      (await source()).replace(
        /(export class Note extends ApplicationRecord \{)/,
        '$1\n  static {\n    this.broadcasts();\n    this.validates("body", { presence: true });\n  }',
      ),
    );
    await file("/app/views/notes/index.html.tse").click();
    await type(`<%= turboStreamFrom("notes") %>\n${await source()}`);
    before = await session();
    await page.locator("#run").click();
    await rebooted(before, 180_000);
    await page.locator("#autorun").check();
    await page.locator("#url").fill("/notes");
    await page.locator("#url").press("Enter");
    await see("h1", "Notes");
    await frame
      .locator("turbo-cable-stream-source[connected]")
      .waitFor({ state: "attached", timeout: 30_000 });
    await typeChecked();
    const preview = new URL(await page.locator("#preview").getAttribute("src"), url);
    const sender = await context.newPage();
    await sender.goto(new URL("new", `${preview.href.replace(/\/$/, "")}/`).href);
    await sender.locator("input[name='note[body]']").fill("Sent from a second tab");
    await sender.locator("input[type=submit]").click();
    await sender.locator("body", { hasText: "Note was successfully created." }).waitFor();
    await sender.close();
    await see("#notes", "Sent from a second tab");
    console.log(
      "a turboStreamFrom page appended a note created in a second tab, over Action Cable",
    );
    await page.locator("#url").fill("/notes/new");
    await page.locator("#url").press("Enter");
    await see("h1", "New note");
    const fieldTypes = () =>
      frame
        .locator("form [name^='note[']:not([type=hidden])")
        .evaluateAll((fields) => fields.map((f) => `${f.name}=${f.type}`).join(" "));
    const firstRender = await fieldTypes();
    if (firstRender !== "note[body]=text note[stars]=number note[pinned]=checkbox")
      throw new Error(`the scaffold form's first render has the fields ${firstRender}`);
    await frame.locator("input[type=submit]").click();
    await see("form", "Body can't be blank");
    const rerender = await fieldTypes();
    if (rerender !== firstRender)
      throw new Error(`a failed submit re-rendered ${firstRender} as ${rerender}`);
    console.log("the scaffold form keeps its field types when a failed submit re-renders it");

    if (starterRequests.length)
      throw new Error(`the blog loaded another starter's sources: ${starterRequests[0]}`);
    if (declarationRequests.length)
      throw new Error(`the blog loaded another starter's declarations: ${declarationRequests[0]}`);
    console.log("the blog loads no other starter's sources or declarations");
    await chooseApp("bookshelf");
    await page.waitForURL(/./);
    await running(page);
    await frame.locator("body", { hasText: "Pride and Prejudice" }).waitFor({ timeout: 30_000 });
    if (await page.locator("#tree .file", { hasText: "posts-controller.ts" }).count())
      throw new Error("the bookshelf example shows the blog's files");
    await typeChecked();
    await page.locator('#tree .file[title="/app/views/books/_book.html.tse"]').click();
    const bookView = await source();
    await type(`${bookView}<p>smoke edit</p>\n`);
    await menu("#reset-files");
    await confirmAndReboot();
    if ((await source()) !== bookView) throw new Error("Reset files kept an edit");
    console.log("Reset files brings back the starter's original sources");
    console.log("the bookshelf example runs with its own files and database");
    await chooseApp("blog");
    await running(page);
    await see("h1", "Edited posts");
    console.log("switching back to the blog keeps its edits");

    const repl = async (code, answer) => {
      await page.locator("#clear").click();
      await page.locator("#repl-input").fill(code);
      await page.locator("#repl-input").press("Enter");
      await answered(code, answer);
    };
    await repl(
      `await (await Base.connectionPool().leaseConnection()).selectValue("SELECT 'sqlar row: ' || COUNT(*) FROM sqlar WHERE name = 'app/views/posts/index.html.tse' AND CAST(data AS TEXT) LIKE '%Edited posts%'")`,
      /"sqlar row: 1"/,
    );
    console.log("the view edit is a changed sqlar row after reload");

    await repl(
      `await DatabaseTasks.purgeCurrent(); return await (await Base.connectionPool().leaseConnection()).selectValue("SELECT 'after purge: ' || (SELECT COUNT(*) FROM sqlar WHERE name = 'app/views/posts/index.html.tse') || ' ' || (SELECT COUNT(*) FROM sqlite_master WHERE name = 'posts')")`,
      /"after purge: 1 0"/,
    );
    console.log("db:purge from the console drops the app's tables and keeps its files");

    await menu("#reset-db");
    if (server && !dist) {
      const dropped = page.locator("#console .warn", { hasText: "The browser dropped a request" });
      for (const [module, start] of [
        [/\/lib\/vfs\.ts/, "#confirm-dialog-ok"],
        [/\/default\.vite\.json/, "#run"],
        [/\/src\/runtime\.ts/, "#run"],
        [/\/runtime\.html/, "#run"],
      ]) {
        const before = await dropped.count();
        droppedModule = module;
        await page.locator(start).click();
        await dropped.nth(before).waitFor({ state: "attached", timeout: 60_000 });
        droppedModule = null;
        await running(page);
      }
      console.log("a boot whose requests are dropped starts again by itself");
      const storage = () => page.evaluate(() => document.body.dataset.storage);
      if ((await storage()) === "opfs") {
        droppedRequests = 0;
        droppedModule = /\/sqlite3\.wasm\?import/;
        await page.locator("#run").click();
        for (let wait = 0; !droppedRequests; wait++) {
          if (wait === 600) throw new Error("the SQLite worker requested no wasm URL to drop");
          await page.waitForTimeout(100);
        }
        await page.waitForTimeout(500);
        droppedModule = null;
        await running(page);
        if ((await storage()) !== "opfs")
          throw new Error("a dropped SQLite worker import left the app on a copy of its database");
        console.log("a SQLite worker whose import is dropped starts again by itself");
      }
      droppedModule = /\/src\/host\/main\.ts/;
      await page.reload();
      await page.waitForFunction(() =>
        globalThis.sessionStorage.getItem("trails-browser:page-retries"),
      );
      droppedModule = null;
      await running(page);
      console.log("a page whose module requests are dropped loads again by itself");
    } else await confirmAndReboot();
    await see("h1", "Edited posts");
    await repl("await Post.count()", /^6$/);
    await repl("await Tag.count()", /^0$/);
    console.log("resetting the database reseeds it and keeps the app's files");

    const appDialog = async (name, choice, { enter = false } = {}) => {
      await page.locator(`#app-dialog input[value="${choice}"]`).check();
      await page.locator("#app-dialog input[name=name]").fill(name);
      if (enter) await page.locator("#app-dialog input[name=name]").press("Enter");
      else await page.locator("#app-dialog-ok").click();
    };
    const reloading = (action) => Promise.all([page.waitForEvent("load"), action()]);
    const opfs = (await page.evaluate(() => document.body.dataset.storage)) === "opfs";
    if (opfs) {
      await menu("#new-app");
      const gallery = page.locator("#app-dialog .choice", { hasText: "Devise gallery" });
      if ((await gallery.locator("input").getAttribute("value")) !== "devise")
        throw new Error("the New app dialog does not offer the Devise gallery");
      const early = [...requestedUrls].find((url) => GALLERY.test(url));
      if (early) throw new Error(`the gallery was fetched before it was opened: ${early}`);
      console.log("the New app dialog offers the Devise gallery, and has fetched none of it");
      await reloading(() => appDialog("Smoke app", "blog", { enter: true }));
      await running(page);
      await see("h1", "Posts");
      const parent = await page
        .locator("#app-list [aria-current=true]")
        .getAttribute("data-app", { timeout: 30_000 });
      await page.locator("#tree .file", { hasText: "index.html.tse" }).click();
      await type((await source()).replace("<h1>Posts</h1>", "<h1>Forked posts</h1>"));
      await see("h1", "Forked posts");
      await repl(`await Post.create({ title: "Kept by a fork", body: "x" })`, /./);
      await repl("await Post.count()", /^7$/);
      await menu("#duplicate-app");
      await reloading(() => appDialog("Full fork", "all"));
      await running(page);
      await see("h1", "Forked posts");
      await repl("await Post.count()", /^7$/);
      console.log("a fork of a new app keeps its edit and its rows");
      await reloading(() => chooseApp(parent));
      await running(page);
      await menu("#duplicate-app");
      await reloading(() => appDialog("Code fork", "code"));
      await running(page);
      await see("h1", "Forked posts");
      await repl("await Post.ids()", /\[1, 2, 3, 4, 5, 6\]/);
      await repl(
        `await (await Base.connectionPool().leaseConnection()).selectValue("SELECT value FROM trails_meta WHERE key = 'forked_from'")`,
        new RegExp(`"${parent}"`),
      );
      console.log("a code-only fork keeps the edit and holds a new app's seed rows, ids included");
      await page
        .locator("#app-list button", { hasText: "Full fork" })
        .waitFor({ state: "attached" });

      await menu("#rename-app");
      await page.locator("#app-name-input").fill("Renamed fork");
      await page.locator("#app-name-input").press("Enter");
      await page
        .locator("#app-list button", { hasText: "Renamed fork" })
        .waitFor({ state: "attached", timeout: 30_000 });
      if ((await page.locator("#app-name").textContent()) !== "Renamed fork")
        throw new Error("the app button does not show the new name");
      console.log("Rename edits the app's name in the app button");

      await menu("#delete-app");
      await reloading(() => page.locator("#confirm-dialog-ok").click());
      await running(page);
      await page.locator("#app-list button", { hasText: "Blog" }).waitFor({ state: "attached" });
      if (await page.locator("#app-list button", { hasText: "Renamed fork" }).count())
        throw new Error("the deleted app is still listed");
      console.log("Delete removes the app from the list");

      await menu("#new-app");
      await reloading(() => appDialog("Blank $$ slate", "new"));
      await running(page);
      await see("h1", "Your new trails app");
      if (await page.locator("#tree .file", { hasText: "posts-controller.ts" }).count())
        throw new Error("a new app holds the blog's files");
      await page.locator("#tree .file", { hasText: "application.html.tse" }).click();
      if (!(await source()).includes("<title>Blank $$ slate</title>"))
        throw new Error("a new app's layout title is not its name");
      if ((await page.locator("#repl-input").getAttribute("placeholder")) !== "1 + 1")
        throw new Error("the console hint names a model the new app does not have");
      console.log("New app from the New starter holds one route and one page");

      const writeAndRestart = async (files, expected) => {
        await page.evaluate(
          (files) =>
            new Promise((resolve, reject) => {
              const { contentWindow } = document.querySelector("#runtime-holder iframe");
              globalThis.addEventListener("message", function listen({ data }) {
                if (data?.type !== "reply" || data.id !== -1) return;
                globalThis.removeEventListener("message", listen);
                if (data.error) reject(new Error(data.error));
                else resolve();
              });
              contentWindow.postMessage(
                { type: "host:write", id: -1, files },
                globalThis.location.origin,
              );
            }),
          files,
        );
        const started = await runs.count();
        await page.locator("#run").click();
        await runs.nth(started).waitFor({ state: "attached", timeout: 120_000 });
        await page.locator("#status", { hasText: expected }).waitFor({ timeout: 120_000 });
      };
      const template = new URL("../templates/new/config/application.ts", import.meta.url);
      const application = await readFile(template, "utf8");
      await writeAndRestart(
        {
          "/config/application.ts": `import "@blazetrails/turbo/engine";\nimport "@blazetrails/trailties/trailties/action-mailer";\n${application.replace(
            "    this.config.eagerLoad = false;",
            '    this.config.eagerLoad = false;\n    this.config.actionMailer.deliveryMethod = "test";',
          )}`,
          "/app/mailers/smoke-mailer.ts": `import { ActionMailer } from "@blazetrails/actionmailer";
export class SmokeMailer extends ActionMailer.Base {
  greeting(name: string) {
    (this as unknown as { name: string }).name = name;
    return this.mail({ to: "ada@example.com", from: "smoke@example.com", subject: "Hello" });
  }
}
`,
          "/app/views/smoke-mailer/greeting.html.tse": "<p>Welcome, <%= name %>, by mail</p>\n",
          "/app/models/smoke-mail.ts": `import { ActionMailer } from "@blazetrails/actionmailer";
import { SmokeMailer } from "../mailers/smoke-mailer.ts";
export const SmokeMail = {
  async deliver() {
    await SmokeMailer.greeting("Ada").deliverNow();
    return ActionMailer.Base.deliveries.map(String).join();
  },
};
`,
        },
        /^Running$/,
      );
      await repl("await SmokeMail.deliver()", /Subject: Hello[^]*<p>Welcome, Ada, by mail<\/p>/);
      console.log("Action Mailer boots in the tab and renders a message its test method delivers");

      const turboFrame = () =>
        page.locator("#preview").evaluate(async (preview) => {
          const response = await fetch(preview.src, { headers: { "Turbo-Frame": "x" } });
          return response.text();
        });
      await see("h1", "Your new trails app");
      const engineLayout = await turboFrame();
      if (
        !engineLayout.includes("Your new trails app") ||
        /<title>|smoke-layout/.test(engineLayout)
      )
        throw new Error(`turbo's frame layout did not render: ${engineLayout}`);
      await writeAndRestart(
        {
          "/app/views/layouts/turbo_rails/frame.html.tse":
            "<html><body><i>smoke-layout</i><%= yield %></body></html>\n",
        },
        /^Running$/,
      );
      await see("h1", "Your new trails app");
      if (!(await turboFrame()).includes("smoke-layout"))
        throw new Error("the app's view did not override turbo's");
      console.log("an app's view overrides the engine's view of the same path");

      const offList = `import "@blazetrails/activestorage/engine";\n${application}`;
      await writeAndRestart({ "/config/application.ts": offList }, /^Boot failed$/);
      await page
        .locator("#console", {
          hasText: 'Cannot import "@blazetrails/activestorage/engine": the browser runtime bundles',
        })
        .waitFor({ timeout: 30_000 });
      console.log("importing a package outside the starter's list names the import");
      await menu("#delete-app");
      await reloading(() => page.locator("#confirm-dialog-ok").click());
      await running(page);
      await see("h1", "Edited posts");

      const inRuntime = (code) =>
        page
          .frames()
          .findLast((frame) => /\/runtime\.html/.test(frame.url()))
          .evaluate(code);
      const legacyFiles = (marker) =>
        inRuntime(
          `(async () => {
          const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
          const rows = await db.getAllAsync("SELECT name, CAST(data AS TEXT) AS text FROM sqlar");
          localStorage.setItem("trails-browser:blog:files", JSON.stringify(Object.fromEntries(
            rows.map(({ name, text }) => ["/" + name, text.replace(/Edited posts[^<]*/, ${JSON.stringify(marker)})]),
          )));
        })()`,
        );
      const legacyDb = (bytes) =>
        page.evaluate(
          (bytes) =>
            new Promise((resolve, reject) => {
              const request = globalThis.indexedDB.open("trails-browser", 1);
              request.onupgradeneeded = () => request.result.createObjectStore("databases");
              request.onerror = reject;
              request.onsuccess = () => {
                const tx = request.result.transaction("databases", "readwrite");
                tx.objectStore("databases").put(Uint8Array.from(bytes), "blog");
                tx.oncomplete = resolve;
              };
            }),
          bytes,
        );
      const legacyLeft = () =>
        page.evaluate(
          () =>
            new Promise((resolve) => {
              const request = globalThis.indexedDB.open("trails-browser", 1);
              request.onsuccess = () => {
                const get = request.result
                  .transaction("databases")
                  .objectStore("databases")
                  .get("blog");
                get.onsuccess = () =>
                  resolve([localStorage.getItem("trails-browser:blog:files"), get.result ?? null]);
              };
            }),
        );
      const moved = async (heading, posts) => {
        await reloading(() => page.reload());
        await running(page);
        await see("h1", heading);
        await repl("await Post.count()", new RegExp(`^${posts}$`));
        if ((await legacyLeft()).some((v) => v !== null))
          throw new Error("the legacy files or database were kept");
      };

      await legacyFiles("Edited posts, moved");
      const sqljsDb = await inRuntime(`(async () => {
      const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
      await db.execAsync("DROP TABLE sqlar; DROP TABLE trails_meta; PRAGMA application_id = 0; PRAGMA user_version = 0");
      return Array.from(await globalThis.__expoSqlite.exportDatabase("browser.db"));
    })()`);
      await legacyDb(sqljsDb);
      await moved("Edited posts, moved", 6);
      console.log("old localStorage files and an old sql.js database move into the image once");
      await legacyFiles("Edited posts, files only");
      await repl("await (await Post.find(6)).destroy()", /./);
      await repl("await Post.count()", /^5$/);
      await moved("Edited posts, files only", 5);
      console.log("old files alone replace the image's files and keep its rows");
      await legacyDb(sqljsDb);
      await moved("Edited posts, files only", 6);
      console.log("an old database alone keeps the image's files");
    }

    if (dist && engine === "chromium") {
      await page.waitForFunction(
        async () => {
          const sw = await (await fetch("sw.js")).text();
          const { version, files } = JSON.parse(/const PRECACHE = (\{.*?\});/.exec(sw)[1]);
          const cache = await caches.open(`trails-playground-${version}`);
          return (await cache.keys()).length > files.length;
        },
        null,
        { timeout: 120_000, polling: 1000 },
      );
      await context.setOffline(true);
      await page.reload();
      await running(page);
      await see("h1", "Edited posts");
      await context.setOffline(false);
      console.log("offline, the playground boots from its cache and serves the app");
    }

    const wide = await page.evaluate(() => {
      document.querySelector("#hint").hidden = false;
      return document.querySelector("header").offsetHeight;
    });
    await page.setViewportSize({ width: 861, height: 844 });
    const [header, appbar] = await page.evaluate(() =>
      ["header", "#appbar"].map((s) => document.querySelector(s).offsetHeight),
    );
    if (header > wide || appbar > wide)
      throw new Error(
        `with the hint, the bars are ${header}px and ${appbar}px high, not ${wide}px`,
      );
    console.log("the console hint wraps neither bar in a narrow window");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#phone-note").waitFor({ state: "visible" });
    if (await page.locator("#code").isVisible()) throw new Error("the editor shows at phone width");
    await see("h1", "Edited posts");
    const rows = await page.evaluate(() => {
      let rows = 0;
      let bottom = -Infinity;
      const boxes = [...document.querySelectorAll("header > *, #appbar > *")]
        .filter((el) => el.offsetParent)
        .map((el) => el.getBoundingClientRect())
        .sort((x, y) => x.top - y.top);
      for (const box of boxes) {
        if (box.top >= bottom) rows++;
        bottom = Math.max(bottom, box.bottom);
      }
      return rows;
    });
    if (rows !== 1) throw new Error(`the header has ${rows} rows at phone width, not 1`);
    await shot("phone");
    await page.locator("#routes").click();
    await see(".route_row", "/posts");
    await page.waitForFunction(() => {
      const { contentDocument, contentWindow } = document.querySelector("#preview");
      const row = contentDocument.querySelector(".route_row");
      return row && contentWindow.getComputedStyle(row).display === "grid";
    });
    const routesFit = await frame.locator("body").evaluate((body) => {
      const { scrollWidth, clientWidth } = body.ownerDocument.documentElement;
      const paths = [...body.querySelectorAll(".route_row [data-route-path]")];
      return (
        scrollWidth <= clientWidth &&
        paths.every((path) => path.getBoundingClientRect().width > clientWidth / 2)
      );
    });
    if (!routesFit) throw new Error("the routes page squeezes its columns at phone width");
    await shot("phone-routes");
    await page.locator("#url").fill("/");
    await page.locator("#url").press("Enter");
    await see("h1", "Edited posts");
    console.log("the routes page stacks each route at phone width");
    console.log("at phone width the page is the running app alone");

    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme });
    await guard(phone);
    const monacoRequests = [];
    const checkerRequests = [];
    phone.on("request", (r) => /monaco/.test(r.url()) && monacoRequests.push(r.url()));
    phone.on(
      "request",
      (r) => /type-check(?!-url)[^/]*$/.test(r.url()) && checkerRequests.push(r.url()),
    );
    const small = await phone.newPage();
    await small.goto(url);
    await running(small);
    await small.frameLocator("#preview").locator("h1").first().waitFor({ timeout: 30_000 });
    if (dist && engine === "chromium") {
      let keys = null;
      for (const deadline = Date.now() + 120_000; !keys && Date.now() < deadline;) {
        keys = await small.evaluate(async () => {
          const sw = await (await fetch("sw.js")).text();
          const { version, files } = JSON.parse(/const PRECACHE = (\{.*?\});/.exec(sw)[1]);
          const cache = await caches.open(`trails-playground-${version}`);
          const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
          const assets = files.filter(
            (f) =>
              f.startsWith("assets/") &&
              !f.startsWith("assets/editor") &&
              !/^assets\/starter-(chat|devise)-/.test(f),
          );
          return keys.filter((k) => k.includes("/assets/")).length >= assets.length ? keys : null;
        });
        if (!keys) await small.waitForTimeout(1000);
      }
      if (!keys) throw new Error("a phone did not precache the app within 120s");
      const editorFiles = keys.filter((k) => k.includes("/assets/editor"));
      if (editorFiles.length) throw new Error(`a phone precached Monaco: ${editorFiles[0]}`);
      const lazyFiles = keys.filter((k) =>
        /\/assets\/starter-(chat|devise)-|\/images\/(chat|devise)\.sqlite/.test(k),
      );
      if (lazyFiles.length) throw new Error(`the blog precached another app: ${lazyFiles[0]}`);
      const checkerFiles = keys.filter((k) => k.includes("declarations"));
      if (checkerFiles.length) {
        throw new Error(`a phone precached the type checker: ${checkerFiles[0]}`);
      }
    }
    await phone.close();
    if (monacoRequests.length) throw new Error(`a phone loaded Monaco: ${monacoRequests[0]}`);
    if (checkerRequests.length) {
      throw new Error(`a phone loaded the type checker: ${checkerRequests[0]}`);
    }
    console.log("a phone boots the app without loading Monaco or the type checker");

    const second = await context.newPage();
    await second.goto(url);
    await running(second);
    const storage = (p) => p.evaluate(() => document.body.dataset.storage);
    if ((await storage(page)) === "opfs" && (await storage(second)) !== "holder") {
      throw new Error(
        `a second page on the app ran on ${await storage(second)}, not the holder's copy`,
      );
    }
    await second.close();
    console.log("a second page on the same app boots on the holder's copy");

    for (const [stub, which] of [
      [
        () => {
          delete globalThis.StorageManager.prototype.getDirectory;
        },
        "a browser without OPFS",
      ],
      [
        () => {
          globalThis.StorageManager.prototype.getDirectory = () =>
            Promise.reject(new globalThis.DOMException("unknown transient reason", "UnknownError"));
        },
        "a private window whose OPFS rejects",
      ],
    ]) {
      const noOpfs = await browser.newContext();
      await guard(noOpfs);
      await noOpfs.addInitScript(stub);
      const bare = await noOpfs.newPage();
      await bare.goto(url);
      await running(bare);
      await bare.frameLocator("#preview").locator("h1", { hasText: "Posts" }).waitFor();
      if ((await bare.evaluate(() => document.body.dataset.storage)) !== "memory") {
        throw new Error(`${which} did not report the in-memory fallback`);
      }
      await bare.locator("#app-list [data-app]").nth(1).waitFor({ state: "attached" });
      await noOpfs.close();
      console.log(`${which} runs on SQLite in memory and says so`);
    }

    for (const [stub, expected] of [
      [
        () => {
          delete globalThis.Navigator.prototype.serviceWorker;
        },
        /does not support service workers/,
      ],
      [
        () => {
          globalThis.navigator.serviceWorker.register = () =>
            Promise.reject(new Error("TODO(Run Service Worker is not implemented)"));
        },
        /could not start the playground's service worker: TODO\(Run Service Worker is not implemented\)/,
      ],
    ]) {
      const bare = await browser.newContext();
      await bare.addInitScript(stub);
      const p = await bare.newPage();
      await p.goto(url);
      await p
        .locator("#status", { hasText: /^Could not start$/ })
        .waitFor({ state: "attached", timeout: 30_000 });
      const text = await p.locator("#overlay-text").textContent();
      if (!expected.test(text ?? "")) throw new Error(`service worker boot message: ${text}`);
      await bare.close();
    }
    console.log("a browser without working service workers is told so");
  }
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 1600, height: 900 });
  await requestsNoWebauthn(bootOnly ? "the blog" : "the blog and Bookshelf", requestedUrls, dist);
  openingGallery = true;
  await smokeDevise({
    browser,
    context,
    page,
    url,
    engine,
    dist,
    running,
    consoleMessages,
    requestedUrls,
    source,
    type,
    shares: engine === "chromium" && signaling !== null,
    shot,
    shots,
    colorScheme,
    opened: () => {
      openingGallery = false;
      return checkTransfer(
        "devise",
        0.1 * MB,
        4 * MB,
        "what the blog does not load, editor files aside",
      );
    },
  });
  await page.setViewportSize(viewport);
  const chatUrl = `${url.split("#")[0]}#app=chat`;
  await page.goto("about:blank");
  const chatRequests = new Set();
  const noteChatRequest = (r) => chatRequests.add(r.url());
  context.on("request", noteChatRequest);
  const openedAt = Date.now();
  await page.goto(chatUrl, { waitUntil: "commit" });
  await running(page, 300_000);
  const chat = page.frameLocator("#preview");
  const submit = (action, fields, method = "post") =>
    chat.locator("body").evaluate(
      (body, [action, fields, method]) => {
        const root = globalThis.location.pathname.replace(/(\/preview\/[^/]+).*/, "$1");
        const form = Object.assign(document.createElement("form"), {
          action: `${root}${action}`,
          method: "post",
        });
        form.dataset.turbo = "false";
        const token = document.querySelector('meta[name="csrf-token"]')?.content ?? "";
        for (const [name, value] of Object.entries({
          ...fields,
          authenticity_token: token,
          ...(method === "post" ? {} : { _method: method }),
        })) {
          form.append(Object.assign(document.createElement("input"), { name, value }));
        }
        body.append(form);
        form.submit();
      },
      [action, fields, method],
    );
  await chat.locator("#composer, [data-controller~=composer]").first().waitFor({ timeout: 60_000 });
  console.log("chat opens signed in as its first seeded user");
  await chat.locator("#shared_rooms a").first().waitFor({ timeout: 60_000 });
  console.log("chat's first page lists the rooms");
  const runtimeFrame = page.frames().find((f) => /\/runtime\.html/.test(f.url()));
  const newest = await runtimeFrame.evaluate(async () => {
    const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
    const row = await db.getFirstAsync("SELECT MAX(created_at) AS at FROM messages");
    return Date.parse(`${row.at.replace(" ", "T")}Z`);
  });
  if (!(newest >= openedAt - 2000 && newest <= Date.now() + 2000)) {
    throw new Error(
      `chat's newest seeded message is not from now: ${new Date(newest).toISOString()}`,
    );
  }
  console.log("chat's seeded messages are shifted so the newest is from now");
  const future = await runtimeFrame.evaluate(async () => {
    const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
    const columns = await db.getAllAsync(
      "SELECT t.name AS name, c.name AS col FROM sqlite_master t, pragma_table_info(t.name) c WHERE t.type = 'table' AND c.type LIKE 'datetime%'",
    );
    const late = [];
    for (const { name, col } of columns) {
      const { at } = await db.getFirstAsync(
        `SELECT MAX("${col}") AS at FROM "${name}" WHERE "${col}" > strftime('%Y-%m-%d %H:%M:%f', 'now')`,
      );
      if (at) late.push(`${name}.${col} ${at}`);
    }
    return late;
  });
  if (future.length) throw new Error(`chat has dates in the future: ${future.join(", ")}`);
  console.log("chat has no date in the future");
  const cable = chat.locator("turbo-cable-stream-source[connected]").first();
  await cable.waitFor({ state: "attached", timeout: 60_000 });
  await cable.evaluate(async (source) => {
    globalThis.__smokeConsumer = source.subscription.consumer;
    globalThis.__smokeConsumer.disconnect();
    const form = new globalThis.FormData();
    form.append("message[body]", "Sent while the tab was away");
    form.append(
      "authenticity_token",
      document.querySelector('meta[name="csrf-token"]')?.content ?? "",
    );
    const response = await fetch(`${globalThis.location.pathname}/messages`, {
      method: "POST",
      body: form,
      headers: { Accept: "text/vnd.turbo-stream.html" },
    });
    if (!response.ok) throw new Error(`the message was not sent: ${response.status}`);
  });
  const away = chat.locator(".message", { hasText: "Sent while the tab was away" });
  if (await away.count()) throw new Error("chat's connection did not drop");
  await chat.locator("body").evaluate(() => globalThis.__smokeConsumer.connect());
  await away.waitFor({ timeout: 60_000 });
  console.log("chat shows a message sent while its connection was down right after boot");
  const unrendered = /Exception while generating message representation.*/.exec(
    await page.locator("#console").innerText(),
  );
  if (unrendered) throw new Error(`a seeded message of chat did not render: ${unrendered[0]}`);
  await checkTransfer("chat", MB, 15 * MB, "its chunks, assets and image");
  context.off("request", noteChatRequest);
  await requestsNoWebauthn("chat", chatRequests, dist);

  const assets = await chat.locator("body").evaluate(async () => {
    const deadline = Date.now() + 30_000;
    while (!globalThis.Stimulus?.controllers?.length && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    const sheets = [...document.querySelectorAll('link[rel="stylesheet"]')];
    return {
      controllers: globalThis.Stimulus?.controllers?.length ?? 0,
      sheets: sheets.length,
      unapplied: sheets.filter((l) => !l.sheet).map((l) => l.href),
    };
  });
  if (!assets.controllers) throw new Error("chat's Stimulus controllers did not connect");
  if (!assets.sheets || assets.unapplied.length) {
    throw new Error(`chat's stylesheets did not apply: ${assets.unapplied.join(", ")}`);
  }
  console.log(
    `chat connects ${assets.controllers} Stimulus controllers and applies its stylesheets`,
  );

  const editor = chat.locator("lexxy-editor [contenteditable=true]").first();
  await editor.click();
  await editor.pressSequentially("Hello from the Lexxy composer");
  await chat.locator('button[name="send"]').click();
  await chat
    .locator(".message:not([data-pending-message])", { hasText: "Hello from the Lexxy composer" })
    .waitFor({ timeout: 60_000 });
  console.log("chat's Lexxy composer sends a message");
  const pictured = await runtimeFrame.evaluate(async () => {
    const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
    return db.getAllAsync(
      "SELECT m.id, m.room_id FROM messages m JOIN active_storage_attachments a ON a.record_id = m.id AND a.record_type = 'Message' JOIN memberships s ON s.room_id = m.room_id AND s.user_id = 1",
    );
  });
  const thumbnails = await chat.locator("body").evaluate(async (_, pictured) => {
    const base = /^.*?(?=\/rooms\/)/.exec(globalThis.location.pathname)[0];
    const shown = [];
    for (const { id, room_id } of pictured) {
      const page = await (await fetch(`${base}/rooms/${room_id}/@${id}`)).text();
      const image = new globalThis.DOMParser()
        .parseFromString(page, "text/html")
        .querySelector(`[data-message-id="${id}"] img.message__attachment`);
      const response = image && (await fetch(image.getAttribute("src")));
      const type = response?.headers.get("content-type");
      shown.push(response ? `${response.status} ${type}` : `message ${id} has no image`);
    }
    await fetch(globalThis.location.href);
    return shown;
  }, pictured);
  if (!thumbnails.length || thumbnails.some((shown) => !shown.startsWith("200 image/")))
    throw new Error(`chat's seeded pictures did not load: ${thumbnails.join(", ")}`);
  console.log(`chat shows the ${thumbnails.length} pictures its seed attached`);
  if (!(await runtimeFrame.evaluate(() => globalThis.crossOriginIsolated)))
    throw new Error("the runtime's frame is not isolated");
  const moonShown = () =>
    page.waitForFunction(
      () => {
        const images = document
          .querySelector("#preview")
          ?.contentDocument?.querySelectorAll(
            ".message:not([data-pending-message]) img.message__attachment",
          );
        const moon = [...(images ?? [])].find((image) => image.src.endsWith("/moon.jpg"));
        moon?.scrollIntoView();
        return moon?.complete && moon.naturalWidth === 640;
      },
      null,
      { timeout: 60_000 },
    );
  await chat
    .locator('[data-controller~=composer] input[type="file"]')
    .first()
    .setInputFiles(
      fileURLToPath(
        new URL("../../../../examples/chat/test/fixtures/files/moon.jpg", import.meta.url),
      ),
    );
  await chat.locator('button[name="send"]').click();
  await moonShown();
  const [{ metadata }] = await runtimeFrame.evaluate(async () => {
    const db = await globalThis.__expoSqlite.openDatabaseAsync("browser.db");
    return db.getAllAsync("SELECT metadata FROM active_storage_blobs WHERE filename = 'moon.jpg'");
  });
  const { width, height } = JSON.parse(metadata);
  if (width !== 640 || height !== 640)
    throw new Error(`chat's uploaded image was not analyzed: ${metadata}`);
  console.log("chat uploads an image, analyzes it and shows its thumbnail");
  await chat
    .locator("turbo-cable-stream-source[connected]")
    .first()
    .waitFor({ state: "attached", timeout: 60_000 });
  const before = await chat.locator("body").evaluate(() => {
    const token = document.querySelector('meta[name="csrf-token"]')?.content ?? "";
    const form = new globalThis.FormData();
    form.append("message[body]", "Hello over Action Cable");
    form.append("authenticity_token", token);
    fetch(`${globalThis.location.pathname}/messages`, {
      method: "POST",
      body: form,
      headers: { Accept: "text/vnd.turbo-stream.html" },
    });
    return globalThis.location.href;
  });
  await chat
    .locator(".message", { hasText: "Hello over Action Cable" })
    .waitFor({ timeout: 60_000 });
  if ((await chat.locator("body").evaluate(() => globalThis.location.href)) !== before) {
    throw new Error("chat navigated to show a broadcast message");
  }
  console.log(
    "a message chat did not render appears on the page by Turbo Stream over Action Cable",
  );
  const reloadRoutes = async () => {
    const reload =
      "const drawn = () => Trails.application.routes().namedRoutes.helperNames().filter((name) => /^(trailsServiceBlob|turboRecedeHistoricalLocation)Path$/.test(name)).length; const before = drawn(); await Trails.application.reloadRoutesBang(); `${before} ${drawn()}`";
    const phone = page.viewportSize();
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.locator("#tab-console").click();
    await page.locator("#clear").click();
    await page.locator("#repl-input").evaluate((input, code) => {
      input.value = code;
      input.form.requestSubmit();
    }, reload);
    await page
      .locator(`#console .input[data-text="› ${reload}"]`)
      .last()
      .locator("xpath=following-sibling::div[contains(@class, 'result')]")
      .first()
      .filter({ hasText: /^"?2 2"?$/ })
      .waitFor({ timeout: 60_000 });
    await page.setViewportSize(phone);
    console.log("reloading chat's routes draws the Active Storage and turbo engines' routes again");
  };
  const avatars = await chat.locator("body").evaluate(async () => {
    const images = [...document.querySelectorAll('img[src*="/avatar"]')];
    const srcs = [...new Set(images.map((img) => img.src))];
    const types = await Promise.all(
      srcs.map((src) => fetch(src).then((r) => r.headers.get("content-type") ?? "")),
    );
    return {
      count: srcs.length,
      loaded: types.filter((type) => type.startsWith("image/") && !type.includes("svg")).length,
    };
  });
  if (!avatars.loaded) {
    throw new Error(`chat's seeded files did not load: ${avatars.loaded}/${avatars.count}`);
  }
  console.log(`chat shows ${avatars.loaded} avatars its seed stored through Active Storage`);
  await page.evaluate(() => {
    globalThis.location.hash = "app=chat&file=/app/javascript/entrypoints/application.js";
  });
  await page.waitForFunction(() => document.querySelector("#built-ahead")?.hidden === false, null, {
    timeout: 60_000,
  });
  if (
    !(await page.locator("#delete-file").isDisabled()) ||
    !(await page.locator("#rename-file").isDisabled())
  ) {
    throw new Error("chat's built-ahead files can be renamed or deleted");
  }
  const lines = page.locator("#code .view-lines");
  if (await lines.count()) {
    const before = await lines.innerText();
    await lines.click();
    await page.keyboard.type("x");
    await page.waitForTimeout(500);
    if ((await lines.innerText()) !== before)
      throw new Error("typing in a built-ahead file of chat changed it");
  }
  console.log("chat's built-ahead files open read-only");
  await submit("/session", {}, "delete");
  await chat.locator('input[name="password"]').waitFor({ timeout: 60_000 });
  await chat.locator('input[name="email_address"]').fill("mara@example.com");
  await chat.locator('input[name="password"]').fill("secret123456");
  await chat.locator('button[name="log_in"]').click();
  await chat.locator("#composer, [data-controller~=composer]").first().waitFor({ timeout: 60_000 });
  console.log("chat signs out and signs back in with CSRF");

  const room = await chat
    .locator("body")
    .evaluate(() => /\/rooms\/(\d+)/.exec(globalThis.location.pathname)?.[1] ?? null);
  if (!room) throw new Error("chat did not open a room after sign-in");
  const backToRoom = async () => {
    await page.waitForFunction(
      () =>
        /\/messages$/.test(document.querySelector("#preview")?.contentWindow?.location.pathname),
      null,
      { timeout: 60_000 },
    );
    await chat.locator("body").evaluate(() => {
      globalThis.location.pathname = globalThis.location.pathname.replace(/\/messages$/, "");
    });
    await page.waitForFunction(
      () => {
        const preview = document.querySelector("#preview");
        return (
          !/\/messages$/.test(preview?.contentWindow?.location.pathname) &&
          preview?.contentDocument?.readyState === "complete" &&
          preview.contentDocument.querySelector("#composer, [data-controller~=composer]") != null
        );
      },
      null,
      { timeout: 60_000 },
    );
  };
  await submit(`/rooms/${room}/messages`, { "message[body]": "Hello from the smoke test" });
  await backToRoom();
  await chat
    .locator(".message", { hasText: "Hello from the smoke test" })
    .waitFor({ timeout: 60_000 });
  console.log("chat saves a message sent through a plain form submission");
  await page.waitForFunction(
    () =>
      /(Performed|Error performing) Room::PushMessageJob/.test(
        document.querySelector("#console")?.textContent ?? "",
      ),
    null,
    { timeout: 60_000 },
  );
  const jobErrors = (await page.locator("#console").innerText())
    .split("\n")
    .filter((line) => line.includes("Error performing"));
  if (jobErrors.length > 0) {
    throw new Error(`chat's jobs failed in the tab:\n${jobErrors.join("\n")}`);
  }
  console.log("chat's jobs run in the tab");
  if (signaling) {
    await page.locator("#share-app").click();
    await page.waitForFunction(() => document.querySelector("#share-link").value !== "");
    const link = await page.locator("#share-link").inputValue();
    await page.locator("#share-dialog button[value=close]").click();
    await page.locator("#repl-input").evaluate((input) => {
      input.value =
        'const app = Trails.application; const { call } = app; app.call = function (env) { if (env.PATH_INFO === "/session/new") { app.call = call; env.PATH_INFO = "/no-such-page"; } return call.call(this, env); }; "sign-in held"';
      input.form.requestSubmit();
    });
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#console .result")].some(({ textContent }) =>
        textContent.includes("sign-in held"),
      ),
    );
    const guests = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const guest = await guests.newPage();
    await guest.goto(link);
    const shared = guest.frameLocator("#share-view");
    const guestId = new URL(guest.url()).searchParams.get("tab").slice(2, 10);
    await page.waitForFunction(
      (text) => document.querySelector("#console").textContent.includes(text),
      `Share app guest ${guestId} was not signed in as theo@example.com`,
    );
    await shared
      .locator("#composer, [data-controller~=composer]")
      .first()
      .waitFor({ timeout: 60_000 });
    console.log("a share guest whose sign-in failed is signed in and sent on from the login form");
    const other = await guests.newPage();
    await other.goto(link);
    const direct = other.frameLocator("#share-view");
    await direct
      .locator("#composer, [data-controller~=composer], input[name=password]")
      .first()
      .waitFor({ state: "attached", timeout: 60_000 });
    if (await direct.locator("input[name=password]").count())
      throw new Error("a share guest was shown chat's login form");
    await other.close();
    console.log("a share guest opens chat signed in as a seeded user, with no login form");
    await shared.locator("body").evaluate((_, path) => {
      const at = /^.*?\/preview\/[^/]+/.exec(globalThis.location.pathname)[0];
      if (globalThis.location.pathname !== `${at}${path}`) {
        globalThis.location.pathname = `${at}${path}`;
      }
    }, `/rooms/${room}`);
    await guest.waitForFunction(
      (path) => {
        const view = document.querySelector("#share-view");
        return (
          view.contentWindow.location.pathname.endsWith(path) &&
          view.contentDocument.readyState === "complete"
        );
      },
      `/rooms/${room}`,
      { timeout: 60_000 },
    );
    await shared.locator(".message", { hasText: "Hello from the smoke test" }).waitFor();
    await shared.locator("body").evaluate(() => {
      globalThis.__smokeNotReloaded = true;
    });
    await guest.waitForTimeout(2000);
    const hostEditor = chat.locator("lexxy-editor [contenteditable=true]").first();
    await hostEditor.click();
    await hostEditor.pressSequentially("Hello to the share guest");
    await chat.locator('button[name="send"]').click();
    await shared
      .locator(".message:not([data-pending-message])", { hasText: "Hello to the share guest" })
      .waitFor({ timeout: 60_000 });
    if (!(await shared.locator("body").evaluate(() => globalThis.__smokeNotReloaded === true)))
      throw new Error("the share guest reloaded to see the host's message");
    console.log("a share guest sees the host's chat message by Action Cable, without a reload");
    await guests.close();
    await page.locator("#share-app").click();
    await page.locator("#share-dialog button[value=end]").click();
  }
  const storage = () => page.evaluate(() => document.body.dataset.storage);
  const stored = await storage();
  if (engine !== "webkit" && stored !== "opfs")
    throw new Error(`chat's tab opened its database from ${stored}, not opfs`);
  await page.reload();
  await running(page, 300_000);
  if ((await storage()) !== stored)
    throw new Error(`the reloaded tab opened its database from ${await storage()}, not ${stored}`);
  const kept = chat.locator(".message", { hasText: "Hello from the smoke test" });
  await kept.waitFor({ state: "attached", timeout: 60_000 });
  await kept.waitFor({ timeout: 180_000 });
  console.log("chat keeps its messages after the app restarts in the tab");
  await moonShown();
  console.log("chat still shows the uploaded image after the app restarts in the tab");
  await menu("#reset-files");
  await confirmAndReboot();
  await chat.locator("#composer, [data-controller~=composer]").first().waitFor({ timeout: 60_000 });
  console.log("Reset files keeps chat booting with its built assets");
  await reloadRoutes();
  if (stored === "opfs") {
    await menu("#duplicate-app");
    await page.locator('#app-dialog input[value="all"]').check();
    await page.locator("#app-dialog input[name=name]").fill("Chat fork");
    await Promise.all([page.waitForEvent("load"), page.locator("#app-dialog-ok").click()]);
    await page.locator("#status", { hasText: /^Running$/ }).waitFor({ timeout: 300_000 });
    await chat.locator("#composer, [data-controller~=composer]").first().waitFor();
    console.log("a fork of chat boots with chat's packages and engines");
  }
  if (lateDependencies.length) {
    throw new Error(
      `Vite bundled dependencies after the pages opened; add them to optimizeDeps.include:\n${lateDependencies.join("\n")}`,
    );
  }
  if (overlaps.length) throw new Error(`async context scopes overlapped: ${overlaps[0]}`);
  console.log("no boot, request or socket overlapped another's async context scopes");
  failed = false;
} finally {
  if (failed && failedRequests.length)
    console.log(
      `--- ${failedRequests.length} failed requests ---\n${failedRequests.slice(-40).join("\n")}`,
    );
  const text = await page
    .locator("#console")
    .innerText({ timeout: 5000 })
    .catch(() => null);
  if (text !== null) console.log(`--- console ---\n${text}`);
  else {
    const silence = await bounded(page.evaluate("1"), "page.evaluate", 5000).then(
      () => null,
      (e) => e.message,
    );
    console.log(
      silence === null
        ? "--- the page answers but has no #console; its frames logged ---"
        : `--- the page did not answer (${silence}); its frames logged ---`,
    );
    console.log(consoleMessages.slice(-40).join("\n"));
    if (debug && silence !== null) {
      const stack = await bounded(blockedStack(), "pausing the page", 10_000).catch(
        (e) => `    no stack: ${e.message}`,
      );
      console.log(`--- its main thread was running ---\n${stack}`);
      await bounded(debug.send("Debugger.disable"), "Debugger.disable", 5000).catch((e) =>
        console.error(e.message),
      );
    }
  }
  if (failures && failed) {
    await mkdir(failures, { recursive: true });
    await writeFile(`${failures}/console-${engine}.log`, consoleMessages.join("\n") + "\n");
    await bounded(
      context.tracing.stop({ path: `${failures}/trace-${engine}.zip` }),
      "tracing.stop",
      60_000,
    ).catch((e) => console.error("could not write the trace:", e.message));
  }
  await bounded(browser.close(), "browser.close").catch((e) => console.error(e.message));
  await server?.close();
  await signaling?.dispose();
}
