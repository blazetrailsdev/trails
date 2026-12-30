import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { IO } from "./build-templates.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = path.join(REPO_ROOT, "packages");
const run = promisify(execFile);

const manifest = (dir: string) =>
  JSON.parse(readFileSync(path.join(PACKAGES, dir, "package.json"), "utf8")) as {
    files: string[];
    scripts?: Record<string, string>;
  };
const withDirectory = (rel: string) =>
  readdirSync(PACKAGES).filter(
    (dir) =>
      existsSync(path.join(PACKAGES, dir, rel)) &&
      existsSync(path.join(PACKAGES, dir, "package.json")),
  );

/** Evaluates a module in plain node and answers what it logs last, as JSON. */
async function plainNode(source: string): Promise<unknown> {
  const { stdout } = await run(process.execPath, ["--input-type=module", "-e", source], {
    cwd: path.join(PACKAGES, "trailties"),
    env: { ...process.env, NODE_ENV: "production", TRAILS_ENV: "production" },
  });
  return JSON.parse(stdout.trim().split("\n").at(-1)!);
}

const dist = (rel: string) => JSON.stringify(pathToFileURL(path.join(PACKAGES, rel)).href);

const VIEWS = {
  devise: {
    engine: "dist/trails.js",
    template: "devise/mailer/password-change",
    helpers: `{ resource: { email: "a@example.org" } }`,
    text: "Hello a@example.org!",
  },
  lexxy: {
    engine: "dist/lexxy/engine.js",
    template: "action-text/attachables/_remote_video",
    locals: `{ remote_video: { url: "/a.mp4", contentType: "video/mp4", width: 1, height: 2 } }`,
    text: '<source src="/a.mp4"',
  },
  actionmailbox: {
    engine: "dist/engine.js",
    template: "layouts/trails/conductor",
    text: "Trails Conductor:",
  },
  turbo: {
    engine: "dist/engine.js",
    template: "layouts/turbo_rails/frame",
    helpers: `{ csrfMetaTags: () => "" }`,
    text: "<body>",
  },
};

const MIGRATIONS = {
  activestorage: "create_active_storage_tables",
  actiontext: "create_action_text_tables",
  actionmailbox: "create_action_mailbox_tables",
};

describe("engine packages", () => {
  it("build and publish the compiled views their engine root resolves to", () => {
    const packages = withDirectory("app/views");
    expect(packages).toEqual(expect.arrayContaining(Object.keys(VIEWS)));
    for (const dir of packages) {
      const { files, scripts } = manifest(dir);
      expect(files, dir).toEqual(expect.arrayContaining([".trails", "app"]));
      expect(scripts?.["build:templates"], dir).toContain(
        "trails-tsc-views build --views app/views --in-place",
      );
      expect(IO[`${dir} build:templates`].outputs, dir).toContain(".trails");
    }
  });

  it("ship no path of the checkout they were built in", () => {
    for (const dir of withDirectory("app/views")) {
      const views = path.join(PACKAGES, dir, ".trails/views");
      for (const file of readdirSync(views, { recursive: true, encoding: "utf8" }))
        if (file.endsWith(".js"))
          expect(readFileSync(path.join(views, file), "utf8"), `${dir}/${file}`).not.toContain(
            REPO_ROOT,
          );
    }
  });

  it("publish the migration sources their engine copies", () => {
    const packages = withDirectory("lib/db/migrate");
    expect(packages.sort()).toEqual(Object.keys(MIGRATIONS).sort());
    for (const dir of packages) expect(manifest(dir).files, dir).toContain("lib/db");
  });

  describe("packed", () => {
    let dir: string;
    const packed = (name: string) => path.join(dir, name, "package");

    beforeAll(async () => {
      dir = await mkdtemp(path.join(tmpdir(), "engine-packages-"));
      const names = [...new Set([...Object.keys(VIEWS), ...Object.keys(MIGRATIONS)])];
      await Promise.all(
        names.map(async (name) => {
          const target = path.join(dir, name);
          await mkdir(target);
          const { stdout } = await run(
            "npm",
            ["pack", "--ignore-scripts", "--json", "--pack-destination", target],
            { cwd: path.join(PACKAGES, name), maxBuffer: 64 * 1024 * 1024 },
          );
          const [{ filename }] = JSON.parse(stdout) as [{ filename: string }];
          await run("tar", ["-xzf", path.join(target, filename), "-C", target]);
          await symlink(
            path.join(PACKAGES, name, "node_modules"),
            path.join(packed(name), "node_modules"),
          );
        }),
      );
    }, 120_000);

    afterAll(() => rm(dir, { recursive: true, force: true }));

    for (const [name, view] of Object.entries(VIEWS)) {
      it(`render a view of ${name} in production, from the workspace and from the tarball`, async () => {
        const { engine, template, helpers, locals, text } = {
          helpers: "{}",
          locals: "{}",
          ...view,
        };
        for (const root of [path.join(PACKAGES, name), packed(name)]) {
          const [file, html] = (await plainNode(`
            await import(${dist("trailties/dist/index.js")});
            const { Base, LookupContext } = await import(${dist("actionview/dist/index.js")});
            const { Nokogiri } = await import(${dist("nokogiri/dist/namespaces.js")});
            await Nokogiri.loadPath["nokogiri/extension"]();
            const engines = Object.values(await import(${JSON.stringify(pathToFileURL(path.join(root, engine)).href)}));
            const Engine = engines.find((value) => typeof value?.instance === "function");
            const views = Engine.instance().paths().get("app/views").existent();
            const context = new LookupContext(views);
            const view = new (Base.withEmptyTemplateCache())(context, {}, null);
            Object.assign(view, ${helpers});
            const template = context.find(${JSON.stringify(template)}, [], false, Object.keys(${locals}));
            console.log(JSON.stringify([template.identifier, String(await template.render(view, ${locals}, null, {}, () => ""))]));
          `)) as [string, string];
          expect(file.startsWith(`${root}/app/views/`), file).toBe(true);
          expect(html).toContain(text);
        }
      }, 60_000);
    }

    for (const [name, migration] of Object.entries(MIGRATIONS)) {
      it(`install the authored migrations of ${name}`, async () => {
        const copies = (await plainNode(`
          import { readFileSync } from "node:fs";
          await import(${dist("trailties/dist/index.js")});
          const { Migration } = await import(${dist("activerecord/dist/migration.js")});
          const { Engine } = await import(${JSON.stringify(pathToFileURL(path.join(packed(name), "dist/engine.js")).href)});
          const [source] = Engine.instance().paths().get("db/migrate").existent();
          const destination = ${JSON.stringify(path.join(dir, `${name}-app`))};
          const copied = await Migration.copy(destination, { ${name}: source });
          console.log(JSON.stringify(copied.map(({ filename }) => [filename, readFileSync(filename, "utf8")])));
        `)) as [string, string][];
        const [file, source] = copies.find(([copy]) =>
          copy.replaceAll("-", "_").includes(migration),
        )!;
        expect(path.extname(file)).toBe(".ts");
        expect(source).toContain("import");
        for (const [, body] of copies) expect(body).not.toContain("sourceMappingURL");
      }, 60_000);
    }
  });
});
