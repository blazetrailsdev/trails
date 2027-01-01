import { DECLARED_ONLY } from "./declared-only.ts";
import { smokeDevisePlugins } from "./smoke-devise-plugins.mjs";
import { smokeDeviseWebauthn } from "./smoke-devise-webauthn.mjs";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00];
const LETTER = /\/preview\/[^/]+\/tmp\/letter-opener\/\d+_\d+_[0-9a-f]{7}\/rich\.html$/;
const SIGN_UP_MS = 1000;

/**
 * Boots the Devise gallery, and signs up through the message it sends, with new
 * tabs blocked and not. Then checks how the playground opens the messages of its
 * `/letter-opener` page, which needs no account.
 */
export async function smokeDevise({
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
  type: edit,
  shares,
  shot,
  shots,
  colorScheme,
  opened,
}) {
  await page.goto("about:blank");
  const logged = consoleMessages.length;
  const openedAt = Date.now();
  await page.goto(`${url.split("#")[0]}#app=devise`, { waitUntil: "commit" });
  await running(page);
  const app = page.frameLocator("#preview");
  await app.locator("h1", { hasText: "Devise gallery" }).waitFor();
  console.log(`the Devise gallery boots, in ${Date.now() - openedAt}ms`);
  await page.locator("#editor-path", { hasText: "/classic-account-controller.ts" }).waitFor();
  await opened();
  const problems = page.locator("#problems");
  const checkedSinceBoot = async () => {
    await page.waitForFunction(
      () => {
        const { src } = document.querySelector("#runtime-holder iframe");
        const { dataset, ariaBusy } = document.querySelector("#problems");
        return (
          ariaBusy === "false" &&
          dataset.checkedSession === new URL(src).searchParams.get("session")
        );
      },
      null,
      { timeout: 90_000 },
    );
    return await problems.getAttribute("data-files");
  };
  const troubled = await checkedSinceBoot();
  if (troubled !== "") throw new Error(`the unedited gallery has type problems in: ${troubled}`);
  console.log("the editor shows no problems in the unedited gallery");
  await shot("devise");
  await page.locator("#autorun").uncheck();
  const classic = await source();
  await edit(classic.replace("this.currentUser()", "this.currentUsr()"));
  await problems
    .locator("button.warning", { hasText: "Property 'currentUsr' does not exist" })
    .waitFor({ timeout: 90_000 });
  await edit(classic);
  await problems.waitFor({ state: "hidden", timeout: 90_000 });
  await page.locator("#autorun").check();
  console.log("a misspelled Devise helper is a problem in the editor");

  const visit = async (path) => {
    await page.locator("#url").evaluate((address, value) => {
      address.value = value;
      address.form.requestSubmit();
    }, path);
  };
  await page.locator("#routes").click();
  await app.locator("body", { hasText: "/users/sign-in" }).waitFor();
  await app.locator("a[data-source^='/config/routes.ts:']").first().waitFor();
  if (await app.locator(".route_row td:last-child", { hasText: "://" }).count())
    throw new Error("the routes page shows the URL of a bundled script as a route's source");
  console.log("the Routes button lists the gallery's routes, linked to their source");

  const flash = (text) => app.locator(".flash", { hasText: text }).waitFor();
  const submitUser = async (fields, view = app) => {
    for (const [name, value] of Object.entries(fields)) {
      await view.locator(`form#new_user input[name='user[${name}]']`).fill(value);
    }
    await view.locator("form#new_user input[type=submit]").click();
  };
  const mail = page.locator("#mail");
  const notices = mail.locator("li span");
  const signUp = async (account, warm = false) => {
    await visit("/users/sign-up");
    await submitUser({ ...account, passwordConfirmation: account.password });
    await flash("A message with a confirmation link has been sent");
    const ms = await app
      .locator("body")
      .evaluate(() => globalThis.performance.getEntriesByType("navigation")[0].responseEnd);
    console.log(`the gallery answers a sign-up in ${Math.round(ms)}ms`);
    if ((dist || warm) && ms >= SIGN_UP_MS)
      throw new Error(`a sign-up took ${ms}ms, not under ${SIGN_UP_MS}`);
  };
  const confirmAndSignIn = async (message, account) => {
    await message.waitForURL(LETTER, { waitUntil: "commit" });
    await message.frameLocator("iframe").locator("a", { hasText: "Confirm my account" }).click();
    await message
      .locator(".flash", { hasText: "Your email address has been successfully confirmed" })
      .waitFor();
    await submitUser(account, message);
    await message.locator(".flash", { hasText: "Signed in successfully" }).waitFor();
    await message.locator(".account", { hasText: account.email }).waitFor();
    await message.close();
  };
  const signOut = async (account) => {
    await visit("/classic-account");
    await app.locator("h1", { hasText: "Classic account" }).waitFor();
    await app.locator(".account", { hasText: account.email }).waitFor();
    await app.locator(".account button").click();
    await flash("Signed out successfully");
  };

  const blocked = { email: "grace@example.com", password: "compilers" };
  await page.evaluate(() => {
    globalThis.smokeOpen = globalThis.open;
    globalThis.open = () => null;
  });
  await signUp(blocked);
  await notices.filter({ hasText: "Email sent: Confirmation instructions" }).waitFor();
  await page.evaluate(() => (globalThis.open = globalThis.smokeOpen));
  const [listedMessage] = await Promise.all([
    context.waitForEvent("page"),
    mail.getByRole("button", { name: "Open" }).click(),
  ]);
  await confirmAndSignIn(listedMessage, blocked);
  if (await notices.count()) throw new Error("the notice still lists a message that was opened");
  await signOut(blocked);
  console.log("with new tabs blocked, a sign-up is confirmed and signed in from the notice");

  const account = { email: "ada@example.com", password: "analytical" };
  const [confirmation] = await Promise.all([context.waitForEvent("page"), signUp(account, true)]);
  if (await notices.count()) throw new Error("a sign-up whose message opened shows a notice");
  await confirmation.waitForURL(LETTER, { waitUntil: "commit" });
  await confirmation.frameLocator("iframe").locator("a").waitFor();
  if (shots) {
    await confirmation.setViewportSize({ width: 800, height: 280 });
    await confirmation.screenshot({ path: `${shots}/devise-message-${colorScheme}.png` });
  }
  await confirmAndSignIn(confirmation, account);
  await signOut(account);

  await visit("/developer-sign-in");
  await app.locator("button", { hasText: "Sign in with Developer" }).click();
  await app.locator("input[name=email]").fill("linus@example.com");
  await app.locator("button[type=submit]").click();
  await flash("Successfully authenticated from Developer account.");
  await signOut({ email: "linus@example.com" });
  console.log("OmniAuth's developer strategy signs in, under the preview's path");

  const submitTwoFactor = async (fields) => {
    const form = app.locator("form#new_two_factor_user");
    for (const [name, value] of Object.entries(fields)) {
      await form.locator(`input[name='two_factor_user[${name}]']`).fill(value);
    }
    await form.locator("input[type=submit]").click();
  };
  const signInWithCode = async (otpAttempt, message) => {
    await visit("/two-factor-users/sign-in");
    await submitTwoFactor({ ...account, otpAttempt });
    await flash(message);
  };
  const demoCode = async (row) => {
    await visit("/two-factor");
    await app.locator(".demo button", { hasText: "Show my code" }).click();
    return await app.locator(".otp code").nth(row).textContent();
  };
  await visit("/two-factor-users/sign-up");
  await submitTwoFactor({ ...account, passwordConfirmation: account.password });
  await app.locator("button", { hasText: "Set up two-factor" }).click();
  await app.locator(".qr-code svg path").waitFor();
  const otp = await demoCode(0);
  await visit("/two-factor");
  await app.locator("input[name=otpAttempt]").fill(otp);
  await app.locator("input[value='Turn on two-factor']").click();
  const backupCode = await app.locator(".backup-codes code").first().textContent();
  await signOut(account);
  await signInWithCode("", "Invalid email, password or code.");
  await signInWithCode(await demoCode(1), "Signed in successfully");
  await signOut(account);
  await signInWithCode(backupCode, "Signed in successfully");
  await signOut(account);
  await signInWithCode(backupCode, "Invalid email, password or code.");
  console.log("two-factor turns on by a code, then a sign-in needs a new one or a backup code");

  const sent = async (action) => {
    const [message] = await Promise.all([context.waitForEvent("page"), action()]);
    await message.waitForURL(LETTER, { waitUntil: "commit" });
    return message;
  };
  await smokeDevisePlugins({ app, visit, flash, sent, signOut });

  await visit("/users/sign-in");
  await submitUser(account);
  await flash("Signed in successfully");
  await app.locator(".account", { hasText: account.email }).waitFor();
  console.log("a sign-up opens its message, whose link confirms the account and signs in");

  const evaluate = async (code) => {
    const results = page.locator("#console .result, #console .input ~ .error");
    const count = await results.count();
    await page.locator("#repl-input").fill(code);
    await page.locator("#repl-input").press("Enter");
    const result = results.nth(count);
    await result.waitFor();
    const text = await result.getAttribute("data-text");
    if ((await result.getAttribute("data-level")) === "error") throw new Error(`${code}: ${text}`);
    return JSON.parse(text);
  };
  const pkgBase = () =>
    page.evaluate(() => {
      const { searchParams } = new URL(document.querySelector("#runtime-holder iframe").src);
      const base = new URL(".", globalThis.location.href).pathname;
      return `${base}rt/${searchParams.get("tab")}/${searchParams.get("session")}/pkg/`;
    });
  let rt = await pkgBase();
  const imported = (name) => `(await import("${rt}${encodeURIComponent(`@blazetrails/${name}`)}"))`;
  const engines = await evaluate(
    `(async () => {
      const { I18n } = ${imported("activesupport")};
      const { constGet } = ${imported("ruby-compat/variable")};
      const { TopLevel } = ${imported("ruby-compat/object")};
      const missing = [];
      for (const [key, locale] of [
        ["devise.failure.invalid", "en"],
        ["devise.sessions.new.sign_in", "fr"],
        ["devise.invitations.send_instructions", "de"],
        ["devise.password_expired.updated", "ja"],
        ["devise.failure.magic_link_invalid", "es"],
        ["devise.failure.passkey_not_found", "en"],
        ["errors.messages.too_short.other", "ja"],
      ]) if (I18n.t(key, { locale, default: "" }) === "") missing.push(locale + "." + key);
      for (const name of [
        "SessionsController",
        "InvitationsController",
        "PasswordExpiredController",
        "MagicLinksController",
        "PasskeysController",
        "Mailer",
        "Passwordless::Mailer",
      ]) {
        let found = constGet(TopLevel, "Devise");
        for (const part of name.split("::")) found = await constGet(found, part);
        if (typeof found !== "function") missing.push(name);
      }
      return missing;
    })()`,
  );
  if (engines.length) throw new Error(`the gallery is missing ${engines.join(", ")}`);
  console.log("each Devise engine's locales translate, and its controllers and mailers autoload");

  await smokeDeviseWebauthn({
    context,
    page,
    app,
    engine,
    dist,
    requestedUrls,
    evaluate,
    imported,
    visit,
    flash,
  });

  for (const name of DECLARED_ONLY.devise) {
    await visit(`/${name.replace("@blazetrails/omniauth-", "")}-setup`);
    await app.locator("pre", { hasText: `"${name}"` }).waitFor();
  }
  const shownOnly = DECLARED_ONLY.devise.map((name) => name.replace("@blazetrails/", ""));
  const shownUrl = new RegExp(`(${shownOnly.join("|")})(?![\\w-])`);
  for (const requested of requestedUrls) {
    const chunk = dist && /\/assets\/[^?]+\.js$/.test(requested);
    const code = chunk ? await (await fetch(requested)).text() : "";
    if (shownUrl.test(requested) || /OmniAuth::Strategies::(?!Developer\b)\w/.test(code))
      throw new Error(`the gallery fetched a package it only shows: ${requested}`);
  }
  console.log("the provider setup pages open, and fetch none of the packages");

  const opener = dist ? /\/assets\/main-[\w-]+\.js$/ : /\/src\/host\/mail\.ts$/;
  const errors = consoleMessages
    .slice(logged)
    .filter(
      (line) =>
        line.startsWith("[error]") &&
        !/\/(two-factor-users|passkey-users|admins)\/sign-in: Failed to load resource: .* 422 /.test(
          line,
        ) &&
        !(opener.test(line.split(": Failed to load resource:")[0]) && line.includes(" 422 ")) &&
        !(
          engine === "firefox" &&
          /\/sw\.js: \[JavaScript Error: "Failed to load ‘’\. A ServiceWorker intercepted/.test(
            line,
          )
        ),
    );
  if (errors.length) throw new Error(`the gallery logged errors:\n${errors.join("\n")}`);
  console.log("the gallery logs no error");

  await page.locator("#autorun").uncheck();
  await page.locator("#tree .file", { hasText: /^\s*application-controller\.ts\s*$/ }).click();
  await page.locator("#editor-path", { hasText: "/application-controller.ts" }).waitFor();
  const controller = await source();
  await visit("/teammates/sign-in");
  await app.locator("form#new_teammate").waitFor();
  const shows = async (edited) => {
    const notice = app.locator(".flash", { hasText: "Edited while running" });
    for (let attempt = 0; ; attempt++) {
      await app.locator("html").evaluate((html) => html.setAttribute("data-stale", ""));
      await page.locator("#reload").click();
      await app.locator("html:not([data-stale]) form#new_teammate").waitFor();
      if ((await notice.count()) > 0 === edited) return;
      if (attempt === 15) throw new Error("a Devise page kept the old ApplicationController");
      await page.waitForTimeout(500);
    }
  };
  const restarts = await page.locator("#runtime-holder iframe").getAttribute("src");
  await edit(
    controller.replace(
      "extends ActionController.Base {\n",
      `extends ActionController.Base {
  static {
    this.beforeAction(async function (this: ApplicationController) {
      (await this.flash).now.set("notice", "Edited while running");
    });
  }
`,
    ),
  );
  await shows(true);
  await edit(controller);
  await shows(false);
  if ((await page.locator("#runtime-holder iframe").getAttribute("src")) !== restarts)
    throw new Error("the app restarted instead of reloading");
  await page.locator("#autorun").check();
  console.log("a Devise page shows an edit to ApplicationController without a restart");

  const sendDemo = async (view = app) => {
    await view.locator(".demo button", { hasText: "Send me a message" }).click();
    await view.locator(".flash", { hasText: "Message sent" }).waitFor();
  };
  await visit("/letter-opener");
  const [letter] = await Promise.all([context.waitForEvent("page"), sendDemo()]);
  await letter.waitForURL(LETTER, { waitUntil: "commit" });
  await letter.locator("a", { hasText: "View plain text version" }).waitFor();
  const status = (target, path) =>
    target.evaluate(async (path) => {
      const response = await fetch(new URL(path, globalThis.location.href));
      const bytes = [...new Uint8Array(await response.arrayBuffer())];
      return [response.status, response.headers.get("content-type"), bytes];
    }, path);
  if ((await letter.title()) !== "Hello from the Devise gallery")
    throw new Error(`the message's tab is titled ${await letter.title()}`);
  if (await notices.count()) throw new Error("a message whose tab opened shows a notice");
  console.log("a message opens in a new tab, and shows no notice");

  const [, type] = await status(letter, "rich.html");
  if (type !== "text/html; charset=utf-8") throw new Error(`a message is served as ${type}`);
  for (const path of ["..%2F..%2F..%2Fconfig%2Fdatabase.ts", "%2Fconfig%2Fdatabase.ts", "../"]) {
    const [code] = await status(letter, path);
    if (code !== 404) throw new Error(`the preview answered ${code} for ${path}`);
  }
  await letter.locator("a", { hasText: "View plain text version" }).click();
  await letter.waitForURL(/\/plain\.html$/, { waitUntil: "commit" });
  await letter.locator("#message_body a").click();
  await letter.locator(".account", { hasText: account.email }).waitFor();
  console.log("a message links to its text version, and its link opens signed in, in the same tab");
  await letter.close();

  await page.evaluate(() => {
    globalThis.smokeOpen = globalThis.open;
    globalThis.open = () => null;
  });
  await evaluate(
    `(async () => {
      const { Base } = ${imported("actionmailer")};
      class SmokeMailer extends Base {
        async note(subject) {
          this.attachments().set("pixel.png", new Uint8Array(${JSON.stringify(PNG)}));
          await this.mail({ from: "a@example.com", to: "b@example.com", subject, body: "Hello" });
        }
      }
      for (const subject of ["First <b>note</b>", "Second note"])
        await SmokeMailer.note(subject).deliverNow();
      return true;
    })()`,
  );
  const listed = ["Email sent: First <b>note</b>", "Email sent: Second note"];
  await notices.nth(1).waitFor();
  if (JSON.stringify(await notices.allTextContents()) !== JSON.stringify(listed))
    throw new Error(`the notice lists ${await notices.allTextContents()}`);
  if ((await mail.getAttribute("role")) !== "status")
    throw new Error("the notice is not announced");
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await mail.boundingBox();
  if (!box || box.x < 0 || box.y < 0 || box.x + box.width > 390 || box.y + box.height > 844)
    throw new Error(`the notice does not fit a phone: ${JSON.stringify(box)}`);
  await shot("mail-notice");
  await page.setViewportSize(viewport);
  console.log("blocked messages are listed in one notice, which fits a phone");

  await page.evaluate(() => (globalThis.open = globalThis.smokeOpen));
  const [note] = await Promise.all([
    context.waitForEvent("page"),
    mail.locator("li", { hasText: "Second note" }).getByRole("button", { name: "Open" }).click(),
  ]);
  await note.locator("a", { hasText: "pixel.png" }).waitFor();
  await mail.getByRole("button", { name: "Dismiss" }).click();
  if (await mail.locator("*").count()) throw new Error("the notice was not dismissed");
  console.log("the notice opens a message, and can be dismissed");

  await page.locator("#run").click();
  await page.locator("#status", { hasText: "Running" }).waitFor({ state: "detached" });
  await running(page);
  await note.reload();
  const href = await note.locator("a", { hasText: "pixel.png" }).getAttribute("href");
  const attachment = JSON.stringify(await status(note, href));
  if (attachment !== JSON.stringify([200, "image/png", PNG]))
    throw new Error(`after a restart, the attachment is ${attachment}`);
  const stored = await page.evaluate(() => JSON.stringify(globalThis.localStorage));
  if (stored.includes("tmp/letter-opener/")) throw new Error("localStorage holds a message");
  console.log("a message and its attachment still open after Restart");
  const path = new URL(note.url()).pathname.replace(/^.*(?=\/tmp\/)/, "");
  await note.close();

  if (!shares) return;
  await page.locator("#share-app").click();
  await page.waitForFunction(() => document.querySelector("#share-link").value !== "");
  const link = await page.locator("#share-link").inputValue();
  await page.locator("#share-dialog button[value=close]").click();
  const guests = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const guest = await guests.newPage();
  await guest.goto(link);
  const view = guest.frameLocator("#share-view");
  await view.locator("a", { hasText: "see how mail opens" }).click();
  const pages = context.pages().length;
  await sendDemo(view);
  rt = await pkgBase();
  await notices.filter({ hasText: "Hello from the Devise gallery" }).waitFor();
  await evaluate(
    `(async () => {
      const { constGet } = ${imported("ruby-compat/variable")};
      const { TopLevel } = ${imported("ruby-compat/object")};
      await (await constGet(TopLevel, "DemoMailer")).hello().deliverLater();
      return true;
    })()`,
  );
  await notices.filter({ hasText: "Hello from the Devise gallery" }).nth(1).waitFor();
  await sendDemo();
  await notices.filter({ hasText: "Hello from the Devise gallery" }).nth(2).waitFor();
  if (context.pages().length !== pages) throw new Error("a share guest opened a tab for the host");
  const code = await view.locator("body").evaluate(async (_, path) => {
    const root = /^.*?\/preview\/[^/]+/.exec(globalThis.location.pathname)[0];
    return (await fetch(`${root}${path}`)).status;
  }, path);
  if (code !== 404) throw new Error(`a share guest read a message: ${code}`);
  console.log("once a share guest uses the app, a request's or a job's message opens no tab");
  await page.locator("#run").click();
  await page.locator("#status", { hasText: "Running" }).waitFor({ state: "detached" });
  await running(page);
  await app.locator(".demo button").waitFor();
  await view.locator("body").evaluate(() => {
    const root = /^.*?\/preview\/[^/]+/.exec(globalThis.location.pathname)[0];
    const socket = new globalThis.WebSocket(
      `${globalThis.location.origin.replace(/^http/, "ws")}${root}/cable`,
    );
    return new Promise((resolve) => (socket.onclose = resolve));
  });
  await sendDemo();
  await notices.filter({ hasText: "Hello from the Devise gallery" }).nth(3).waitFor();
  if (context.pages().length !== pages) throw new Error("a guest's socket left the app unshared");
  console.log("a share guest who only opens a socket counts as using the app");
  await guests.close();
  await page.locator("#share-app").click();
  await page.locator("#share-dialog button[value=end]").click();
}
