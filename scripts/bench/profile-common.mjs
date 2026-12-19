import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function shortUrl(url) {
  return url
    .replace(/^file:\/\//, "")
    .replace(/.*\/node_modules\/\.pnpm\/[^/]+\/node_modules\//, "nm:")
    .replace(/.*\/packages\/([^/]+)\/(?:dist|lib)\//, "$1/")
    .replace(APP_PREFIX, "app/");
}

const APP_PREFIX = new RegExp(
  `.*${(process.env.APP_DIR ?? "examples/conduit").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`,
);

export function frameKey(callFrame) {
  const url = shortUrl(callFrame.url);
  return `${callFrame.functionName || "(anonymous)"} ${url}:${callFrame.lineNumber + 1}`;
}

export function framePackage(callFrame) {
  const url = shortUrl(callFrame.url);
  if (url === "")
    return callFrame.functionName.startsWith("(")
      ? callFrame.functionName
      : `(${callFrame.functionName || "native"})`;
  if (url.startsWith("node:")) return "node:internal";
  return url.split("/")[0];
}

/** Reads a profile file, or picks the one profile in a directory that did the
 * most work outside Node's own code: `--cpu-prof` also profiles the
 * `trails server` launcher, which is almost all `node:internal`. */
export function loadProfile(path, extension, score) {
  const files = statSync(path).isDirectory()
    ? readdirSync(path)
        .filter((f) => f.endsWith(extension))
        .map((f) => join(path, f))
    : [path];
  if (files.length === 0) throw new Error(`no ${extension} in ${path}`);
  const profiles = files.map((file) => ({ file, profile: JSON.parse(readFileSync(file, "utf8")) }));
  profiles.sort((a, b) => score(b.profile) - score(a.profile));
  return profiles[0];
}

export function top(map, n) {
  return [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function add(map, key, value) {
  map.set(key, (map.get(key) ?? 0) + value);
}
