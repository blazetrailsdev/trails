import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = new URL("../../../../../../", import.meta.url).href;
const TMP = `${ROOT}tmp/`;
const FALLBACK = `${ROOT}packages/trailties/package.json`;
const VITEST = pathToFileURL(realpathSync(fileURLToPath(`${ROOT}node_modules/vitest`))).href;
const CACHE = join(
  process.env.ISOLATION_TEMPLATES ?? fileURLToPath(TMP),
  "isolation-resolve-cache.json",
);
const LIB = /^(.*\/packages\/[^/]+)\/lib\/(.+?)(?:\.d)?\.[jt]s$/;
const isRunner = process.argv[1] === fileURLToPath(new URL("runner.mjs", import.meta.url));

const read = () => (existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {});
const cache = read();
const added = {};

function dist(url) {
  const match = LIB.exec(url);
  if (!match || match[2].includes("/templates/")) return url;
  const built = `${match[1]}/dist/${match[2]}.js`;
  if (!existsSync(fileURLToPath(built)))
    throw new Error(`ISOLATION_DIST=1 but ${fileURLToPath(built)} is not built`);
  return built;
}

function find(specifier, context, next) {
  if (!isRunner) return next(specifier, context);
  const parent = context.parentURL;
  if (/^\.{1,2}\/|^\/|^file:/.test(specifier) && parent?.startsWith("file:")) {
    const url = new URL(specifier, parent);
    const built = dist(url.href);
    if (built !== url.href) return next(built, context);
    const source = url.href.replace(/\.js(?=$|\?)/, ".ts");
    if (source !== url.href && !existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(source)))
      return next(source, context);
  }
  try {
    return next(specifier, context);
  } catch (error) {
    if (error.code !== "ERR_MODULE_NOT_FOUND" || /^[./]|^\w+:/.test(specifier)) throw error;
    if (specifier.startsWith("@vitest/"))
      return next(specifier, { ...context, parentURL: `${VITEST}/package.json` });
    const linked = /^@blazetrails\/([^/]+)/.exec(specifier);
    const own = linked && `${ROOT}packages/${linked[1]}/package.json`;
    return next(specifier, { ...context, parentURL: own ?? FALLBACK });
  }
}

const cacheable = (url) => url?.startsWith(ROOT) && !url.startsWith(TMP) && !url.includes("?");

registerHooks({
  resolve(specifier, context, next) {
    const { parentURL, conditions } = context;
    if (!cacheable(parentURL) || conditions.includes("require"))
      return find(specifier, context, next);
    const parent = parentURL.slice(ROOT.length);
    const hit = cache[parent]?.[specifier];
    if (hit) return { url: hit[0], format: hit[1], shortCircuit: true };
    const found = find(specifier, context, next);
    if (found.url.startsWith("node:") || cacheable(found.url))
      (added[parent] ??= {})[specifier] = [found.url, found.format];
    return found;
  },
});

export function saveCache() {
  if (Object.keys(added).length === 0 || !existsSync(dirname(CACHE))) return;
  const merged = read();
  for (const [parent, entries] of Object.entries(added))
    Object.assign((merged[parent] ??= {}), entries);
  writeFileSync(`${CACHE}.${process.pid}`, JSON.stringify(merged));
  renameSync(`${CACHE}.${process.pid}`, CACHE);
  for (const [parent, entries] of Object.entries(added)) {
    Object.assign((cache[parent] ??= {}), entries);
    delete added[parent];
  }
}
process.on("exit", saveCache);
