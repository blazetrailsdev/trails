import { readFile, writeFile } from "node:fs/promises";
import { Base } from "@blazetrails/activerecord";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { expect, it } from "vitest";

/** @ts-expect-error the application this file is copied into has it */
await import("./config/environment.ts");

const top = TopLevel as unknown as {
  Post: typeof Base & { edited?: boolean };
  ActionMailbox: { InboundEmail: typeof Base };
};
const spec = globalThis as unknown as { __initializerPost?: unknown; __evaluations?: number };

it("seats the class a test imports and an initializer imported by its .js specifier", async () => {
  /** @ts-expect-error the application this file is copied into has it */
  const { Post } = await import("./app/models/post.ts");
  expect(top.Post).toBe(Post);
  expect(spec.__initializerPost).toBe(Post);
});

it("imports a package-shipped engine's models in the host's graph", () => {
  expect(Object.create(top.ActionMailbox.InboundEmail.prototype)).toBeInstanceOf(Base);
});

it("evaluates a loaded file again on every Kernel#load", async () => {
  const counter = new URL("./lib/counter.ts", import.meta.url).pathname;
  await rbFLoad(counter);
  await rbFLoad(counter);
  expect(spec.__evaluations).toBe(2);
});

it("evaluates an edited file again on reload", async () => {
  const before = top.Post;
  const file = new URL("./app/models/post.ts", import.meta.url);
  const source = await readFile(file, "utf8");
  await writeFile(file, source.replace("static {", "static edited = true;\n  static {"));

  await Trails.application!.reloader.reloadBang();

  expect(top.Post).not.toBe(before);
  expect(top.Post.edited).toBe(true);
});
