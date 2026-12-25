import path from "path-browserify";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compiledFileEvaluation, compiledFilesIn } from "@blazetrails/ruby-compat/load";
import { engineModule, seatEngines, type Starter } from "@blazetrails/browser-runtime/engines.ts";
import { FRAMEWORK_ROOT } from "@blazetrails/browser-runtime/package-names.ts";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";
import { engineFiles } from "@blazetrails/browser-runtime/vite";

const root = (pkg: string) => fileURLToPath(new URL(`../../../${pkg}/`, import.meta.url));
const PACKAGES = [
  "devise",
  "devise-i18n",
  "devise-invitable",
  "devise-security",
  "devise-passwordless",
  "activestorage",
  "turbo",
];

async function starter(): Promise<Starter> {
  const files: Starter = { packages: {}, modules: {}, views: {} };
  for (const pkg of PACKAGES) {
    const { modules, views } = await engineFiles(root(pkg));
    for (const file of modules)
      files.modules[`${FRAMEWORK_ROOT}/${pkg}/${file}`] = `/${pkg}/${file}`;
    for (const file of views)
      files.views[`${FRAMEWORK_ROOT}/${pkg}/${file}`] = await readFile(root(pkg) + file, "utf8");
  }
  return files;
}

describe("seatEngines", () => {
  it.each([
    "devise/dist/app/controllers/devise/sessions-controller.js",
    "devise/dist/app/helpers/devise-helper.js",
    "devise/dist/app/mailers/devise/mailer.js",
    "devise/dist/config/locales/en.js",
    "devise/app/views/devise/sessions/new.html.tse",
    "devise-i18n/dist/rails/locales/fr.js",
    "devise-i18n/app/views/devise/sessions/new.html.tse",
    "devise-invitable/dist/app/controllers/devise/invitations-controller.js",
    "devise-invitable/dist/config/locales/de.js",
    "devise-security/dist/app/controllers/devise/password-expired-controller.js",
    "devise-security/dist/config/locales/ja.js",
    "devise-passwordless/dist/app/controllers/devise/magic-links-controller.js",
    "devise-passwordless/dist/app/mailers/devise/passwordless/mailer.js",
    "activestorage/dist/app/models/active-storage/blob.js",
    "activestorage/dist/config/routes.js",
    "turbo/dist/config/routes.js",
    "turbo/app/views/layouts/turbo_rails/frame.html.tse",
  ])("finds %s", async (file) => {
    const vfs = new VirtualFs();
    const load = vi.fn(async (url: string) => ({ url }));
    seatEngines(vfs, await starter(), () => null, load);
    const full = `${FRAMEWORK_ROOT}/${file}`;
    expect(vfs.get(full)?.kind).toBe("file");
    if (file.endsWith(".tse")) expect(vfs.readText(full)).not.toBe("");
    else expect(await compiledFileEvaluation(full)!()).toEqual({ url: `/${file}` });
  });

  it("fetches only the locales in availableLocales", async () => {
    const load = vi.fn(async (_url: string) => ({}));
    let available: string[] | null = ["en", "fr"];
    seatEngines(new VirtualFs(), await starter(), () => available, load);
    const locales = compiledFilesIn(`${FRAMEWORK_ROOT}/devise-invitable/dist/config/locales`);
    expect(locales.length).toBeGreaterThan(20);
    const loadAll = () => Promise.all(locales.map((file) => compiledFileEvaluation(file)!()));
    await loadAll();
    expect(load.mock.calls.map(([url]) => path.basename(url)).sort()).toEqual(["en.js", "fr.js"]);
    available = null;
    load.mockClear();
    await loadAll();
    expect(load).toHaveBeenCalledTimes(locales.length);
  });
});

describe("engineModule", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("points a reloaded engine file's imports at the reloaded engine files", async () => {
    const files: Starter = {
      packages: {},
      modules: { "/gem/a-controller.js": "/assets/a-1.js", "/gem/base.js": "/assets/base-2.js" },
      views: {},
    };
    vi.stubGlobal("location", { href: "http://localhost/runtime.html" });
    const source = 'import{B}from"./base-2.js";import{c}from"./c-3.js";export{B,c};';
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(source)),
    );
    const generationOf = (file: string) => (file === "/gem/base.js" ? 2 : undefined);
    expect(await engineModule(files, "/gem/a-controller.js", "/rt/vfs/", generationOf)).toBe(
      'import{B}from"/rt/vfs/gem/base.js?zeitwerk=2";import{c}from"http://localhost/assets/c-3.js";export{B,c};',
    );
    expect(await engineModule(files, "/app/models/post.ts", "/rt/vfs/", generationOf)).toBeNull();
  });
});
