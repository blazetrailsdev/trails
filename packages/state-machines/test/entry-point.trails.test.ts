import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { expect, it } from "vitest";

it("the package root does not load vitest", () => {
  const root = createRequire(import.meta.url).resolve("@blazetrails/state-machines");
  const script = `
    import { registerHooks } from "node:module";
    const seen = [];
    registerHooks({ resolve(specifier, context, next) { seen.push(specifier); return next(specifier, context); } });
    await import(${JSON.stringify(root)});
    console.log(JSON.stringify(seen));
  `;
  const seen = JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" }),
  ) as string[];
  expect(seen).toContain("./machine.js");
  expect(seen.filter((specifier) => specifier.startsWith("vitest"))).toEqual([]);
});
