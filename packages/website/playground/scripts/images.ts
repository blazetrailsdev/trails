import { BinaryType } from "@blazetrails/activemodel";
import { Base, QueryAttribute, SchemaDumper } from "@blazetrails/activerecord";
import { constSet, getFs, StringIO, TopLevel } from "@blazetrails/ruby-compat";

/** `PRAGMA application_id` of an app image: `TRLS`. */
const APPLICATION_ID = 0x54524c53;
/** `PRAGMA user_version` of an app image: the image format's version. */
const USER_VERSION = 1;
const IMAGE_TABLES = ["sqlar", "trails_meta"];

/** Each starter: its directory, and the entries that are the app (as `host/templates.ts` globs them). */
const STARTERS: Record<string, [string, string[], string]> = {
  blog: [
    new URL("../../../../examples/browser-sqlite/", import.meta.url).pathname,
    ["app", "config", "db", "config.ts", "tsconfig.json"],
    "/app/controllers/posts-controller.ts",
  ],
  library: [
    new URL("../templates/library/", import.meta.url).pathname,
    ["app", "config", "db", "config.ts", "tsconfig.json"],
    "/app/controllers/books-controller.ts",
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
      files[`/${rel}`] = await fs.readFile(root + rel);
    }
  };
  for (const entry of entries) await walk(entry);
  return files;
}

/**
 * The starter image for one example: its migrations and seeds run against a
 * new SQLite file, then its files written into `sqlar` and its metadata into
 * `trails_meta` and the header (RFC 0270, "The image format").
 */
async function starterImage(name: string, version: string): Promise<Uint8Array> {
  const fs = getFs();
  const [root, entries, open] = STARTERS[name];
  const dir = await fs.mkdtemp!(`${fs.cwd()}/.trails-image-`);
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
    for (const file of (await getFs().readdir!(`${root}app/models`)).sort()) {
      const exports = await import(`${root}app/models/${file}`);
      for (const [id, klass] of Object.entries(exports)) constSet(TopLevel, id, klass);
    }
    await import(`${root}db/seeds.ts`);

    const files = await appFiles(root, entries);
    const io = await SchemaDumper.dump(pool, new StringIO(), { schemaFormat: "ts" });
    files["/db/schema.ts"] = new TextEncoder().encode(io.string());

    await pool.withConnection(async (conn) => {
      await conn.execute(
        "CREATE TABLE sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB)",
      );
      await conn.execute("CREATE TABLE trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      const mtime = Math.floor(Date.now() / 1000);
      for (const [path, data] of Object.entries(files)) {
        await conn.execQuery("INSERT INTO sqlar VALUES (?, ?, ?, ?, ?)", "SQL", [
          path.slice(1),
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
    await Base.removeConnection();
    return new Uint8Array(await fs.readFile(database));
  } finally {
    await fs.rm!(dir, { recursive: true, force: true });
  }
}

/** The playground's starter images, keyed by their path in the build (`images/blog.sqlite`). */
export async function starterImages(): Promise<Record<string, Uint8Array>> {
  const trailties = new URL("../../../trailties/package.json", import.meta.url).pathname;
  const { version } = JSON.parse(await getFs().readFile(trailties, "utf-8")) as { version: string };
  SchemaDumper.ignoreTables = [...SchemaDumper.ignoreTables, ...IMAGE_TABLES];
  const images: Record<string, Uint8Array> = {};
  for (const name of Object.keys(STARTERS)) {
    images[`images/${name}.sqlite`] = await starterImage(name, version);
  }
  return images;
}
