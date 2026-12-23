import { createHash, type Hash } from "crypto";
import * as fs from "fs/promises";
import * as path from "path";

interface Options {
  inputs: readonly string[];
  outputs: readonly string[];
  stamp: string;
  build: () => Promise<void>;
}

const isMissing = (error: unknown) => (error as { code?: string }).code === "ENOENT";

async function hashInto(hash: Hash, file: string): Promise<void> {
  const isDist = file.includes(`${path.sep}dist${path.sep}`);
  try {
    if ((await fs.stat(file)).isDirectory()) {
      hash.update(`directory ${file}\0`);
      for (const name of (await fs.readdir(file)).sort())
        await hashInto(hash, path.join(file, name));
    } else if (!isDist || /\.d\.[cm]?ts$/.test(file)) {
      hash.update(`file ${file}\0`).update(
        createHash("sha256")
          .update(await fs.readFile(file))
          .digest(),
      );
    }
  } catch (error) {
    if (!isMissing(error)) throw error;
    hash.update(`missing ${file}\0`);
  }
}

async function digest(files: readonly string[]): Promise<string> {
  const hash = createHash("sha256");
  for (const file of files) await hashInto(hash, file);
  return hash.digest("hex");
}

async function outputsExist(outputs: readonly string[]): Promise<boolean> {
  const found = await Promise.all(
    outputs.map((file) =>
      fs.stat(file).then(
        () => true,
        () => false,
      ),
    ),
  );
  return found.every(Boolean);
}

export async function compilerInputs(packages: string): Promise<string[]> {
  const byName = new Map<string, { dir: string; dependencies: string[] }>();
  for (const name of (await fs.readdir(packages)).sort()) {
    const dir = path.join(packages, name);
    const text = await fs.readFile(path.join(dir, "package.json"), "utf8").catch(() => null);
    if (text === null) continue;
    const manifest = JSON.parse(text) as {
      name: string;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };
    const peers = name === "trails-tsc" ? manifest.peerDependencies : {};
    byName.set(manifest.name, {
      dir,
      dependencies: Object.keys({ ...manifest.dependencies, ...peers }),
    });
  }
  const seen = new Set<string>();
  const todo = ["trails-tsc", "actionview"].map((n) => `@blazetrails/${n}`);
  const inputs: string[] = [];
  for (let name = todo.pop(); name !== undefined; name = todo.pop()) {
    const found = byName.get(name);
    if (found === undefined || seen.has(name)) continue;
    seen.add(name);
    todo.push(...found.dependencies);
    for (const part of ["package.json", "lib", "dist"]) inputs.push(path.join(found.dir, part));
  }
  return [
    ...inputs.sort(),
    path.join(packages, "../pnpm-lock.yaml"),
    path.join(packages, "../tsconfig.json"),
    path.join(packages, "trails-tsc/node_modules/typescript-5/package.json"),
  ];
}

export async function buildUnlessUnchanged({
  inputs,
  outputs,
  stamp,
  build,
}: Options): Promise<void> {
  const before = await digest(inputs);
  const stored = await fs.readFile(stamp, "utf8").catch(() => null);
  if (
    stored !== null &&
    (await outputsExist(outputs)) &&
    stored === `${before} ${await digest(outputs)}`
  )
    return;
  await fs.rm(stamp, { force: true });
  await build();
  if ((await digest(inputs)) !== before) return;
  await fs.mkdir(path.dirname(stamp), { recursive: true });
  const staged = await fs.mkdtemp(`${stamp}-`);
  try {
    await fs.writeFile(path.join(staged, "stamp"), `${before} ${await digest(outputs)}`);
    await fs.rename(path.join(staged, "stamp"), stamp);
  } finally {
    await fs.rm(staged, { recursive: true, force: true });
  }
}
