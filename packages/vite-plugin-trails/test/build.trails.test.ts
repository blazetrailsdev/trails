import { execFile, spawn, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const pkg = join(import.meta.dirname, "..");
const trailties = join(pkg, "../trailties");
const vite = join(pkg, "node_modules/vite/bin/vite.js");
const rackup = join(pkg, "node_modules/@blazetrails/rackup/bin/rackup.js");
const racecar = join(pkg, "../activestorage/test/fixtures/files/racecar.jpg");
const PLUGIN = "node_modules/@blazetrails/vite-plugin-trails";

const WITHOUT_VITE = `import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (/\\/node_modules\\/(vite|rollup|esbuild)\\/|\\/vite-plugin-trails\\//.test(resolved.url))
      throw new Error("not installed: " + resolved.url);
    return resolved;
  },
});
`;

const CONFIG = (options: string) => `import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
export default {
  plugins: [trailsPlugin(${options})],
  publicDir: false,
  build: { outDir: "public/assets", rollupOptions: { input: { app: "app/assets/app.css" } } },
};
`;

describe("vite build with a target", () => {
  let root = "";
  let child: ChildProcess | undefined;
  let env: NodeJS.ProcessEnv = {};

  beforeEach(async () => {
    const { NODE_ENV: _node, NODE_PATH: _path, RACK_ENV: _rack, ...inherited } = process.env;
    for (const name of Object.keys(inherited)) if (/^VITEST/.test(name)) delete inherited[name];
    env = { ...inherited, TRAILS_ENV: "test", SECRET_KEY_BASE: "secret" };
    root = join(trailties, "tmp", `build-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await cp(join(trailties, "test/fixtures/boot-app"), root, { recursive: true });
    for (const dir of ["node_modules/@blazetrails", "storage", "app/assets"])
      await mkdir(join(root, dir), { recursive: true });
    for (const [link, target] of [
      [PLUGIN, pkg],
      ["node_modules/@blazetrails/trailties", trailties],
    ])
      await symlink(target, join(root, link));
    await writeFile(join(root, "app/assets/app.css"), "body { color: red }\n");
    await writeFile(join(root, "without-vite.mjs"), WITHOUT_VITE);
  });

  afterEach(async () => {
    if (child !== undefined && child.exitCode === null && child.signalCode === null) {
      const closed = new Promise((resolve) => child!.on("close", resolve));
      child.kill("SIGKILL");
      await closed;
    }
    child = undefined;
    await rm(root, { recursive: true, force: true });
  });

  async function build(options: string, config = CONFIG(options), dir = root): Promise<void> {
    await writeFile(join(root, "vite.config.ts"), config);
    await promisify(execFile)(process.execPath, [vite, "build", dir], { cwd: root, env });
    await rm(join(root, PLUGIN));
    await rm(join(root, "vite.config.ts"));
  }

  const FLAGS = ["--no-experimental-strip-types", "--import", "./without-vite.mjs"];

  it("serves a request under rackup with vite and the plugin absent", async () => {
    await build(`{ target: "node" }`);

    expect((await readdir(join(root, "public/assets/assets"))).join()).toMatch(/^app-.*\.css$/);
    expect(await readdir(join(root, ".trails"))).toContain("entry.generated.js");
    expect((await readdir(join(root, "dist"))).sort()).toEqual([
      ".trails",
      "app",
      "config",
      "server.js",
    ]);

    child = spawn(process.execPath, [...FLAGS, rackup, "dist/server.js", "-p", "0"], {
      cwd: root,
      env,
    });
    let output = "";
    const port = await new Promise<string | undefined>((resolve) => {
      const append = (chunk: unknown) => {
        output += String(chunk);
        const listening = /Listening on http:\/\/[^:]+:(\d+)/.exec(output);
        if (listening) resolve(listening[1]);
      };
      child!.stdout!.on("data", append);
      child!.stderr!.on("data", append);
      child!.on("close", () => resolve(undefined));
    });
    expect(port, output).toBeDefined();

    const origin = `http://localhost:${port}`;
    const setting = await fetch(`${origin}/setting`);
    expect([setting.status, await setting.text()]).toEqual([200, "set at boot"]);
    const page = await fetch(`${origin}/posts/show`);
    expect(page.status, output).toBe(200);
    expect(await page.text()).toContain("<h1>Posts</h1>");
  }, 180_000);

  it("builds every zone into a client bundle", async () => {
    await writeFile(
      join(root, "app/assets/zone.js"),
      `const { TZInfo } = await import("@blazetrails/tzinfo");
const source = TZInfo.DataSource.get();
globalThis.zones = [source.getTimezoneInfo("Europe/London").identifier];
try {
  source.getTimezoneInfo("Nowhere/Special");
} catch (e) {
  globalThis.zones.push(e instanceof TZInfo.InvalidTimezoneIdentifier);
}
globalThis.loadZones = () => import("@blazetrails/tzinfo/data/all");
`,
    );
    const config = CONFIG(`{ target: "node" }`);
    await build(
      "",
      config
        .replace("app/assets/app.css", "app/assets/zone.js")
        .replace("build: {", "build: { modulePreload: false,"),
    );

    const assets = join(root, "public/assets/assets");
    const [file] = (await readdir(assets)).filter((name) => /^app-.*\.js$/.test(name));
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--input-type=module",
      "--eval",
      `const { getBuiltinModule } = process;
process.getBuiltinModule = (id) => (id === "node:module" ? undefined : getBuiltinModule(id));
await import(${JSON.stringify(join(assets, file))});
console.log(JSON.stringify(globalThis.zones));`,
    ]);
    expect(JSON.parse(stdout)).toEqual(["Europe/London", true]);
  }, 180_000);

  it("boots the application from the entry it is given", async () => {
    await mkdir(join(root, "desktop"));
    await writeFile(
      join(root, "desktop/main.ts"),
      `process.env.TRAILS_ENV = "test";
const { Trails } = await import("@blazetrails/trailties");
const { TopLevel } = await import("@blazetrails/ruby-compat");
await import("../config/environment.ts");
const { Post } = await import("../app/models/post.ts");
console.log(JSON.stringify([String(Trails.application.config.root), TopLevel.Post === Post]));
`,
    );
    await build(`{ target: "node", entry: "desktop/main.ts" }`);

    const { stdout } = await promisify(execFile)(
      process.execPath,
      [...FLAGS, "dist/desktop/main.js"],
      { cwd: root, env: { ...env, TRAILS_ENV: "production" } },
    );
    expect(JSON.parse(stdout.trim().split("\n").at(-1)!)).toEqual([root, true]);
  }, 180_000);

  it.each([
    ["the ssr environment", "environments: { ssr: { build: { rollupOptions: %s } } },"],
    ["the top level", ""],
  ])(
    "adds to the externals %s names, through a symlinked root",
    async (_where, ssr) => {
      await writeFile(
        join(root, "app/models/native.ts"),
        'import "../../lib/some-native.js";\nexport class Native {}\n',
      );
      await mkdir(join(root, "lib"));
      await writeFile(join(root, "lib/some-native.js"), "export {};\n");
      const own = "{ external: [/some-native/] }";
      const config = CONFIG(`{ target: "node", entry: "config.ts" }`);
      const link = `${root}-link`;
      await symlink(root, link);
      try {
        await build(
          "",
          ssr === ""
            ? config.replace("rollupOptions: {", "rollupOptions: { external: [/some-native/],")
            : config.replace("publicDir: false,", `publicDir: false,\n  ${ssr.replace("%s", own)}`),
          link,
        );
      } finally {
        await rm(link);
      }

      const read = (file: string) => readFile(join(root, "dist", file), "utf8");
      expect(await read("app/models/native.js")).toMatch(
        /import ["']\.\.\/\.\.\/\.\.\/lib\/some-native\.js["']/,
      );
      expect(await read("server.js")).toContain("Config as Server");
      expect(await read("config/environment.js")).toContain("autoload/install.generated.js");
      expect((await readdir(join(root, "dist"))).sort()).toEqual([
        ".trails",
        "app",
        "config",
        "server.js",
      ]);
    },
    180_000,
  );

  it.each([
    ["a list", '["installed", "linked"]'],
    ["a RegExp", "/^(installed|linked)$/"],
  ])(
    "bundles only the packages noExternal names by %s",
    async (_by, noExternal) => {
      const linked = `${root}-linked`;
      const modules = join(root, "node_modules");
      for (const name of ["installed", "other", "linked"]) {
        const dir = name === "linked" ? linked : join(modules, name);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, "package.json"), JSON.stringify({ name, type: "module" }));
        await writeFile(join(dir, "index.js"), `globalThis.marks = "body of ${name}";\n`);
      }
      await symlink(linked, join(modules, "linked"));
      await writeFile(
        join(root, "app/models/uses.ts"),
        `import "installed";\nimport "linked";\nimport "other";\nexport class Uses {}\n`,
      );
      const config = CONFIG(`{ target: "node" }`);
      const ssr = `environments: { ssr: { resolve: { noExternal: ${noExternal} } } }, publicDir`;
      try {
        await build("", config.replace("publicDir", ssr));
      } finally {
        await rm(linked, { recursive: true });
      }

      const dist = join(root, "dist");
      const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith(".js"));
      const modulesCode = await Promise.all(files.map((f) => readFile(join(dist, f), "utf8")));
      const code = modulesCode.join("\n");
      expect(code.match(/body of \w+/g)!.sort()).toEqual(["body of installed", "body of linked"]);
      const uses = await readFile(join(dist, "app/models/uses.js"), "utf8");
      expect(uses).toMatch(/import ["'][^"']*other[^"']*["']/);
      expect(code).not.toMatch(/from ["']@?installed|import ["'](installed|linked)/);
      expect(code).toMatch(/from ["'][^"']*trailties[^"']*["']/);
    },
    180_000,
  );

  it.each([
    ["cloudflare-worker", "worker/index.ts", "worker.js", ["en", "fr", "ru"]],
    ["serverless-lambda", "serverless/lambda.ts", "handler.mjs", null],
  ])(
    "boots the %s bundle where no application file exists",
    async (target, entry, output, availableLocales) => {
      await mkdir(join(root, entry, ".."), { recursive: true });
      for (const name of ["trails-i18n", "devise-i18n", "pagy"])
        await symlink(join(pkg, "..", name), join(root, "node_modules/@blazetrails", name));
      const application = join(root, "config/application.ts");
      const setting = 'this.config.x.boot.setting = "set at boot";';
      await writeFile(
        application,
        `import "guest";\nimport "@blazetrails/devise-i18n";\n${await readFile(application, "utf8")}`.replace(
          setting,
          `${setting}
    this.config.activeStorage.service = "local";
    this.config.actionMailbox.ingress = "mandrill";
    this.config.i18n.availableLocales = ${JSON.stringify(availableLocales)};`,
        ),
      );
      await writeFile(
        join(root, "config/initializers/pagy.ts"),
        `import { Pagy } from "@blazetrails/pagy";
await Pagy.Calendar.localizeWithTrailsI18nGem("fr");
`,
      );
      const guest = join(root, "node_modules/guest");
      await mkdir(join(guest, "config/initializers"), { recursive: true });
      await writeFile(
        join(guest, "package.json"),
        '{ "name": "guest", "type": "module", "main": "index.js" }',
      );
      await writeFile(
        join(guest, "index.js"),
        `import { createRequire } from "node:module";
import { Dir, TopLevel } from "@blazetrails/ruby-compat";
import { Engine } from "@blazetrails/trailties/engine";
import { Trailtie } from "@blazetrails/trailties/trailtie";
globalThis.guestLookups = [];
try {
  globalThis.guestLookups.push(createRequire(import.meta.url).resolve("sealed/package.json"));
} catch {
  globalThis.guestLookups.push("sealed");
}
try {
  globalThis.guestLookups.push(createRequire(import.meta.filename).resolve("guest/package.json"));
} catch {
  globalThis.guestLookups.push("elsewhere");
}
try {
  globalThis.guestLookups.push(
    createRequire(import.meta.url).resolve("guest/package.json", { paths: [import.meta.dirname] }),
  );
} catch {
  globalThis.guestLookups.push("paths");
}
export class Guest extends Engine {
  static {
    Engine.register(this, import.meta.url);
  }
}
export class GuestTrailtie extends Trailtie {
  static {
    Trailtie.register(this);
    this.initializer("guest-locales", () => {
      TopLevel.I18n.loadPath().push(...Dir.glob(import.meta.dirname + "/translations/*.js"));
    });
  }
}
`,
      );
      const sealed = join(root, "node_modules/sealed");
      await mkdir(sealed);
      await writeFile(join(sealed, "index.js"), "export {};\n");
      await writeFile(
        join(sealed, "package.json"),
        '{ "name": "sealed", "type": "module", "exports": { ".": "./index.js" } }',
      );
      await mkdir(join(guest, "translations"));
      await writeFile(
        join(guest, "translations/fr.js"),
        'export const fr = { guest: { pushed: "depuis le trailtie" } };\n',
      );
      await writeFile(
        join(guest, "config/initializers/guest.js"),
        'globalThis.guestInitializer = "guest initialized";\n',
      );
      await mkdir(join(guest, "config/locales"));
      await writeFile(
        join(guest, "config/locales/guest.js"),
        'export const en = { guest: { hello: "hello from the guest" } };\n',
      );
      await mkdir(join(root, "config/locales/nested"), { recursive: true });
      await writeFile(
        join(root, "config/locales/en.ts"),
        'export const en = { host: { hello: "hello from the host" as string } };\n',
      );
      await writeFile(
        join(root, "config/locales/nested/fr.json"),
        '{ "fr": { "host": { "hello": "bonjour" } } }\n',
      );
      await writeFile(
        join(root, entry),
        `import { rackResponseToFetchResponse, requestToRackEnvWithBody } from "@blazetrails/vite-plugin-trails/runtime";
import { Trails } from "@blazetrails/trailties";
import { File, StringIO, Tempfile, TopLevel, rbModName } from "@blazetrails/ruby-compat";
import { TimeZone } from "@blazetrails/activesupport";
import "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";
process.env.DATABASE_URL = "postgres://localhost/none";
let booted;
const boot = async () => (await import("../.trails/entry.generated.js")).default();
export default {
  async fetch(request) {
    await (booted ??= boot());
    const { pathname } = new URL(request.url);
    if (pathname === "/railties")
      return new Response([...Trails.application.railties()].map((r) => rbModName(r.constructor)).join());
    if (pathname === "/locales") {
      const { I18n } = TopLevel;
      return new Response([I18n.t("guest.hello"), I18n.t("host.hello"), I18n.t("host.hello", { locale: "fr" })].join());
    }
    if (pathname === "/trailtie-locales") {
      const { I18n } = TopLevel;
      return new Response([
        I18n.t("guest.pushed", { locale: "fr" }),
        I18n.t("errors.messages.blank", { locale: "fr" }),
        ...[1, 2, 5].map((count) => I18n.t("datetime.distance_in_words.x_days", { count, locale: "ru" })),
        I18n.t("devise.confirmations.confirmed", { locale: "fr" }),
      ].join());
    }
    if (pathname === "/calendar") {
      const { I18n, Pagy } = TopLevel;
      const zone = TimeZone.find("Etc/UTC");
      const month = new Pagy.Calendar.Month({ period: [zone.local(2021, 2, 21), zone.local(2021, 11, 13)] });
      return new Response(I18n.withLocale("fr", () => month.pageLabel(1)));
    }
    if (pathname === "/zone")
      return new Response(TopLevel.TZInfo.DataSource.get().getTimezoneInfo("Europe/London").identifier);
    if (pathname === "/no-zone") {
      try {
        TopLevel.TZInfo.DataSource.get().getTimezoneInfo("Nowhere/Special");
      } catch (e) {
        return new Response(rbModName(e.constructor));
      }
    }
    if (pathname === "/available")
      return new Response([TopLevel.ActiveStorage.VIPS_AVAILABLE, TopLevel.ActiveStorage.MINIMAGICK_AVAILABLE].join());
    if (pathname === "/variant") {
      const { ActiveStorage } = TopLevel;
      await ActiveStorage.Transformers.loadPath["active_storage/transformers/vips"]();
      const file = await Tempfile.create(["racecar", ".jpg"]);
      file.binmode();
      file.write(new Uint8Array(await request.arrayBuffer()));
      file.rewind();
      const transformer = new ActiveStorage.Transformers.Vips({ resizeToLimit: [100, 100] });
      return transformer.transform(file, { format: "png" }, async (output) => new Response(await File.binreadAsync(output.path())));
    }
    if (pathname === "/guest") return new Response([globalThis.guestInitializer, ...globalThis.guestLookups].join());
    if (pathname === "/stored") {
      const { ActiveStorage } = TopLevel;
      await ActiveStorage.Blob.service.upload("storedkey", new StringIO("stored on disk"));
      const key = { key: "storedkey", disposition: "inline", content_type: "text/plain", service_name: "local" };
      const signed = ActiveStorage.verifier.generate(key, { purpose: "blob_key" });
      request = new Request(new URL("/trails/active_storage/disk/" + signed + "/a.txt", request.url));
    }
    return rackResponseToFetchResponse(await Trails.application.call(await requestToRackEnvWithBody(request)));
  },
};
`,
      );
      await build(
        `{ target: ${JSON.stringify(target)} }`,
        `import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
export default { plugins: [trailsPlugin({ target: ${JSON.stringify(target)} })] };
`,
      );

      const bare = await mkdtemp(join(tmpdir(), "trails-bundle-"));
      await cp(join(root, "dist"), bare, { recursive: true });
      try {
        const files = await readdir(bare);
        expect(files.filter((f) => !f.endsWith(".wasm")).length === 1).toBe(
          target === "cloudflare-worker",
        );
        const codes = await Promise.all(
          files.filter((f) => /\.m?js$/.test(f)).map((f) => readFile(join(bare, f), "utf8")),
        );
        const code = codes.join("\n");
        for (const [name, dir] of [
          ["trails-i18n", "rails/locale"],
          ["trails-i18n", "rails/pluralization"],
          ["trails-i18n", "rails/ordinals"],
          ["trails-i18n", "rails/transliteration"],
          ["devise-i18n", "rails/locales"],
        ]) {
          const shipped = (await readdir(join(pkg, "..", name, "dist", dir)))
            .filter((f) => f.endsWith(".js"))
            .map((f) => f.slice(0, -3));
          const bundled = code.matchAll(
            new RegExp(`"[^"\\n]*/${name}/dist/${dir}/([^/"]+)\\.js": \\(\\) =>`, "g"),
          );
          expect([...bundled].map(([, locale]) => locale).sort()).toEqual(
            shipped.filter((locale) => availableLocales?.includes(locale) ?? true).sort(),
          );
        }
        expect(code.includes("muss ausgefüllt werden")).toBe(availableLocales === null);
        expect(code.includes("Ihre E-Mail-Adresse wurde erfolgreich bestätigt.")).toBe(
          availableLocales === null,
        );
        await writeFile(join(bare, "package.json"), '{ "type": "module" }');
        const script = `import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
if (${target === "cloudflare-worker"}) {
  const compiled = new Map();
  globalThis.compiledWasm = (url) => compiled.get(url);
  process.getBuiltinModule("node:module").createRequire = () => (id) => {
    throw new Error("Module not found: " + id);
  };
  registerHooks({
    load(url, context, next) {
      if (!url.endsWith(".wasm")) return next(url, context);
      compiled.set(url, new WebAssembly.Module(readFileSync(new URL(url))));
      const source = "export default compiledWasm(" + JSON.stringify(url) + ");";
      return { format: "module", shortCircuit: true, source };
    },
  });
}
const { default: { fetch } } = await import(${JSON.stringify(join(bare, output))});
for (const [path, body] of [["/setting", "set at boot"], ["/posts/show", "<h1>Posts</h1>"], ["/trails/action_mailbox/mandrill/inbound_emails", ""], ["/stored", "stored on disk"], ["/guest", "guest initialized,sealed,elsewhere,paths"], ["/locales", "hello from the guest,hello from the host,bonjour"], ["/trailtie-locales", "depuis le trailtie,doit être rempli(e),1 день,2 дня,5 дней,Votre compte a bien été confirmé."], ["/available", "${target !== "cloudflare-worker"},true"], ["/calendar", "fév."], ["/zone", "Europe/London"], ["/no-zone", "TZInfo::InvalidTimezoneIdentifier"], ["/unmatched", "id='route_table'"], ["/railties", ""]]) {
  const response = await fetch(new Request("http://localhost" + path));
  const text = await response.text();
  console.log("served", response.status, text.includes(body));
  if (path === "/railties") console.log("railties", text);
}
if (${target === "serverless-lambda"}) {
  const body = await (await import("node:fs/promises")).readFile(${JSON.stringify(racecar)});
  const response = await fetch(new Request("http://localhost/variant", { method: "POST", body }));
  const png = Buffer.from(await response.arrayBuffer());
  console.log("variant", response.status, png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20));
}
process.exit();`;
        await writeFile(join(bare, "requests.js"), script);
        const { stdout } = await promisify(execFile)(
          process.execPath,
          [join(bare, "requests.js")],
          {
            cwd: target === "serverless-lambda" ? tmpdir() : bare,
            env,
          },
        );
        expect(stdout.match(/^served .*$/gm)).toEqual([
          ...Array<string>(11).fill("served 200 true"),
          "served 404 true",
          "served 200 true",
        ]);
        const variant = /^variant (.*)$/m.exec(stdout)?.[1];
        expect(variant).toBe(target === "serverless-lambda" ? "200 PNG 100 67" : undefined);
        const railties = /^railties (.*)$/m.exec(stdout)![1].split(",");
        expect(railties).toEqual(
          expect.arrayContaining([
            "ActiveStorage::Engine",
            "ActionCable::Engine",
            "ActionMailbox::Engine",
            "ActionText::Engine",
          ]),
        );
      } finally {
        await rm(bare, { recursive: true, force: true });
      }
    },
    240_000,
  );
});
