import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppParityConfig } from "../lib/config.js";
import { init } from "../lib/init.js";

type Loaded = { default: AppParityConfig };

let dir: string;
let port: string;
let lines: string[];

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "app-parity-init-"));
  port = path.join(dir, "port");
  await mkdir(port);
  lines = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, { recursive: true });
});

async function railsApp(...entries: string[]): Promise<void> {
  for (const entry of entries) {
    const target = path.join(dir, "rails", entry);
    await mkdir(entry.endsWith("/") ? target : path.dirname(target), { recursive: true });
    if (!entry.endsWith("/")) await writeFile(target, "");
  }
}

const config = () => readFile(path.join(port, "parity.config.ts"), "utf8");

describe("trails-parity init", () => {
  it("writes the surfaces the Rails app has", async () => {
    await railsApp("app/models/", "lib/", "test/", "db/schema.rb", "Gemfile.lock");
    expect(await init(port, ["--rails", "../rails"])).toBe(0);
    expect(await config()).toBe(`import { defineParityConfig } from "@blazetrails/app-parity";

export default defineParityConfig({
  rails: { root: "../rails" },
  port: { root: "." },
  surfaces: ["api", "models", "tests", "schema", "deps"],
});
`);
    expect(lines).toEqual([expect.stringMatching(/^wrote .*: api, models, tests, schema, deps$/)]);
  });

  it("turns tests on for spec/ and keeps the schema level for structure.sql", async () => {
    await railsApp("app/", "spec/", "db/structure.sql");
    await init(port, ["--rails=../rails"]);
    expect(await config()).toContain('surfaces: ["api", "tests", "schema"],\n});');
    expect(lines.slice(1)).toEqual(["  no Gemfile.lock found: the deps surface is off"]);
  });

  it("claims engines, packs and worker directories", async () => {
    await railsApp(
      ...["app/workers/a.rb", "app/sidekiq/b.rb", "app/policies/c.rb", "db/migrate/1_a.rb"],
      ...["engines/pay/app/models/d.rb", "engines/pay/lib/pay.rb", "engines/pay/spec/d_spec.rb"],
      ...["packs/shop/app/services/e.rb", "engines/bare/lib/bare.rb"],
    );
    await init(port, ["--rails", "../rails"]);
    const loaded = (await import(path.join(port, "parity.config.ts"))) as Loaded;
    const { surfaces, levels } = loaded.default;
    const jobs = "app/jobs/** app/mailers/** app/channels/** app/sidekiq/** app/workers/**";
    expect(surfaces).toEqual(["api", "models", "tests", "schema"]);
    expect(levels).toEqual({
      models: { paths: ["app/models/**", "engines/*/app/models/**"] },
      jobs: { paths: jobs.split(" ") },
      tests: { paths: ["test/**", "spec/**", "engines/*/spec/**"] },
      other: { paths: ["engines/*/lib/**", "packs/*/app/services/**"] },
    });
    expect(lines.at(-1)).toBe(
      "  counted in the other level: app/policies, packs/shop/app/services",
    );
  });

  it("claims the routes of engines and packs", async () => {
    await railsApp(
      ...["app/models/", "engines/pay/config/routes.rb", "engines/pay/config/locales/en.rb"],
      ...["packs/shop/config/routes/admin.rb"],
    );
    await init(port, ["--rails", "../rails"]);
    const loaded = (await import(path.join(port, "parity.config.ts"))) as Loaded;
    expect(loaded.default.levels).toEqual({
      routes: {
        paths: [
          ...["config/routes.rb", "config/routes/**"],
          ...["engines/*/config/routes.rb", "packs/*/config/routes/**"],
        ],
      },
    });
  });

  it("keeps an edited config unless it is forced", async () => {
    await railsApp("app/");
    const args = ["--rails", "../rails"];
    await init(port, args);
    expect(await init(port, args)).toBe(0);
    expect(lines).toContainEqual(expect.stringMatching(/^unchanged /));
    await writeFile(path.join(port, "parity.config.ts"), "// edited\n");
    await expect(init(port, args)).rejects.toThrow("pass --force to overwrite it");
    expect(await config()).toBe("// edited\n");
    await init(port, [...args, "--force"]);
    expect(await config()).toContain("defineParityConfig");
  });

  it("rejects arguments and directories it cannot use", async () => {
    await expect(init(port, [])).rejects.toThrow("usage: trails-parity init");
    await expect(init(port, ["--rails", "--force"])).rejects.toThrow("usage: trails-parity init");
    await expect(init(port, ["../rails"])).rejects.toThrow("unknown argument ../rails");
    await expect(init(port, ["--rails", "../rails"])).rejects.toThrow("is not a directory");
    await expect(init(port, ["--rails", "."])).rejects.toThrow("to compare");
  });
});
