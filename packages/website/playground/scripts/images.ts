import { BinaryType } from "@blazetrails/activemodel";
import { Base, QueryAttribute, SchemaDumper } from "@blazetrails/activerecord";
import { Dir, getFs, Open3, StringIO } from "@blazetrails/ruby-compat";
import { EXAMPLES } from "../src/host/examples.ts";

const APPLICATION_ID = 0x54524c53;
const USER_VERSION = 1;
const IMAGE_TABLES = ["sqlar", "trails_meta"];

type Flags = { playground?: true; assets?: true; storage?: true };

/**
 * Each starter's root, the entries its image holds, and how its image is built.
 * `playground` boots it in its `playground` environment and keeps its own
 * `db/schema.ts`. `assets` runs its Vite build first, and `storage` packs the
 * files its seed stores under `storage/files`.
 */
export const STARTERS: Record<string, [string, string[], Flags?]> = {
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
    [
      "app",
      "config",
      "db",
      "lib",
      "packages",
      "public",
      "config.ts",
      "tsconfig.json",
      "package.json",
    ],
    { playground: true, assets: true, storage: true },
  ],
  devise: [
    new URL("../../../../examples/devise-gallery/", import.meta.url).pathname,
    ["app", "config", "db", "providers", "public", "config.ts", "tsconfig.json", "package.json"],
    { playground: true, assets: true },
  ],
};

const builds = new Map<string, Promise<void>>();

/**
 * Runs the Vite build of each starter with `assets` for its `playground` entry, once
 * per process, so its image holds `public/vite-playground`.
 */
export async function starterAssets(names: string[] = Object.keys(STARTERS)): Promise<void> {
  await Promise.all(
    names.map((name) => {
      const [root, , flags] = STARTERS[name];
      if (!flags?.assets) return;
      if (!builds.has(name)) {
        const build = run(
          { RAILS_ENV: "playground" },
          `cd ${shell(root)} && pnpm exec vite build --mode playground`,
        );
        builds.set(name, build);
        build.catch(() => builds.delete(name));
      }
      return builds.get(name);
    }),
  );
}

const shell = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

async function run(env: Record<string, string>, command: string): Promise<void> {
  const [output, status] = await Open3.capture2e(env, command);
  if (!status.isSuccess()) throw new Error(`${command} failed:\n${output}`);
}

async function appFiles(root: string, entries: string[]): Promise<Record<string, Uint8Array>> {
  const fs = getFs();
  const files: Record<string, Uint8Array> = {};
  const walk = async (rel: string): Promise<void> => {
    const stat = await fs.stat!(root + rel);
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir!(root + rel)).sort()) {
        if (
          !/^(node_modules|dist|dist-test|.*\.tsbuildinfo)$/.test(name) &&
          !/^public\/vite(-(dev|test))?$/.test(`${rel}/${name}`) &&
          !/^app\/javascript\/.*\.(mp3|gif|webp|png|jpe?g)$/.test(`${rel}/${name}`)
        )
          await walk(`${rel}/${name}`);
      }
    } else {
      files[rel] = await fs.readFile(root + rel);
    }
  };
  for (const entry of entries) await walk(entry);
  return files;
}

async function starterImage(name: string, version: string): Promise<Uint8Array> {
  const fs = getFs();
  const [root, entries, { playground, assets, storage } = {}] = STARTERS[name];
  const open = EXAMPLES[name].open.slice(1);
  if (assets) await starterAssets([name]);
  const dir = await fs.mkdtemp!(`${Dir.tmpdir()}/trails-image-`);
  const app = await fs.mkdtemp!(`${root}.trails-image-`);
  const database = `${dir}/${name}.sqlite`;
  try {
    const files = await appFiles(root, entries);
    for (const [path, data] of Object.entries(files)) {
      await fs.mkdir!(`${app}/${path.slice(0, path.lastIndexOf("/"))}`, { recursive: true });
      await fs.writeFile!(`${app}/${path}`, data);
    }
    const script = new URL("./seed-image.ts", import.meta.url).pathname;
    await run(
      {
        TRAILS_ENV: playground ? "playground" : "development",
        SECRET_KEY_BASE_DUMMY: "1",
        DATABASE_URL: `sqlite3:${database}?timeout=5000`,
      },
      `node ${shell(script)} ${shell(`${app}/`)}`,
    );
    if (storage) Object.assign(files, await appFiles(`${app}/`, ["storage/files"]));

    await Base.establishConnection({ adapter: "sqlite3", database });
    const pool = Base.connectionPool();
    await pool.withConnection(async (conn) => {
      await conn.execute(
        "CREATE TABLE sqlar(name TEXT PRIMARY KEY, mode INT, mtime INT, sz INT, data BLOB)",
      );
      await conn.execute("CREATE TABLE trails_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)");
      if (!playground) {
        const io = await SchemaDumper.dump(pool, new StringIO(), { schemaFormat: "ts" });
        files["db/schema.ts"] = new TextEncoder().encode(io.string());
      }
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
      const { newest, signIn, guestSignIns } = EXAMPLES[name];
      const meta = {
        trails: version,
        name,
        open,
        ...(newest ? { newest } : {}),
        ...(signIn ? { sign_in: JSON.stringify(signIn) } : {}),
        ...(guestSignIns ? { guest_sign_ins: JSON.stringify(guestSignIns) } : {}),
      };
      for (const [key, value] of Object.entries(meta)) {
        await conn.execQuery("INSERT INTO trails_meta VALUES (?, ?)", "SQL", [key, value]);
      }
      await conn.execute(`PRAGMA application_id = ${APPLICATION_ID}`);
      await conn.execute(`PRAGMA user_version = ${USER_VERSION}`);
    });
  } finally {
    await Base.removeConnection();
    await fs.rm!(app, { recursive: true, force: true });
  }
  try {
    return new Uint8Array(await fs.readFile(database));
  } finally {
    await fs.rm!(dir, { recursive: true, force: true });
  }
}

/** The playground's starter images, keyed by their path in the build (`images/blog.sqlite`). */
export async function starterImages(
  names: string[] = Object.keys(STARTERS),
): Promise<Record<string, Uint8Array>> {
  const trailties = new URL("../../../trailties/package.json", import.meta.url).pathname;
  const { version } = JSON.parse(await getFs().readFile(trailties, "utf-8")) as { version: string };
  for (const table of IMAGE_TABLES) {
    if (!SchemaDumper.ignoreTables.includes(table)) SchemaDumper.ignoreTables.push(table);
  }
  const images: Record<string, Uint8Array> = {};
  for (const name of names.filter((n) => Object.hasOwn(STARTERS, n))) {
    images[`images/${name}.sqlite`] = await starterImage(name, version);
  }
  return images;
}
