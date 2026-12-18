import { BinaryType } from "@blazetrails/activemodel";
import { Base, QueryAttribute, SchemaDumper } from "@blazetrails/activerecord";
import { constSet, Dir, getFs, rbFLoad, StringIO, TopLevel } from "@blazetrails/ruby-compat";
import { build } from "vite";
import { EXAMPLES } from "../src/host/examples.ts";

const APPLICATION_ID = 0x54524c53;
const USER_VERSION = 1;
const IMAGE_TABLES = ["sqlar", "trails_meta"];

const STARTERS: Record<string, [string, string[]]> = {
  blog: [
    new URL("../../../../examples/browser-sqlite/", import.meta.url).pathname,
    ["app", "config", "db", "config.ts", "tsconfig.json"],
  ],
  bookshelf: [
    new URL("../templates/bookshelf/", import.meta.url).pathname,
    ["app", "config", "db", "config.ts", "tsconfig.json"],
  ],
  new: [
    new URL("../templates/new/", import.meta.url).pathname,
    ["app", "config", "db", "config.ts", "tsconfig.json"],
  ],
  chat: [
    new URL("../../../../examples/chat/", import.meta.url).pathname,
    ["app", "config", "db", "lib", "public", "config.ts", "tsconfig.json"],
  ],
};

async function appFiles(root: string, entries: string[]): Promise<Record<string, Uint8Array>> {
  const fs = getFs();
  const files: Record<string, Uint8Array> = {};
  const walk = async (rel: string): Promise<void> => {
    const stat = await fs.stat!(root + rel);
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir!(root + rel)).sort()) await walk(`${rel}/${name}`);
    } else {
      files[rel] = await fs.readFile(root + rel);
    }
  };
  for (const entry of entries) await walk(entry);
  return files;
}

async function starterImage(name: string, version: string): Promise<Uint8Array> {
  const fs = getFs();
  const [root, entries] = STARTERS[name];
  const open = EXAMPLES[name].open.slice(1);
  if (name === "chat") await build({ root, mode: "playground", logLevel: "warn" });
  const dir = await fs.mkdtemp!(`${Dir.tmpdir()}/trails-image-`);
  const database = `${dir}/${name}.sqlite`;
  try {
    await Base.establishConnection({
      adapter: "sqlite3",
      database,
      migrationsPaths: `${root}db/migrate`,
    });
    const pool = Base.connectionPool();
    await pool.migrationContext.migrate();
    pool.schemaReflection.clearBang();
    await pool.schemaReflection.loadAllBang(pool);
    const seeds = await fs.stat!(`${root}db/seeds.ts`).then(
      () => true,
      () => false,
    );
    for (const file of seeds ? (await fs.readdir!(`${root}app/models`)).sort() : []) {
      const exports = await import(`${root}app/models/${file}`);
      for (const [id, klass] of Object.entries(exports)) constSet(TopLevel, id, klass);
    }
    if (seeds) await rbFLoad(`${root}db/seeds.ts`);

    const files = await appFiles(root, entries);
    await pool.withConnection(async (conn) => {
      await conn.execute(
        "CREATE TABLE sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB)",
      );
      await conn.execute("CREATE TABLE trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      const io = await SchemaDumper.dump(pool, new StringIO(), { schemaFormat: "ts" });
      files["db/schema.ts"] = new TextEncoder().encode(io.string());
      const mtime = Math.floor(Date.now() / 1000);
      for (const [path, data] of Object.entries(files)) {
        await conn.execQuery("INSERT INTO sqlar VALUES (?, ?, ?, ?, ?)", "SQL", [
          path,
          0o100644,
          mtime,
          data.length,
          new QueryAttribute("data", data, new BinaryType()),
        ]);
      }
      for (const [key, value] of Object.entries({ trails: version, name, open })) {
        await conn.execQuery("INSERT INTO trails_meta VALUES (?, ?)", "SQL", [key, value]);
      }
      await conn.execute(`PRAGMA application_id = ${APPLICATION_ID}`);
      await conn.execute(`PRAGMA user_version = ${USER_VERSION}`);
    });
  } finally {
    await Base.removeConnection();
  }
  try {
    return new Uint8Array(await fs.readFile(database));
  } finally {
    await fs.rm!(dir, { recursive: true, force: true });
  }
}

/** The playground's starter images, keyed by their path in the build (`images/blog.sqlite`). */
export async function starterImages(): Promise<Record<string, Uint8Array>> {
  const trailties = new URL("../../../trailties/package.json", import.meta.url).pathname;
  const { version } = JSON.parse(await getFs().readFile(trailties, "utf-8")) as { version: string };
  for (const table of IMAGE_TABLES) {
    if (!SchemaDumper.ignoreTables.includes(table)) SchemaDumper.ignoreTables.push(table);
  }
  const images: Record<string, Uint8Array> = {};
  for (const name of Object.keys(STARTERS)) {
    images[`images/${name}.sqlite`] = await starterImage(name, version);
  }
  return images;
}
