/** Prints the directory of each named workspace package and of every one it needs at runtime. */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const [root, ...queue] = process.argv.slice(2);
const manifests = new Map();
for (const dir of await readdir(path.join(root, "packages"))) {
  const file = path.join(root, "packages", dir, "package.json");
  const text = await readFile(file, "utf8").catch(() => null);
  if (text !== null) manifests.set(JSON.parse(text).name, { dir: path.dirname(file), text });
}
const seen = new Set();
while (queue.length > 0) {
  const name = queue.pop();
  if (seen.has(name) || !manifests.has(name)) continue;
  seen.add(name);
  const m = JSON.parse(manifests.get(name).text);
  if (m.private === true) throw new Error(`${name} is private, so it cannot be a dependency`);
  queue.push(...Object.keys({ ...m.dependencies, ...m.optionalDependencies }));
}
for (const name of [...seen].sort()) console.log(manifests.get(name).dir);
