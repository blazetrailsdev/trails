import { Open3, getProcessAdapter } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { withFiles } from "./support/loader-test.js";

const MAIN = `
import { writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

const root = new URL("./app/", import.meta.url).href;
const once = new URL("./app/once.ts", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = nextResolve(specifier, context);
    const generation = context.parentURL && new URL(context.parentURL).searchParams.get("zeitwerk");
    const managed = resolved.url.startsWith(root) && resolved.url !== once;
    if (!generation || !managed) return resolved;
    const url = new URL(resolved.url);
    url.searchParams.set("zeitwerk", generation);
    return { ...resolved, url: url.href };
  },
});

async function run() {
const first = await import(root + "post.ts");
writeFileSync(new URL(root + "application-record.ts"), "export class ApplicationRecord { static edited = true; }\\n" + globalThis.tail);
const second = await import(root + "post.ts?zeitwerk=2");
const lazy = await second.Post.lazy();

console.log(JSON.stringify({
  evaluated: globalThis.evaluated,
  newPost: first.Post !== second.Post,
  newParent: Object.getPrototypeOf(first.Post) !== Object.getPrototypeOf(second.Post),
  editedSource: second.Post.edited === true,
  cycle: second.Post.Comment.Post() === second.Post,
  framework: first.Post.framework === second.Post.framework,
  once: first.Post.Once === second.Post.Once,
  lazy,
}));
}
`;

const TAIL = `(globalThis.evaluated ??= []).push(import.meta.url.split("/").pop());`;

const FILES: [string, string][] = [
  ["main.mjs", `${MAIN}\nglobalThis.tail = ${JSON.stringify(TAIL)};\n${TAIL}\nawait run();`],
  ["framework.mjs", `export const framework = {};\n${TAIL}`],
  ["app/application-record.ts", `export class ApplicationRecord {}\n${TAIL}`],
  ["app/once.ts", `export class Once {}\n${TAIL}`],
  ["app/lazy.ts", `export const url = import.meta.url.split("/").pop();\n${TAIL}`],
  [
    "app/comment.ts",
    `import { Post } from "./post.ts";
export class Comment { static Post = () => Post; }
${TAIL}`,
  ],
  [
    "app/post.ts",
    `import { framework } from "../framework.mjs";
import { ApplicationRecord } from "./application-record.ts";
import { Comment } from "./comment.ts";
import { Once } from "./once.ts";
export class Post extends ApplicationRecord {
  static framework = framework;
  static Comment = Comment;
  static Once = Once;
  static lazy = async () => (await import("./lazy.ts")).url;
}
${TAIL}`,
  ],
];

const packageDist = (name: string) => new URL(`../../${name}/dist/`, import.meta.url).href;

const LOADER_MAIN = `
import { TopLevel, File } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const once = new Loader();
await once.pushDir("once");
await once.setup();

const loader = new Loader();
loader.enableReloading();
await loader.pushDir("app");
await loader.setup();

const load = async () => {
  await loader.eagerLoad();
  await once.eagerLoad();
  return { ...TopLevel };
};

const first = await load();
File.write("app/application-record.ts", ${JSON.stringify(`export class ApplicationRecord { static edited = true; }\n${TAIL}`)});
await loader.reload();
const second = await load();

console.log(JSON.stringify({
  newPost: first.Post !== second.Post,
  newParent: Object.getPrototypeOf(second.Post) === second.ApplicationRecord,
  cycle: second.Comment.Post() === second.Post,
  edited: second.Post.edited === true,
  once: first.Once === second.Once && second.Post.Once === second.Once,
  evaluated: globalThis.evaluated,
}));
`;

const MANIFEST_RELOAD_MAIN = `
import { TopLevel, File } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";
import { buildManifest } from "${packageDist("zeitwerk")}loader/manifest.js";

const newLoader = async () => {
  const loader = new Loader();
  loader.enableReloading();
  await loader.pushDir("app");
  return loader;
};

const builder = await newLoader();
const manifest = await buildManifest(builder);
builder.unregister();

const loader = await newLoader();
loader.manifest = manifest;
await loader.setup();

File.write("app/added.ts", "export class Added {}\\n");
File.delete("app/removed.ts");
await loader.reload();
await loader.eagerLoad();

console.log(JSON.stringify({
  added: typeof TopLevel.Added,
  removed: typeof TopLevel.Removed,
  kept: typeof TopLevel.Kept,
}));
`;

const MANIFEST_RELOAD_FILES: [string, string][] = [
  ["main.mjs", MANIFEST_RELOAD_MAIN],
  ["app/kept.ts", "export class Kept {}\n"],
  ["app/removed.ts", "export class Removed {}\n"],
];

const LOADER_FILES: [string, string][] = [
  ["main.mjs", LOADER_MAIN],
  ["once/once.ts", `export class Once {}\n${TAIL}`],
  ["app/application-record.ts", `export class ApplicationRecord {}\n${TAIL}`],
  [
    "app/comment.ts",
    `import { Post } from "./post.ts";
export class Comment { static Post = () => Post; }
${TAIL}`,
  ],
  [
    "app/post.ts",
    `import { ApplicationRecord } from "./application-record.ts";
import { Comment } from "./comment.ts";
import { Once } from "../once/once.ts";
export class Post extends ApplicationRecord {
  static Comment = () => Comment;
  static Once = Once;
}
${TAIL}`,
  ],
];

const REPAIR_MAIN = `
import { File, TopLevel } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const once = new Loader();
await once.pushDir("once");
await once.setup();
const loader = new Loader();
loader.enableReloading();
await loader.pushDir("app");
await loader.setup();

const message = await loader.eagerLoad().catch((error) => error.message);
File.write("app/broken.ts", 'export { Late as Broken } from "../once/late.ts";');
await loader.reload();
await loader.eagerLoad();
console.log(JSON.stringify({
  message,
  current: TopLevel.Broken.parent === TopLevel.Base,
}));
`;

const REPAIR_FILES: [string, string][] = [
  ["main.mjs", REPAIR_MAIN],
  ["app/base.ts", "export class Base {}"],
  ["app/broken.ts", 'throw new globalThis.Error("boom");'],
  [
    "once/late.ts",
    'import { Base } from "../app/base.ts";\nexport class Late { static parent = Base; }',
  ],
];

const UNLOAD_MAIN = `
import { TopLevel } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const loader = new Loader();
await loader.pushDir("app");
await loader.setup();
await loader.unload();
await loader.setup();
await loader.eagerLoad();
console.log(JSON.stringify(Object.getPrototypeOf(TopLevel.B) === TopLevel.A));
`;

const UNLOAD_FILES: [string, string][] = [
  ["main.mjs", UNLOAD_MAIN],
  ["app/a.ts", "export class A {}"],
  ["app/b.ts", 'import { A } from "./a.ts";\nexport class B extends A {}'],
];

const DISABLED_REPAIR_MAIN = `
import { File, TopLevel } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const loader = new Loader();
await loader.pushDir("app");
await loader.setup();
const message = await loader.eagerLoad().catch((error) => error.message);
const { Blob } = TopLevel;
await loader.unload();
File.write("app/broken.ts", 'export class Broken {}');
await loader.setup();
await loader.eagerLoad();
console.log(JSON.stringify({
  message,
  repaired: typeof TopLevel.Broken,
  kept: TopLevel.Blob === Blob && TopLevel.SetBlob.Blob === Blob,
  child: typeof TopLevel.Blob.Part,
}));
`;

const DISABLED_REPAIR_FILES: [string, string][] = [
  ["main.mjs", DISABLED_REPAIR_MAIN],
  ["app/blob.ts", "export class Blob {}"],
  ["app/blob/part.ts", "export class Part {}"],
  ["app/broken.ts", 'throw new globalThis.Error("boom");'],
  [
    "app/set_blob.ts",
    'import { Blob } from "./blob.ts";\nexport class SetBlob { static Blob = Blob; }',
  ],
];

const IMPORTED_REPAIR_MAIN = `
import { File, TopLevel } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const loader = new Loader();
await loader.pushDir("app");
await loader.setup();
const message = await loader.eagerLoad().catch((error) => error.message);
const { Alpha } = TopLevel;
await loader.unload();
File.write("app/broken.ts", 'export class Broken {}');
await loader.setup();
await loader.eagerLoad();
const { Beta, Broken, Deep, Zed } = TopLevel;
console.log(JSON.stringify({
  message,
  kept: TopLevel.Alpha === Alpha,
  imported: Alpha.Zed === Zed,
  transitive: Alpha.Deep === Deep,
  repaired: Beta.Zed === Zed && Beta.Broken === Broken,
  evaluated: globalThis.evaluated,
}));
`;

const IMPORTED_REPAIR_FILES: [string, string][] = [
  ["main.mjs", IMPORTED_REPAIR_MAIN],
  [
    "app/alpha.ts",
    `import { Deep } from "../lib/deep.ts";
import { Zed } from "./zed.ts";
await import("./beta.ts").catch(() => {});
export class Alpha { static Deep = Deep; static Zed = Zed; }`,
  ],
  [
    "app/beta.ts",
    `import { Broken } from "./broken.ts";
import { Zed } from "./zed.ts";
export class Beta { static Broken = Broken; static Zed = Zed; }`,
  ],
  ["app/broken.ts", 'throw new globalThis.Error("boom");\nexport class Broken {}'],
  ["app/deep.ts", `export class Deep {}\n${TAIL}`],
  ["app/zed.ts", `export class Zed {}\n${TAIL}`],
  ["lib/deep.ts", 'export { Deep } from "../app/deep.ts";'],
];

const UNREGISTER_MAIN = `
import { TopLevel } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const load = async () => {
  const loader = new Loader();
  loader.enableReloading();
  await loader.pushDir("app");
  await loader.setup();
  await loader.eagerLoad();
  return [loader, { ...TopLevel }];
};

const [loader, first] = await load();
await loader.unload();
loader.unregister();
const [, second] = await load();

console.log(JSON.stringify({
  required: first.B !== second.B,
  imported: first.A !== second.A && Object.getPrototypeOf(second.B) === second.A,
}));
`;

const UNREGISTER_FILES: [string, string][] = [
  ["main.mjs", UNREGISTER_MAIN],
  ...UNLOAD_FILES.slice(1),
];

const MANIFEST_MAIN = `
import { TopLevel, File } from "${packageDist("ruby-compat")}index.js";
import { Loader, writeArtifacts } from "${packageDist("zeitwerk")}zeitwerk.js";

const builder = new Loader();
builder.tag = "main";
await builder.pushDir("app");
await writeArtifacts(builder);
builder.unregister();

const loader = new Loader();
loader.tag = "main";
loader.enableReloading();
loader.manifest = ".trails/autoload/main/manifest.json";
await loader.pushDir("app");
await loader.setup();

await loader.eagerLoad();
const first = { ...TopLevel };
await loader.reload();
await loader.eagerLoad();
const second = { ...TopLevel };

console.log(JSON.stringify({
  required: first.B !== second.B,
  imported: first.A !== second.A && Object.getPrototypeOf(second.B) === second.A,
}));
`;

const MANIFEST_FILES: [string, string][] = [
  ["main.mjs", MANIFEST_MAIN],
  ["app/a.ts", "export class A {}"],
  ["app/b.ts", 'import { A } from "./a.ts";\nexport class B extends A {}'],
];

describe("Loader#reload under real Node", () => {
  it("gets new classes through require and a static import after a manifest boot", async () => {
    await withFiles(MANIFEST_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({ required: true, imported: true });
    });
  }, 30_000);

  it("sees files added and removed since the build after a manifest loader's reload", async () => {
    await withFiles(MANIFEST_RELOAD_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        added: "function",
        removed: "undefined",
        kept: "function",
      });
    });
  }, 30_000);

  it("re-evaluates a file for a new loader after unload and unregister", async () => {
    await withFiles(UNREGISTER_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({ required: true, imported: true });
    });
  }, 30_000);

  it("keeps a loaded namespace when a file that raised is repaired with reloading disabled", async () => {
    await withFiles(DISABLED_REPAIR_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        message: "boom",
        repaired: "function",
        kept: true,
        child: "function",
      });
    });
  }, 30_000);

  it("keeps a file only a static import evaluated when a file that raised is repaired with reloading disabled", async () => {
    await withFiles(IMPORTED_REPAIR_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        message: "boom",
        kept: true,
        imported: true,
        transitive: true,
        repaired: true,
        evaluated: ["deep.ts", "zed.ts"],
      });
    });
  }, 30_000);

  it("keeps one class across unload and setup with reloading disabled", async () => {
    await withFiles(UNLOAD_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toBe(true);
    });
  }, 30_000);

  it("retries a raising file and hands an unmanaged importer the current generation", async () => {
    await withFiles(REPAIR_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({ message: "boom", current: true });
    });
  }, 30_000);

  it("leaves no class from the previous generation", async () => {
    await withFiles(LOADER_FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        newPost: true,
        newParent: true,
        cycle: true,
        edited: true,
        once: true,
        evaluated: [
          "application-record.ts",
          "once.ts",
          "post.ts",
          "comment.ts",
          "application-record.ts?zeitwerk=2",
          "post.ts?zeitwerk=2",
          "comment.ts?zeitwerk=2",
        ],
      });
    });
  }, 30_000);
});

describe("reload generations through module.registerHooks", () => {
  it("re-evaluates both ends of an import edge in generation 2", async () => {
    await withFiles(FILES, async () => {
      const [output, status] = await Open3.capture2e(
        `"${getProcessAdapter().execPath!()}" main.mjs`,
      );

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        evaluated: [
          "main.mjs",
          "framework.mjs",
          "application-record.ts",
          "comment.ts",
          "once.ts",
          "post.ts",
          "application-record.ts?zeitwerk=2",
          "comment.ts?zeitwerk=2",
          "post.ts?zeitwerk=2",
          "lazy.ts?zeitwerk=2",
        ],
        newPost: true,
        newParent: true,
        editedSource: true,
        cycle: true,
        framework: true,
        once: true,
        lazy: "lazy.ts?zeitwerk=2",
      });
    });
  }, 30_000);
});
