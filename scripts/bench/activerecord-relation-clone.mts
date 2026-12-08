import { Base, type Relation } from "@blazetrails/activerecord";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { types } from "node:util";

const WARMUP = 50_000;
const RUNS = 15;
const CALLS = 200_000;

class Post extends Base {
  static {
    this.tableName = "posts";
    this.scope("newestFirst", function (this: Relation<Base>) {
      return this.order({ created_at: "desc", id: "desc" });
    });
    this.scope("withDetails", function (this: Relation<Base>) {
      return this.joins("INNER JOIN users ON users.id = posts.user_id").select("posts.id");
    });
  }
}

type Feed = { withDetails(): { newestFirst(): { limit(n: number): Relation<Base> } } };

let sink: unknown;

function best(fn: () => unknown): number {
  for (let i = 0; i < WARMUP; i++) sink = fn();
  let ns = Infinity;
  for (let run = 0; run < RUNS; run++) {
    const t = performance.now();
    for (let i = 0; i < CALLS; i++) sink = fn();
    ns = Math.min(ns, ((performance.now() - t) * 1e6) / CALLS);
  }
  return ns;
}

function row(name: string, ns: number): void {
  console.log(`${name.padEnd(52)} ${ns.toFixed(0).padStart(6)} ns`);
}

function withoutProxy(proto: object | null): object | null {
  if (proto === null || types.isProxy(proto)) return Object.prototype;
  return Object.create(
    withoutProxy(Object.getPrototypeOf(proto) as object | null),
    Object.getOwnPropertyDescriptors(proto),
  ) as object;
}

async function main(): Promise<void> {
  await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  const relation = (Post as unknown as Feed).withDetails().newestFirst().limit(20);
  const proto = Object.getPrototypeOf(relation) as object;
  const plain = withoutProxy(proto)!;
  console.log(`own fields: ${Object.getOwnPropertyNames(relation).length}`);
  row(
    "Object.create(proto), Proxy in the chain",
    best(() => Object.create(proto)),
  );
  row(
    "Object.create(proto), no Proxy",
    best(() => Object.create(plain)),
  );
  row(
    "Object.setPrototypeOf({}, proto), Proxy in the chain",
    best(() => Object.setPrototypeOf({}, proto)),
  );
  row(
    "Object.setPrototypeOf({}, proto), no Proxy",
    best(() => Object.setPrototypeOf({}, plain)),
  );
  row(
    "Object.setPrototypeOf({ ...relation }, proto), Proxy",
    best(() => Object.setPrototypeOf({ ...relation }, proto)),
  );
  row(
    "Object.setPrototypeOf({ ...relation }, proto), no Proxy",
    best(() => Object.setPrototypeOf({ ...relation }, plain)),
  );
  row(
    "{ __proto__: proto, ...relation }, Proxy",
    best(() => ({ __proto__: proto, ...relation })),
  );
  row(
    "{ __proto__: proto, ...relation }, no Proxy",
    best(() => ({ __proto__: plain, ...relation })),
  );
  row(
    "relation instanceof Map, Proxy in the chain",
    best(() => relation instanceof Map),
  );
  const unproxied = Object.setPrototypeOf({ ...relation }, plain) as object;
  row(
    "relation instanceof Map, no Proxy",
    best(() => unproxied instanceof Map),
  );
  row(
    "rbObjClone(relation)",
    best(() => rbObjClone(relation)),
  );
  row(
    "relation.limit(20)",
    best(() => relation.limit(20)),
  );
  void sink;
}

await main();
