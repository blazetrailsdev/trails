import { chromium } from "playwright-core";

const base = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(30_000);
const errors = [];
const logged = [];
page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
page.on("console", (message) => logged.push(`[${message.type()}] ${message.text()}`));
page.on("requestfailed", (request) =>
  logged.push(`[${request.failure()?.errorText}] ${request.url()}`),
);
page.on("response", (response) => {
  if (response.status() >= 400) logged.push(`[${response.status()}] ${response.url()}`);
});
const see = (text) => page.getByText(text, { exact: true }).waitFor();
const heading = (name) => page.getByRole("heading", { name, exact: true }).waitFor();

try {
  // `bin/trails build --watch` may still be rebuilding the layout that
  // `inertia:install` edited: the first request after it has to show it.
  for (let tries = 1; ; tries++) {
    await page.goto(`${base}/inertia-example`);
    try {
      await page.getByAltText("Inertia logo").waitFor({ timeout: 10_000 });
      break;
    } catch (error) {
      if (tries === 6) throw error;
    }
  }
  await page.getByText("Trails version:").waitFor();

  await page.goto(`${base}/notes`);
  await heading("Notes");
  if (process.argv.includes("--tailwind")) {
    const size = await page
      .locator("h1")
      .evaluate((h1) => `${h1.computedStyleMap().get("font-size")}`);
    if (size !== "36px") throw new Error(`Tailwind's text-4xl rendered at ${size}`);
  }
  await page.getByRole("link", { name: "New note" }).click();
  await heading("New note");
  await page.getByLabel("Body").fill("first draft");
  await page.getByRole("button", { name: "Create Note" }).click();
  await see("Note was successfully created.");
  await page.getByText("first draft").waitFor();

  await page.getByRole("link", { name: "Edit this note" }).click();
  await heading("Editing note");
  await page.getByLabel("Body").fill("second draft");
  await page.getByRole("button", { name: "Update Note" }).click();
  await see("Note was successfully updated.");
  await page.getByText("second draft").waitFor();

  await page.getByRole("button", { name: "Destroy this note" }).click();
  await see("Note was successfully destroyed.");
  await heading("Notes");
  if (await page.getByText("second draft").count()) throw new Error("the note is still listed");
  if (errors.length) throw new Error(`the page raised:\n${errors.join("\n")}`);
} catch (error) {
  const text = await page.innerText("body", { timeout: 1000 }).catch(() => "");
  console.error([`failed at ${page.url()}`, text, ...errors, ...logged].join("\n"));
  throw error;
} finally {
  await browser.close();
}
console.log("the Inertia pages rendered, and a note was created, edited and destroyed");
