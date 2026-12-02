import {
  extend,
  first,
  include,
  isNil,
  rbCallSuper,
  rbClearMethodCache,
  rbEqual,
  rbFSend,
  rbObjClass,
  rbObjDup,
  rbObjIsKindOf,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat";
import { upcase } from "@blazetrails/ruby-compat/string/case-mapping";

const WARMUP = 200_000;
const RUNS = 5;
const CALLS = 2_000_000;
const SLOW_CALLS = 200_000;

class Three {
  a = 1;
  b = "two";
  c = [3];
}

class Base {
  greet(): string {
    return "base";
  }
}

class A extends Base {
  #title = "t";
  foo(i: number): number {
    return i + 1;
  }
  get title(): string {
    return this.#title;
  }
  set title(value: string) {
    this.#title = value;
  }
}

function greet(this: A): string {
  return rbCallSuper(this, greet) as string;
}
include(A, { greet });

const M = { extra: () => 1 };
const inst = new A();
const three = new Three();
const other = new A();
const str = "hello world";
const str2 = "hello there";
const arr = [1, 2, 3, 4, 5, 6, 7, 8];
const plain = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
let sink: unknown;

type Case = [name: string, fn: (i: number) => unknown, calls?: number];

const CASES: Case[] = [
  ["loop floor", (i) => i],
  ['rbFSend(inst, "foo", i), a method', (i) => rbFSend(inst, "foo", i)],
  ["  native inst.foo(i)", (i) => inst.foo(i)],
  ['rbFSend(inst, "title"), a getter', () => rbFSend(inst, "title")],
  ["  native inst.title", () => inst.title],
  ['rbFSend(inst, "title=", v), a writer', () => rbFSend(inst, "title=", "u")],
  ['rbFSend(str, "size")', () => rbFSend(str, "size")],
  ['rbFSend(arr, "size")', () => rbFSend(arr, "size")],
  ['rbFSend(arr, "first")', () => rbFSend(arr, "first")],
  ["  first(arr)", () => first(arr)],
  ['rbObjRespondTo(inst, "foo") hit', () => rbObjRespondTo(inst, "foo")],
  ['rbObjRespondTo(inst, "nope") miss', () => rbObjRespondTo(inst, "nope")],
  ['rbObjRespondTo(str, "size") hit', () => rbObjRespondTo(str, "size")],
  ['rbObjRespondTo(str, "nope") miss', () => rbObjRespondTo(str, "nope")],
  ['rbObjRespondTo(arr, "size") hit', () => rbObjRespondTo(arr, "size")],
  ['rbObjRespondTo(arr, "nope") miss', () => rbObjRespondTo(arr, "nope")],
  ['rbObjRespondTo(plain, "a") hit', () => rbObjRespondTo(plain, "a")],
  ['rbObjRespondTo(plain, "nope") miss', () => rbObjRespondTo(plain, "nope")],
  [
    'rbObjRespondTo(inst, "foo") after rbClearMethodCache()',
    () => {
      rbClearMethodCache();
      return rbObjRespondTo(inst, "foo");
    },
  ],
  ["rbObjClass(inst)", () => rbObjClass(inst)],
  ["rbObjIsKindOf(inst, A)", () => rbObjIsKindOf(inst, A)],
  ["  native inst instanceof A", () => inst instanceof A],
  ["rbEqual(str, str) hit", () => rbEqual(str, str)],
  ["rbEqual(str, str) miss", () => rbEqual(str, str2)],
  ["rbEqual(num, num) hit", (i) => rbEqual(i, i)],
  ["rbEqual(num, num) miss", (i) => rbEqual(i, i + 1)],
  ["rbEqual(obj, obj) hit", () => rbEqual(inst, inst)],
  ["rbEqual(obj, obj) miss", () => rbEqual(inst, other)],
  ["  native ===", () => (inst as unknown) === other],
  ["isNil(inst)", () => isNil(inst)],
  ["upcase(str, [])", () => upcase(str, []), SLOW_CALLS],
  ["  native str.toUpperCase()", () => str.toUpperCase()],
  ["rbObjDup(instance, 3 ivars)", () => rbObjDup(three), SLOW_CALLS],
  ["rbObjDup(plain six-field object)", () => rbObjDup(plain), SLOW_CALLS],
  [
    "  native Object.assign(Object.create(proto), o)",
    () => Object.assign(Object.create(Three.prototype) as object, three),
  ],
  ["extend(obj, M) on a fresh object", () => extend({}, M), SLOW_CALLS],
  ["rbCallSuper(this, greet)", () => inst.greet()],
];

function time(fn: (i: number) => unknown, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) sink = fn(i);
  return ((performance.now() - t) * 1e6) / calls;
}

console.log(`node ${globalThis.process?.versions.node}; best of ${RUNS} runs, ns per call`);
for (const [name, fn, calls = CALLS] of CASES) {
  time(fn, Math.min(WARMUP, calls));
  let best = Infinity;
  for (let run = 0; run < RUNS; run++) best = Math.min(best, time(fn, calls));
  console.log(`${name.padEnd(58)}${best.toFixed(best < 100 ? 1 : 0).padStart(10)}`);
}
if (sink === Symbol()) console.log(sink);
