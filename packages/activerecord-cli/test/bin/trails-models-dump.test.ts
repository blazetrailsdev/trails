import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, Inflections } from "@blazetrails/activesupport";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { scanModels } from "../../lib/generate-manifest.js";
import { generateModel } from "../../lib/generate-model.js";
import { associations, skipped } from "../support/models-dump/associations.js";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../../../..");
const AR_BIN_TS = resolve(SCRIPT_DIR, "../../lib/bin.ts");
const TSX_BIN = resolve(
  REPO_ROOT,
  "node_modules/.bin",
  process.platform === "win32" ? "tsx.cmd" : "tsx",
);

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function runAr(args: string[], env: NodeJS.ProcessEnv = {}): RunResult {
  const res = spawnSync(TSX_BIN, [AR_BIN_TS, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env },
    cwd: REPO_ROOT,
  });
  return {
    code: res.status ?? -1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  };
}

async function runDumpInProcess(
  args: string[],
  env: Record<string, string> = {},
): Promise<RunResult> {
  const { run } = await import("../../lib/bin/trails-models-dump.js");
  const outChunks: string[] = [];
  const errChunks: string[] = [];
  const origOut = process.stdout.write;
  const origErr = process.stderr.write;
  const envBackup: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) envBackup[k] = process.env[k];
  Object.assign(process.env, env);
  process.stdout.write = (s: string | Uint8Array): boolean => {
    outChunks.push(s.toString());
    return true;
  };
  process.stderr.write = (s: string | Uint8Array): boolean => {
    errChunks.push(s.toString());
    return true;
  };
  let code: number;
  try {
    code = await run(args);
  } finally {
    process.stdout.write = origOut;
    process.stderr.write = origErr;
    for (const k of Object.keys(env)) {
      if (envBackup[k] === undefined) delete process.env[k];
      else process.env[k] = envBackup[k]!;
    }
  }
  return { code, stdout: outChunks.join(""), stderr: errChunks.join("") };
}

beforeAll(() => {
  const packagesRoot = resolve(REPO_ROOT, "packages");
  const depsInOrder = [
    "nokogiri",
    "activesupport",
    "activemodel",
    "arel",
    "did-you-mean",
    "globalid",
    "tse-compiler",
    "trails-tsc",
    "activerecord",
  ];
  const anyMissing = depsInOrder.some(
    (p) => !existsSync(join(packagesRoot, p, "dist", "index.js")),
  );
  if (!anyMissing) return;
  for (const pkg of depsInOrder) {
    const res = spawnSync("pnpm", ["--filter", `@blazetrails/${pkg}`, "build"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: "inherit",
    });
    if (res.status !== 0) {
      throw new Error(`failed to build @blazetrails/${pkg} for the test fixture`);
    }
  }
}, 180_000);

describe("ar models:dump", () => {
  let tmp: string;
  let outPath: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "tmd-"));
    outPath = join(tmp, "models.ts");
  });

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  function writeSchema(source: string): string {
    const schemaPath = join(tmp, "schema.ts");
    writeFileSync(schemaPath, source);
    return schemaPath;
  }

  function writeConventionSchema(source: string): void {
    const dbDir = join(tmp, "db");
    mkdirSync(dbDir, { recursive: true });
    writeFileSync(join(dbDir, "schema.ts"), source);
  }

  async function withCwd<T>(dir: string, fn: () => Promise<T>): Promise<T> {
    const orig = process.cwd();
    process.chdir(dir);
    try {
      return await fn();
    } finally {
      process.chdir(orig);
    }
  }

  const SIMPLE_SCHEMA = `
    export default async function defineSchema(ctx) {
      await ctx.createTable("authors", { force: "cascade" }, (t) => {
        t.string("name");
      });
      await ctx.createTable("books", { force: "cascade" }, (t) => {
        t.string("title");
        t.bigint("author_id", { null: false });
      });
      await ctx.addForeignKey("books", "authors", { column: "author_id" });
    }
  `;

  it("prints usage and exits 0 on --help", () => {
    const { code, stdout } = runAr(["models:dump", "--help"]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/Usage: ar models:dump/);
  });

  it("exits 1 when --only and --ignore are both passed", () => {
    const { code, stderr } = runAr(["models:dump", "--only", "a", "--ignore", "b"]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/--only and --ignore are mutually exclusive/);
  });

  it("exits 1 on unknown argument", () => {
    const { code, stderr } = runAr(["models:dump", "--nope"]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/unknown argument: --nope/);
  });

  it("exits 1 with a pointed error when no schema file is found", async () => {
    const { code, stderr } = await withCwd(tmp, () => runDumpInProcess([]));
    expect(code).toBe(1);
    expect(stderr).toMatch(/no schema file found/);
    expect(stderr).toMatch(/ar db:schema:dump/);
  });

  it("generates model classes and associations from --schema", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stdout, stderr } = await runDumpInProcess(["--schema", schemaPath]);
    expect(code, `stderr: ${stderr}\nstdout: ${stdout}`).toBe(0);
    expect(stdout).toMatch(/export class Author extends Base \{/);
    expect(stdout).toMatch(/export class Book extends Base \{/);
    expect(stdout).toMatch(/this\.belongsTo\("author"\)/);
    expect(stdout).toMatch(/this\.hasMany\("books"\)/);
  });

  it("ignores built-in bookkeeping tables by default", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("schema_migrations", { id: false }, (t) => {
          t.string("version", { null: false });
        });
        await ctx.createTable("ar_internal_metadata", { id: false }, (t) => {
          t.string("key");
          t.string("value");
        });
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("email");
        });
      }
    `);
    const { code, stdout } = await runDumpInProcess(["--schema", schemaPath, "--no-header"]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/export class User extends Base/);
    expect(stdout).not.toMatch(/class SchemaMigration/);
    expect(stdout).not.toMatch(/class ArInternalMetadatum/);
  });

  it("models a composite-primary-key table", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("memberships", { primaryKey: ["user_id", "group_id"], id: false }, (t) => {
          t.bigint("user_id", { null: false });
          t.bigint("group_id", { null: false });
        });
      }
    `);
    const { code, stdout, stderr } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--no-header",
    ]);
    expect(code, `stderr: ${stderr}`).toBe(0);
    expect(stdout).toMatch(/export class Membership extends Base \{/);
    expect(stdout).toMatch(/this\.primaryKey = \["user_id","group_id"\]/);
  });

  it("models a UUID-primary-key table", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("widgets", { id: "uuid" }, (t) => {
          t.string("label");
        });
      }
    `);
    const { code, stdout, stderr } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--no-header",
    ]);
    expect(code, `stderr: ${stderr}`).toBe(0);
    expect(stdout).toMatch(/export class Widget extends Base \{/);
  });

  it("skips a table with id:false and no primary key", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("logs", { id: false }, (t) => {
          t.string("message");
        });
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("email");
        });
      }
    `);
    const { code, stdout, stderr } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--no-header",
    ]);
    expect(code, `stderr: ${stderr}`).toBe(0);
    expect(stdout).toMatch(/export class User extends Base/);
    expect(stdout).not.toMatch(/class Log /);
  });

  it("applies --only filtering", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stdout } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--only",
      "books",
      "--no-header",
    ]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/export class Book extends Base/);
    expect(stdout).not.toMatch(/export class Author extends Base/);
  });

  it("applies --ignore filtering", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stdout } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--ignore",
      "books",
      "--no-header",
    ]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/export class Author extends Base/);
    expect(stdout).not.toMatch(/export class Book extends Base/);
  });

  it("BUILTIN_IGNORE wins even when --only names a bookkeeping table", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("schema_migrations", { id: false }, (t) => {
          t.string("version");
        });
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("email");
        });
      }
    `);
    const { code, stderr } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--only",
      "schema_migrations",
    ]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/no tables to generate/);
  });

  it("exits 1 when --only matches no tables", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stderr } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--only",
      "does_not_exist",
    ]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/no tables to generate/);
  });

  it("respects --strip-prefix", async () => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("blog_posts", { force: "cascade" }, (t) => {
          t.string("title");
        });
      }
    `);
    const { code, stdout } = await runDumpInProcess([
      "--schema",
      schemaPath,
      "--strip-prefix",
      "blog_",
      "--no-header",
    ]);
    expect(code).toBe(0);
    expect(stdout).toMatch(/export class Post extends Base/);
    expect(stdout).toMatch(/this\._tableName = "blog_posts"/);
  });

  it("suppresses the GENERATED header with --no-header", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stdout } = await runDumpInProcess(["--schema", schemaPath, "--no-header"]);
    expect(code).toBe(0);
    expect(stdout).not.toMatch(/GENERATED by/);
  });

  it("writes to --out", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stderr } = await runDumpInProcess(["--schema", schemaPath, "--out", outPath]);
    expect(code, `stderr: ${stderr}`).toBe(0);
    expect(readFileSync(outPath, "utf8")).toMatch(/export class Author extends Base/);
  });

  it("creates --out parent directories that don't exist", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const nested = join(tmp, "deep", "nested", "models.ts");
    const { code, stderr } = await runDumpInProcess(["--schema", schemaPath, "--out", nested]);
    expect(code, `stderr: ${stderr}`).toBe(0);
    expect(readFileSync(nested, "utf8")).toMatch(/export class Author extends Base/);
  });

  describe("--out with a directory", () => {
    const dumpTo = async (out: string, ...args: string[]) =>
      runDumpInProcess(["--schema", writeSchema(SIMPLE_SCHEMA), "--out", out, ...args]);

    it("writes one file per model where ar generate:model would, and the manifest finds them", async () => {
      const models = join(tmp, "app", "models");
      const { code, stdout, stderr } = await dumpTo(`${models}/`);
      expect(code, `stderr: ${stderr}`).toBe(0);
      expect((await readdir(models)).sort()).toEqual(["author.ts", "book.ts"]);
      expect(readFileSync(join(models, "book.ts"), "utf8")).toBe(
        'import { Base } from "@blazetrails/activerecord";\n\n' +
          'export class Book extends Base {\n  static {\n    this.belongsTo("author");\n  }\n}\n',
      );
      expect(stdout).toContain(`wrote ${join(models, "author.ts")}`);
      expect(stdout).toContain("2 models, 2 associations from 1 foreign key.");
      expect((await scanModels(models)).map((m) => m.className)).toEqual(["Author", "Book"]);
    });

    it("names the file of a model of two words as ar generate:model does, and reports a skipped table", async () => {
      const models = join(tmp, "app", "models");
      const schemaPath = writeSchema(`
        export default async function defineSchema(ctx) {
          await ctx.createTable("book_reviews", { force: "cascade" }, (t) => {});
          await ctx.createTable("logs", { id: false }, (t) => {});
        }
      `);
      const { stdout } = await runDumpInProcess(["--schema", schemaPath, "--out", `${models}/`]);
      expect(stdout).toContain("SKIPPED logs: no primary key");
      const { modelPath } = await generateModel(tmp, "BookReview", [], "1", {
        force: true,
        dryRun: true,
      });
      expect(existsSync(modelPath)).toBe(true);
    });

    it("skips a file that exists, and overwrites it with --force", async () => {
      const book = join(tmp, "book.ts");
      writeFileSync(book, "export {};\n");
      const skipped = await dumpTo(tmp);
      expect(skipped.code).toBe(0);
      expect(skipped.stdout).toContain(`skipped ${book}`);
      expect(readFileSync(book, "utf8")).toBe("export {};\n");
      expect(existsSync(join(tmp, "author.ts"))).toBe(true);

      const forced = await dumpTo(tmp, "--force");
      expect(forced.stdout).toContain(`wrote ${book}`);
      expect(readFileSync(book, "utf8")).toContain("export class Book");

      expect((await dumpTo(`${book}/`)).stderr).toContain("--out is not a directory");
    });
  });

  it("names the schema file relative to the working directory, and repeats byte for byte", async () => {
    writeSchema(SIMPLE_SCHEMA);
    const dump = () => withCwd(tmp, () => runDumpInProcess(["--schema", join(tmp, "schema.ts")]));
    const { code, stdout } = await dump();
    expect(code).toBe(0);
    expect(stdout.split("\n")[0]).toBe("// GENERATED by trails-models-dump from schema.ts.");
    expect((await dump()).stdout).toBe(stdout);
  });

  describe("the test schema", () => {
    const schemaPath = resolve(SCRIPT_DIR, "../support/models-dump/db/schema.ts");
    const INFERRED = " // inferred from the column name";

    async function dump(...args: string[]): Promise<{
      stdout: string;
      associations: Record<string, string[]>;
    }> {
      const { code, stdout, stderr } = await runDumpInProcess(["--schema", schemaPath, ...args]);
      expect(code, stderr).toBe(0);
      const models = stdout.matchAll(/^export class (\w+) .*\n([^]*?)^\}$/gm);
      const lines = (body: string): string[] =>
        [...body.matchAll(/^ {4}this\.(.*)$/gm)].map(([, line]) => line);
      return {
        stdout,
        associations: Object.fromEntries([...models].map(([, name, body]) => [name, lines(body)])),
      };
    }

    it("gives the associations of its foreign keys", async () => {
      const { stdout, associations: dumped } = await dump();
      expect(dumped).toEqual(
        Object.fromEntries(
          Object.entries(associations).map(([name, { declared }]) => [
            name,
            declared.map((line) => `${line};`),
          ]),
        ),
      );
      expect(stdout).not.toContain("inferred");
      expect(stdout).toContain("// --infer would infer associations from 5 more columns.\n");
      expect([...stdout.matchAll(/^\/\/ SKIPPED (.*)$/gm)].map(([, note]) => note)).toEqual(
        ["authors_tags", ...skipped].map((name) => `${name}: no primary key`),
      );
    });

    it("gives those that only column names show with --infer, each marked", async () => {
      const { stdout, associations: dumped } = await dump("--infer");
      const sorted = (byModel: Record<string, string[]>) =>
        Object.fromEntries(Object.entries(byModel).map(([name, lines]) => [name, lines.sort()]));
      expect(sorted(dumped)).toEqual(
        sorted(
          Object.fromEntries(
            Object.entries(associations).map(([name, { declared, inferred = [] }]) => [
              name,
              [
                ...declared.map((line) => `${line};`),
                ...inferred.map((line) => `${line};${INFERRED}`),
              ],
            ]),
          ),
        ),
      );
      expect(stdout).toContain("// 6 more associations inferred from column names.");
      expect([...stdout.matchAll(/^\/\/ SKIPPED (.*)$/gm)].map(([, note]) => note)).toEqual(
        skipped.map((name) => `${name}: no primary key`),
      );
    });

    it("prints the count with the files of a directory", async () => {
      const { stdout } = await dump("--out", `${join(tmp, "app", "models")}/`);
      expect(stdout).toContain("--infer would infer associations from 5 more columns.\n");
    });

    it("gives them in the files of a directory too", async () => {
      const models = join(tmp, "app", "models");
      await dump("--infer", "--out", `${models}/`);
      expect(readFileSync(join(models, "comment.ts"), "utf8")).toContain(
        `this.belongsTo("subject", { polymorphic: true });${INFERRED}\n`,
      );
      expect(existsSync(join(models, "books_tag.ts"))).toBe(false);
    });
  });

  it.each([
    ["a serial id", '{ id: "serial" }', "integer", true],
    ["a serial id, from a bigint", '{ id: "serial" }', "bigint", false],
    ["an id with options", '{ id: { type: "string", limit: 36 } }', "string", true],
    ["an id with options, from a bigint", '{ id: { type: "string", limit: 36 } }', "bigint", false],
  ])("compares the type of a column to that of %s", async (_, options, type, inferred) => {
    const schemaPath = writeSchema(`
      export default async function defineSchema(ctx) {
        await ctx.createTable("authors", ${options}, (t) => {});
        await ctx.createTable("books", {}, (t) => { t.${type}("author_id", { null: false }); });
      }
    `);
    const { stdout } = await runDumpInProcess(["--schema", schemaPath, "--infer"]);
    expect(stdout.includes('this.belongsTo("author");')).toBe(inferred);
  });

  describe("with --infer, a schema as its adapter dumps it", () => {
    async function infer(adapter: string, body: string): Promise<string> {
      const schemaPath = writeSchema(
        `await Schema.get(8.1).define<${adapter}>({ version: 1 }, async (ctx) => {\n${body}\n});\n`,
      );
      return (await runDumpInProcess(["--schema", schemaPath, "--infer"])).stdout;
    }

    it("reads the default id of a SQLite schema beside the bigint ids of Active Storage", async () => {
      const schemaPath = resolve(REPO_ROOT, "examples/chat/db/schema.ts");
      const { stdout } = await runDumpInProcess(["--schema", schemaPath, "--infer"]);
      const membership = /class Membership [^]*?^\}/m.exec(stdout)![0];
      expect(membership).toContain('this.belongsTo("room"); // inferred');
      expect(membership).toContain('this.belongsTo("user"); // inferred');
    });

    it.each([
      ["SQLite3Adapter", "Book", "Post"],
      ["PostgreSQLAdapter", "Post", "Book"],
      ["Mysql2Adapter", "Post", "Book"],
    ])("compares a column to the default id of %s", async (adapter, inferred, other) => {
      const stdout = await infer(
        adapter,
        `await ctx.createTable("authors", {}, (t) => {});
        await ctx.createTable("books", {}, (t) => { t.integer("author_id", { null: false }); });
        await ctx.createTable("posts", {}, (t) => { t.bigint("author_id", { null: false }); });
        await ctx.createTable("profiles", { primaryKey: "author_id" }, (t) => {});`,
      );
      const classBody = (name: string) => new RegExp(`class ${name} [^]*?^}`, "m").exec(stdout)![0];
      expect(classBody(inferred)).toContain('this.belongsTo("author");');
      expect(classBody("Profile")).toContain('this.belongsTo("author");');
      expect(classBody(other)).not.toContain("belongsTo");
      expect(classBody("Author")).toContain('this.hasOne("profile");');
    });

    it("gives only the polymorphic belongsTo for a MySQL enum type column", async () => {
      const stdout = await infer(
        "Mysql2Adapter",
        `
        await ctx.createTable("subjects", {}, (t) => {});
        await ctx.createTable("comments", {}, (t) => {
          t.column("subject_type", "enum('Post','Book')", { null: false });
          t.bigint("subject_id", { null: false });
        });
      `,
      );
      expect(stdout).toContain('this.belongsTo("subject", { polymorphic: true });');
      expect(stdout).toContain("// 1 more association inferred from column names.");
    });

    it("does not infer from either column of a composite foreign key", async () => {
      const stdout = await infer(
        "PostgreSQLAdapter",
        `
        await ctx.createTable("shops", {}, (t) => {});
        await ctx.createTable("editions", { primaryKey: ["id", "shop_id"] }, (t) => {
          t.bigint("id", { null: false });
          t.uuid("shop_id", { null: false });
        });
        await ctx.createTable("books", {}, (t) => {
          t.bigint("edition_id");
          t.bigint("shop_id");
        });
        await ctx.addForeignKey("books", "editions", {
          column: ["edition_id", "shop_id"],
          primaryKey: ["id", "shop_id"],
        });
      `,
      );
      expect(stdout).toContain("// TODO composite FK");
      expect(stdout).not.toContain("belongsTo");
    });

    it("compares the types of a join table's columns too", async () => {
      const join = (type: string) => `
        await ctx.createTable("authors", { id: "uuid" }, (t) => {});
        await ctx.createTable("tags", { id: "uuid" }, (t) => {});
        await ctx.createTable("authors_tags", { id: false }, (t) => {
          t.${type}("author_id");
          t.${type}("tag_id");
        });
      `;
      expect(await infer("PostgreSQLAdapter", join("uuid"))).toContain("hasAndBelongsToMany");
      expect(await infer("PostgreSQLAdapter", join("integer"))).toContain(
        "// SKIPPED authors_tags: no primary key",
      );
    });
  });

  it("lists a foreign key to a table that --only leaves out", async () => {
    const schemaPath = writeSchema(SIMPLE_SCHEMA);
    const { code, stdout } = await runDumpInProcess(["--schema", schemaPath, "--only", "books"]);
    expect(code).toBe(0);
    expect(stdout).toContain("// 1 model, 0 associations from 0 of 1 foreign key.");
    expect(stdout).toContain(
      "// NO ASSOCIATION books.author_id -> authors: authors is not one of the dumped tables",
    );
  });

  it("says what to do when there is only db/structure.sql", async () => {
    mkdirSync(join(tmp, "db"));
    writeFileSync(join(tmp, "db", "structure.sql"), "CREATE TABLE authors (id bigint);");
    for (const args of [[], ["--schema", "db/structure.sql"]]) {
      const { code, stderr } = await withCwd(tmp, () => runDumpInProcess(args));
      expect(code).toBe(1);
      expect(stderr).toMatch(/structure\.sql/);
      expect(stderr).toMatch(/reads db\/schema\.ts, not SQL/);
      expect(stderr).toMatch(/load the SQL into a database and run `ar db:schema:dump`/);
    }
  });

  describe("inflections", () => {
    let original: Inflections;

    beforeEach(() => {
      original = Inflections.instance("en");
      Object.assign(Inflections, { _enInstance: rbObjDup(original) });
    });

    afterEach(() => {
      Object.assign(Inflections, { _enInstance: original });
    });

    const INFLECTIONS = `
      import { inflections } from "@blazetrails/activesupport";
      inflections("en", (inflect) => {
        inflect.acronym("ISBN");
        inflect.irregular("hoof", "hooves");
        inflect.uncountable(["software"]);
      });
    `;
    const INFLECTED_SCHEMA = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("isbn_codes", {}, (t) => {});
        await ctx.createTable("hooves", {}, (t) => {});
        await ctx.createTable("software", {}, (t) => {
          t.bigint("isbn_code_id", { null: false });
        });
        await ctx.addForeignKey("software", "isbn_codes", { column: "isbn_code_id" });
      }
    `;

    function writeInflections(path: string, source: string): void {
      mkdirSync(dirname(join(tmp, path)), { recursive: true });
      writeFileSync(join(tmp, path), source);
    }

    function expectInflected({ code, stdout, stderr }: RunResult): void {
      expect(code, stderr).toBe(0);
      for (const table of ["isbn_codes", "hooves", "software"]) {
        expect(stdout).toContain(`export class ${classify(table)} extends Base {`);
      }
      expect(stdout).toContain("export class ISBNCode extends Base {");
      expect(stdout).toContain("export class Hoof extends Base {");
      expect(stdout).toContain("export class Software extends Base {");
      expect(stdout).toContain('this.belongsTo("isbnCode");');
      expect(stdout).toContain('this.hasMany("software");');
      expect(stdout).not.toContain("_tableName");
    }

    it.each(["ts", "js"])(
      "loads config/initializers/inflections.%s and nothing else",
      async (ext) => {
        writeConventionSchema(INFLECTED_SCHEMA);
        writeInflections(`config/initializers/inflections.${ext}`, INFLECTIONS);
        writeInflections("config/initializers/other.ts", 'throw new Error("loaded other.ts");');
        expectInflected(await withCwd(tmp, () => runDumpInProcess([])));
      },
    );

    it("loads the file --inflections names instead", async () => {
      writeConventionSchema(INFLECTED_SCHEMA);
      writeInflections(
        "config/initializers/inflections.ts",
        'throw new Error("loaded the default");',
      );
      writeInflections("lib/words.ts", INFLECTIONS);
      expectInflected(
        await withCwd(tmp, () => runDumpInProcess(["--inflections", "lib/words.ts"])),
      );
    });

    it("exits 1 with the message of a file that throws, and for one that is missing", async () => {
      writeConventionSchema(INFLECTED_SCHEMA);
      writeInflections("config/initializers/inflections.ts", 'throw new Error("bad rule");');
      const thrown = await withCwd(tmp, () => runDumpInProcess([]));
      expect(thrown).toMatchObject({ code: 1, stdout: "" });
      expect(thrown.stderr).toMatch(/inflections\.ts failed to load: bad rule/);

      const missing = await withCwd(tmp, () => runDumpInProcess(["--inflections=nope.ts"]));
      expect(missing).toMatchObject({ code: 1, stdout: "" });
      expect(missing.stderr).toMatch(/cannot read inflections file: .*nope\.ts/);
    });
  });

  it("exits 1 when --schema file cannot be read", async () => {
    const { code, stderr } = await runDumpInProcess(["--schema", join(tmp, "does-not-exist.ts")]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/cannot read schema file/);
  });

  it("exits 1 when --schema file has no createTable calls", async () => {
    const schemaPath = writeSchema(`export default async function defineSchema() {}`);
    const { code, stderr } = await runDumpInProcess(["--schema", schemaPath]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/no createTable found/);
    expect(stderr).not.toMatch(/--only\/--ignore/);
  });

  it("exits 1 when --schema= is passed an empty value", async () => {
    const { code, stderr } = await runDumpInProcess(["--schema="]);
    expect(code).toBe(1);
    expect(stderr).toMatch(/--schema expects a value/);
  });

  it("auto-discovers db/schema.ts relative to CWD when --schema is absent", async () => {
    writeConventionSchema(SIMPLE_SCHEMA);
    const { code, stdout, stderr } = await withCwd(tmp, () => runDumpInProcess(["--no-header"]));
    expect(code, `stderr: ${stderr}\nstdout: ${stdout}`).toBe(0);
    expect(stdout).toMatch(/export class Author extends Base/);
    expect(stdout).toMatch(/export class Book extends Base/);
  });

  it("uses the convention schema path as the header sourceHint", async () => {
    writeConventionSchema(SIMPLE_SCHEMA);
    const { code, stdout } = await withCwd(tmp, () => runDumpInProcess([]));
    expect(code).toBe(0);
    expect(stdout).toContain("from db/schema.ts.\n");
  });
});
