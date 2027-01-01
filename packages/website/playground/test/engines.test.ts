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
  "devise-webauthn",
  "letter-opener",
  "activestorage",
  "turbo",
];

async function starter(): Promise<Starter> {
  const files: Starter = { packages: {}, modules: {}, views: {}, chunks: {} };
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
    "devise-webauthn/dist/app/controllers/devise/passkeys-controller.js",
    "devise-webauthn/dist/config/locales/en.js",
    "devise-webauthn/app/views/devise/passkeys/new.html.tse",
    "devise-passwordless/dist/app/controllers/devise/magic-links-controller.js",
    "devise-passwordless/dist/app/mailers/devise/passwordless/mailer.js",
    "letter-opener/dist/templates/default.html.tse.js",
    "letter-opener/dist/templates/default.html.tse",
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

  it("fetches a locale file that is not named for its locale", async () => {
    const load = vi.fn(async (url: string) => ({ url }));
    const names = ["defaults.js", "en.models.js", "models.fr.js", "app.js", "devise.ui.js"];
    const modules = Object.fromEntries(names.map((name) => [`/gem/config/locales/${name}`, name]));
    const files: Starter = { packages: {}, modules, views: {}, chunks: {} };
    seatEngines(new VirtualFs(), files, () => ["en"], load);
    for (const file of Object.keys(modules)) await compiledFileEvaluation(file)!();
    expect(load.mock.calls.flat()).toEqual([
      "defaults.js",
      "en.models.js",
      "app.js",
      "devise.ui.js",
    ]);
  });

  it("fetches only the locales in availableLocales", async () => {
    const load = vi.fn(async (_url: string) => ({}));
    let available: string[] | null = ["en", "fr"];
    seatEngines(new VirtualFs(), await starter(), () => available, load);
    const locales = compiledFilesIn(`${FRAMEWORK_ROOT}/devise-invitable/dist/config/locales`);
    expect(locales.length).toBeGreaterThan(20);
    const loadAll = () => Promise.all(locales.map((file) => compiledFileEvaluation(file)!()));
    await loadAll();
    const fetched = load.mock.calls.map(([url]) => path.basename(url)).sort();
    expect(fetched).toEqual(["en.js", "fr.js", "ua.js"]);
    available = null;
    load.mockClear();
    await loadAll();
    expect(load).toHaveBeenCalledTimes(locales.length);
  });
});

describe("engineModule", () => {
  afterEach(() => vi.unstubAllGlobals());

  const files: Starter = {
    packages: {},
    modules: {
      "/gem/a.js": "/assets/a-1.js",
      "/gem/base.js": "/assets/base-2.js",
      "/gem/routes.js": "/assets/routes-4.js",
    },
    views: {},
    chunks: {
      "/gem/base.js": "/assets/base-chunk-3.js",
      "/gem/routes.js": "/assets/routes-chunk-5.js",
    },
  };
  const generationOf = (file: string) => (file === "/gem/base.js" ? 2 : undefined);
  const serve = async (path: string, source: string, search = "?zeitwerk=2") => {
    vi.stubGlobal("location", { href: "http://localhost/runtime.html" });
    const fetched = vi.fn(async (_url: string) => new Response(source));
    vi.stubGlobal("fetch", fetched);
    const js = await engineModule(files, path, "/rt/vfs/", search, generationOf);
    return [js, fetched.mock.calls[0]?.[0]];
  };

  it("points a reloaded engine file's imports at the reloaded engine files", async () => {
    expect(
      await serve(
        "/gem/a.js",
        'import{B}from"./base-2.js";import{c}from"./c-3.js";export{B,c};import("./d-4.js");',
      ),
    ).toEqual([
      'import{B}from"/rt/vfs/gem/base.js?zeitwerk=2";import{c}from"http://localhost/assets/c-3.js";export{B,c};import("http://localhost/assets/d-4.js");',
      "http://localhost/assets/a-1.js",
    ]);
    expect(await serve("/app/models/post.ts", "")).toEqual([null, undefined]);
  });

  it("finds an import after a regexp that holds quotes", async () => {
    const [js] = await serve("/gem/a.js", 'const r=/["\'`]/g;export{y}from"./base-2.js"');
    expect(js).toBe('const r=/["\'`]/g;export{y}from"/rt/vfs/gem/base.js?zeitwerk=2"');
  });

  it("reloads the chunk a built engine file re-exports", async () => {
    const [facade] = await serve("/gem/base.js", 'export{t as Base}from"./base-chunk-3.js"');
    expect(facade).toBe('export{t as Base}from"/rt/vfs/gem/base.js?zeitwerk=2&chunk"');
    const [, url] = await serve("/gem/base.js", "", "?zeitwerk=2&chunk");
    expect(url).toBe("http://localhost/assets/base-chunk-3.js");
  });

  it("reads the chunk of a built engine file first imported with no query", async () => {
    const [facade] = await serve("/gem/base.js", 'export{t as Base}from"./base-chunk-3.js"', "");
    expect(facade).toBe('export{t as Base}from"/rt/vfs/gem/base.js?&chunk"');
    const [, url] = await serve("/gem/base.js", "", "?&chunk");
    expect(url).toBe("http://localhost/assets/base-chunk-3.js");
  });

  it("runs a built routes file's chunk again on each load", async () => {
    const [facade] = await serve("/gem/routes.js", 'import"./routes-chunk-5.js"', "?load=3");
    expect(facade).toBe('import"/rt/vfs/gem/routes.js?load=3&chunk"');
  });
});
