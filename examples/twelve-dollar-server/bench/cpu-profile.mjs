import { pathToFileURL } from "node:url";
import { add, frameKey, framePackage, loadProfile, top } from "./profile-common.mjs";

const IDLE = new Set(["(idle)", "(program)", "(garbage collector)"]);

/**
 * Ranks a `--cpu-prof` profile's busy (non-idle) time: self time by function or
 * package, inclusive time, time under a function, the callers of a function,
 * and one package's time charged to its nearest caller outside it. Run as
 * `node cpu-profile.mjs <profile|dir> [self|pkg|incl|under|callers|attribute] [rows] [filter]`.
 */
export function analyzeCpu(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map();
  for (let i = 0; i < profile.samples.length; i++)
    add(self, profile.samples[i], profile.timeDeltas[i] ?? 0);
  let total = 0;
  let busy = 0;
  for (const [id, t] of self) {
    total += t;
    if (byId.get(id).callFrame.functionName !== "(idle)") busy += t;
  }
  const key = (id) => frameKey(byId.get(id).callFrame);
  const ancestors = function* (id) {
    for (let c = id; c != null; c = parent.get(c)) yield c;
  };
  const busySelf = [...self].filter(([id]) => byId.get(id).callFrame.functionName !== "(idle)");
  return {
    total,
    busy,
    self() {
      const m = new Map();
      for (const [id, t] of busySelf) add(m, key(id), t);
      return m;
    },
    packages() {
      const m = new Map();
      for (const [id, t] of busySelf) add(m, framePackage(byId.get(id).callFrame), t);
      return m;
    },
    inclusive() {
      const m = new Map();
      for (const [id, t] of busySelf) {
        const seen = new Set();
        for (const c of ancestors(id)) {
          const k = key(c);
          if (!seen.has(k)) {
            seen.add(k);
            add(m, k, t);
          }
        }
      }
      return m;
    },
    under(filter) {
      const m = new Map();
      for (const [id, t] of busySelf) {
        for (const c of ancestors(id)) {
          if (key(c).includes(filter)) {
            add(m, key(id), t);
            break;
          }
        }
      }
      return m;
    },
    callers(filter, depth = 4) {
      const m = new Map();
      for (const [id, t] of busySelf) {
        if (!key(id).includes(filter)) continue;
        const chain = [...ancestors(parent.get(id))].slice(0, depth);
        add(m, chain.map((c) => key(c).split(" ")[0]).join(" < "), t);
      }
      return m;
    },
    attribute(pkg) {
      const m = new Map();
      const inPkg = (id) => framePackage(byId.get(id).callFrame) === pkg;
      for (const [id, t] of busySelf) {
        if (!inPkg(id)) continue;
        let entry = id;
        while (parent.get(entry) != null && inPkg(parent.get(entry))) entry = parent.get(entry);
        const outside = parent.get(entry);
        add(m, `${key(entry).split(" ")[0]}  <=  ${outside == null ? "(root)" : key(outside)}`, t);
      }
      return m;
    },
  };
}

/** Busy time outside `node:internal`: picks the server's profile over the launcher's. */
export function serverScore(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let score = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const frame = byId.get(profile.samples[i]).callFrame;
    if (!IDLE.has(frame.functionName) && framePackage(frame) !== "node:internal")
      score += profile.timeDeltas[i] ?? 0;
  }
  return score;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path, mode = "self", rows = "40", filter] = process.argv.slice(2);
  const { file, profile } = loadProfile(path, ".cpuprofile", serverScore);
  const cpu = analyzeCpu(profile);
  if ((mode === "under" || mode === "callers") && filter === undefined) {
    throw new Error(`${mode} needs a function to match`);
  }
  const table = {
    self: () => cpu.self(),
    pkg: () => cpu.packages(),
    incl: () => cpu.inclusive(),
    under: () => cpu.under(filter),
    callers: () => cpu.callers(filter),
    attribute: () => cpu.attribute(filter ?? "ruby-compat"),
  }[mode];
  if (table === undefined) throw new Error(`unknown mode ${mode}`);
  console.log(
    `${file}: ${(cpu.total / 1e6).toFixed(1)} s sampled, ${(cpu.busy / 1e6).toFixed(1)} s busy`,
  );
  for (const [k, t] of top(table(), Number(rows))) {
    console.log(`${((100 * t) / cpu.busy).toFixed(2).padStart(6)}%  ${k}`);
  }
}
