// Ranks a sampling heap profile from the allocation pass. Usage:
//   node heap-profile.mjs <profile|dir> <requests> [self|pkg|incl|callers] [rows] [site]
// Figures are bytes allocated per request over the measured run; callers <site>
// shows the three frames above each allocation site matching <site>.
import { pathToFileURL } from "node:url";
import { add, frameKey, framePackage, loadProfile, top } from "./profile-common.mjs";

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
        if (!node.selfSize || !key.startsWith(site)) continue;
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
  const { file, profile } = loadProfile(path, ".heapprofile", (p) => JSON.stringify(p).length);
  const heap = analyzeHeap(profile);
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
