import { Open3 } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { withFiles } from "./support/loader-test.js";

const ADAPTER = new URL("../../ruby-compat/lib/process-adapter.ts", import.meta.url).href;

const MAIN = `
import { writeFile } from "node:fs/promises";
import { getProcessAdapter } from ${JSON.stringify(ADAPTER)};

const root = new URL("./app/", import.meta.url);
let generation = 1;
getProcessAdapter().registerGenerationalLoader((path) =>
  path.startsWith(Bun.fileURLToPath(root)) ? generation : undefined,
);

const first = await import(new URL("post.ts?zeitwerk=1", root).href);
await writeFile(new URL("application-record.ts", root), "export class ApplicationRecord { static edited = true; }\\n");
await writeFile(new URL("post.ts", root), 'import { ApplicationRecord } from "./application-record.ts";\\nexport class Post extends ApplicationRecord { static edited = true; }\\n');
generation = 2;
const second = await import(new URL("post.ts?zeitwerk=2", root).href);

console.log(JSON.stringify({
  firstEdited: first.Post.edited === true,
  postEdited: Object.hasOwn(second.Post, "edited"),
  parentEdited: Object.getPrototypeOf(second.Post).edited === true,
}));
`;

const FILES: [string, string][] = [
  ["main.ts", MAIN],
  ["app/application-record.ts", "export class ApplicationRecord {}\n"],
  [
    "app/post.ts",
    `import { ApplicationRecord } from "./application-record.ts";
export class Post extends ApplicationRecord {}
`,
  ],
];

const packageDist = (name: string) => new URL(`../../${name}/dist/`, import.meta.url).href;

const LOADER_MAIN = `
import { TopLevel, File } from "${packageDist("ruby-compat")}index.js";
import { Loader } from "${packageDist("zeitwerk")}zeitwerk.js";

const loader = new Loader();
loader.enableReloading();
await loader.pushDir("app");
await loader.setup();

await loader.eagerLoad();
const first = { ...TopLevel };
File.write("app/application-record.ts", "export class ApplicationRecord { static edited = true; }\\n");
await loader.reload();
await loader.eagerLoad();
const second = { ...TopLevel };

console.log(JSON.stringify({
  newPost: first.Post !== second.Post,
  newParent: Object.getPrototypeOf(second.Post) === second.ApplicationRecord,
  edited: second.Post.edited === true,
}));
`;

const [, bunStatus] = await Open3.capture2e("bun --version").catch(() => ["", null] as const);

describe.skipIf(!bunStatus?.isSuccess())("reload generations through Bun.plugin", () => {
  it("re-evaluates a model and its statically imported parent in generation 2", async () => {
    await withFiles(FILES, async () => {
      const [output, status] = await Open3.capture2e("bun main.ts");

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({
        firstEdited: false,
        postEdited: true,
        parentEdited: true,
      });
    });
  }, 30_000);

  it("reloads a Loader's model and its statically imported parent", async () => {
    await withFiles([["main.mjs", LOADER_MAIN], ...FILES.slice(1)], async () => {
      const [output, status] = await Open3.capture2e("bun main.mjs");

      expect(status.isSuccess(), output).toBe(true);
      expect(JSON.parse(output)).toEqual({ newPost: true, newParent: true, edited: true });
    });
  }, 30_000);
});
