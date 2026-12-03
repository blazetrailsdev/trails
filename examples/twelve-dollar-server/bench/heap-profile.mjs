import { pathToFileURL } from "node:url";
import { add, frameKey, framePackage, loadProfile, top } from "./profile-common.mjs";

/** Bytes allocated outside `node:internal`: picks the server's profile over the launcher's. */
export function heapServerScore(profile) {
  let score = 0;
  const walk = (node) => {
    if (framePackage(node.callFrame) !== "node:internal") score += node.selfSize;
    for (const child of node.children ?? []) walk(child);
  };
  walk(profile.head);
  return score;
}

/**
 * Ranks a sampling heap profile's allocated bytes by function or package,
 * inclusive of callees, or by the callers of an allocation site. Run as
 * `node heap-profile.mjs <profile|dir> <requests> [self|pkg|incl|callers] [rows] [site]`.
 */
export function analyzeHeap(profile) {
  const nodes = [];
  const walk = (node, stack) => {
    const k = frameKey(node.callFrame);
    nodes.push({ node, key: k, stack });
    for (const child of node.children ?? []) walk(child, [...stack, k]);
  };
  walk(profile.head, []);
  const total = nodes.reduce((s, { node }) => s + node.selfSize, 0);
  return {
    total,
    self() {
      const m = new Map();
      for (const { node, key } of nodes) if (node.selfSize) add(m, key, node.selfSize);
      return m;
    },
    packages() {
      const m = new Map();
      for (const { node } of nodes)
        if (node.selfSize) add(m, framePackage(node.callFrame), node.selfSize);
      return m;
    },
    inclusive() {
      const m = new Map();
      for (const { node, key, stack } of nodes) {
        if (!node.selfSize) continue;
        for (const k of new Set([...stack, key])) add(m, k, node.selfSize);
      }
      return m;
    },
    callers(site) {
      const m = new Map();
      for (const { node, key, stack } of nodes) {
        if (!node.selfSize || !key.includes(site)) continue;
        add(m, stack.slice(-3).reverse().join(" < "), node.selfSize);
      }
      return m;
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path, requests, mode = "self", rows = "40", site] = process.argv.slice(2);
  const reqs = Number(requests);
  if (!(reqs > 0)) throw new Error("pass the measured run's request count");
  const { file, profile } = loadProfile(path, ".heapprofile", heapServerScore);
  const heap = analyzeHeap(profile);
  if (mode === "callers" && site === undefined)
    throw new Error("callers needs an allocation site to match");
  const table = {
    self: () => heap.self(),
    pkg: () => heap.packages(),
    incl: () => heap.inclusive(),
    callers: () => heap.callers(site),
  }[mode];
  if (table === undefined) throw new Error(`unknown mode ${mode}`);
  console.log(
    `${file}: ${(heap.total / 1e6).toFixed(0)} MB sampled, ${(heap.total / reqs / 1024).toFixed(1)} KB/request`,
  );
  for (const [k, b] of top(table(), Number(rows))) {
    console.log(
      `${((100 * b) / heap.total).toFixed(2).padStart(6)}% ${(b / reqs / 1024).toFixed(2).padStart(7)} KB  ${k}`,
    );
  }
}
