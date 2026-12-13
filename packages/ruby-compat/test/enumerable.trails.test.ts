import { describe, expect, it } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import {
  AsyncEnumerable,
  Enumerable,
  eachCons,
  grep,
  eachWithIndex,
  eachWithObject,
  eachSlice,
  isAll,
  isInclude,
  maxBy,
  minBy,
  sortBy,
  filterMap,
  find,
  findAll,
  first,
  groupBy,
  map,
  partition,
  reduce,
  sum,
  tally,
  drop,
  take,
  takeWhile,
} from "../lib/enumerable.js";
import { Enumerator } from "../lib/enumerator.js";
import { Hash } from "../lib/hash.js";
import { include } from "../lib/include.js";
import { Rational } from "../lib/rational.js";
import { TypeError as RbTypeError } from "../lib/type-error.js";

class Bag {
  yielded = 0;
  constructor(private readonly items: unknown[]) {}

  each(block: (i: unknown) => void): void {
    for (const i of this.items) {
      this.yielded += 1;
      block(i);
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class LazyBag {
  constructor(private readonly items: unknown[]) {}

  each(block: (i: unknown) => void): Promise<void> {
    return Promise.resolve().then(() => this.items.forEach((i) => block(i)));
  }
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface LazyBag {
  [Symbol.iterator](): IterableIterator<unknown>;
  map<R>(block: (i: unknown) => R): Promise<R[]>;
  findAll(block: (i: unknown) => unknown): Promise<unknown[]>;
  drop(n: number): Promise<unknown[]>;
  sum(): Promise<unknown>;
  first(n?: number): Promise<unknown>;
  isAny(): Promise<boolean>;
  isInclude(val: unknown): Promise<boolean>;
}

include(LazyBag, Enumerable);

describe("Enumerable over an each that answers a promise", () => {
  it("each member answers a promise of what it answers over a synchronous each", async () => {
    const bag = new LazyBag([1, null, 2, 3]);
    expect(await bag.map((i) => i)).toEqual([1, null, 2, 3]);
    expect(await bag.findAll((i) => i)).toEqual([1, 2, 3]);
    expect(await bag.drop(2)).toEqual([2, 3]);
    expect(await new LazyBag([1, 2, 3]).sum()).toBe(6);
  });

  it("a member that breaks out of each still answers", async () => {
    const bag = new LazyBag([1, 2, 3]);
    expect(await bag.first()).toBe(1);
    expect(await bag.first(2)).toEqual([1, 2]);
    expect(await bag.isAny()).toBe(true);
    expect(await bag.isInclude(2)).toBe(true);
  });

  it("an error raised by the block rejects", async () => {
    const boom = new Error("boom");
    await expect(
      new LazyBag([1]).map(() => {
        throw boom;
      }),
    ).rejects.toBe(boom);
  });

  it("Symbol.iterator raises, since each has yielded nothing yet", () => {
    expect(() => [...new LazyBag([1])]).toThrow(TypeError);
  });

  it("Symbol.iterator raises over an each that rejects, and leaves no unhandled rejection", async () => {
    const bag = new LazyBag([1]);
    const boom = new Error("boom");
    bag.each = () => Promise.reject(boom);
    expect(() => [...bag]).toThrow(TypeError);
    await expect(bag.map((i) => i)).rejects.toBe(boom);
  });
});

describe("Enumerable", () => {
  it("eachWithObject awaits a block that answers a promise before yielding the next element", async () => {
    const seen: string[] = [];
    const memo = eachWithObject(["a", "b", "c"], [] as string[], async (i, m) => {
      seen.push(`start ${i}`);
      await Promise.resolve();
      m.push(i);
      seen.push(`end ${i}`);
    });
    expect(memo).toBeInstanceOf(Promise);
    expect(await memo).toEqual(["a", "b", "c"]);
    expect(seen).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("eachWithIndex awaits a block that answers a promise and answers the receiver", async () => {
    const ary = ["a", "b"];
    const seen: [string, number][] = [];
    const result = eachWithIndex(ary, async (i, n) => {
      await Promise.resolve();
      seen.push([i, n]);
    });
    expect(await result).toBe(ary);
    expect(seen).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
  });

  it("eachWithObject awaits each block in turn over a receiver whose each yields", async () => {
    const seen: string[] = [];
    const hash = new Hash<string, number>().set("a", 1).set("b", 2);
    const memo = eachWithObject(new Enumerable(hash), [] as string[], async ([k], m) => {
      seen.push(`start ${k}`);
      await Promise.resolve();
      m.push(k);
      seen.push(`end ${k}`);
    });
    expect(memo).toBeInstanceOf(Promise);
    expect(await memo).toEqual(["a", "b"]);
    expect(seen).toEqual(["start a", "end a", "start b", "end b"]);
  });

  it("eachWithObject streams through each when the block answers no promise", () => {
    const seen: string[] = [];
    const receiver = {
      each(block: (i: number) => void) {
        for (const i of [1, 2]) {
          seen.push(`yield ${i}`);
          block(i);
        }
      },
    };
    expect(
      eachWithObject(receiver, [] as number[], (i, m) => seen.push(`block ${i}`) && m.push(i)),
    ).toEqual([1, 2]);
    expect(seen).toEqual(["yield 1", "block 1", "yield 2", "block 2"]);
  });

  it("isAll breaks on the first element that fails RTEST", () => {
    const seen: number[] = [];
    expect(isAll([1, 2, 3], (i: number) => (seen.push(i), i < 2))).toBe(false);
    expect(seen).toEqual([1, 2]);
    expect(isAll([0, ""])).toBe(true);
    expect(isAll([1, null])).toBe(false);
    expect(isAll(new Map([["a", 1]]), ([, v]: [string, number]) => v === 1)).toBe(true);
  });

  it("eachWithIndex yields each element with its count and answers the receiver", () => {
    const seen: [string, number][] = [];
    const ary = ["a", "b", "c"];
    expect(eachWithIndex(ary, (i, n) => seen.push([i, n]))).toBe(ary);
    expect(seen).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("findAll keeps each element whose block result RTESTs", () => {
    expect(Enumerable.prototype.findAll.call(new Bag([1, null, 0, false, ""]), (i) => i)).toEqual([
      1,
      0,
      "",
    ]);
  });

  it("map collects the block's result for each element", () => {
    expect(Enumerable.prototype.map.call(new Bag([1, 2, 3]), (i) => (i as number) * 2)).toEqual([
      2, 4, 6,
    ]);
  });

  it("first stops each after the first element and answers nil when empty", () => {
    const bag = new Bag([1, 2, 3]);
    expect(Reflect.apply(Enumerable.prototype.first, bag, [])).toBe(1);
    expect(bag.yielded).toBe(1);
    expect(Reflect.apply(Enumerable.prototype.first, new Bag([]), [])).toBeNull();
  });

  it("first(n) takes n elements and rejects a negative size", () => {
    const bag = new Bag([1, 2, 3]);
    expect(Enumerable.prototype.first.call(bag, 2)).toEqual([1, 2]);
    expect(bag.yielded).toBe(2);
    expect(Enumerable.prototype.first.call(bag, 0)).toEqual([]);
    expect(() => Enumerable.prototype.first.call(bag, -1)).toThrow(ArgumentError);
  });

  it("drop skips n elements and rejects a negative size", () => {
    const bag = new Bag([1, 2, 3]);
    expect(Enumerable.prototype.drop.call(bag, 1)).toEqual([2, 3]);
    expect(Enumerable.prototype.drop.call(bag, 0)).toEqual([1, 2, 3]);
    expect(Enumerable.prototype.drop.call(bag, 50)).toEqual([]);
    expect(() => Enumerable.prototype.drop.call(bag, -1)).toThrow(ArgumentError);
  });

  it("any? / one? / none? test pattern === element for an argument", () => {
    class Klass {}
    const bag = new Bag([new Klass(), 1, new Klass()]);
    expect(Enumerable.prototype.isAny.call(bag, Klass)).toBe(true);
    expect(Enumerable.prototype.isAny.call(bag, String)).toBe(false);
    expect(Enumerable.prototype.isOne.call(bag, Klass)).toBe(false);
    expect(Enumerable.prototype.isOne.call(bag, (i: unknown) => i === 1)).toBe(true);
    expect(Enumerable.prototype.isOne.call(new Bag([null, 1]))).toBe(true);
    expect(Enumerable.prototype.isNone.call(bag, String)).toBe(true);
    expect(Enumerable.prototype.isNone.call(bag, Klass)).toBe(false);
    expect(Enumerable.prototype.isNone.call(new Bag([null, false]))).toBe(true);
    expect(() => Enumerable.prototype.isOne.call(bag, Klass, Klass)).toThrow(ArgumentError);
  });

  it("isAny? RTESTs the element, or the block's result", () => {
    expect(Enumerable.prototype.isAny.call(new Bag([null, false, 0]))).toBe(true);
    expect(Enumerable.prototype.isAny.call(new Bag([null, false]))).toBe(false);
    const bag = new Bag([1, 2, 3]);
    expect(Enumerable.prototype.isAny.call(bag, (i: unknown) => i === 1)).toBe(true);
    expect(bag.yielded).toBe(1);
  });

  it("select is findAll", () => {
    expect(Enumerable.prototype.select).toBe(Enumerable.prototype.findAll);
  });

  it("select over a wrapped Set keeps the RTEST elements, and answers to_a without a block", () => {
    const set = new Set([1, 0, null, 2]);
    expect(new Enumerable(set).select((i) => i)).toEqual([1, 0, 2]);
    expect(new Enumerable(set).select()).toEqual([1, 0, null, 2]);
  });

  it("isInclude asks rb_equal of each element and stops at the first hit", () => {
    const eq = { equals: (other: unknown) => other === "x" };
    const bag = new Bag([1, eq, 3]);
    expect(Enumerable.prototype.isInclude.call(bag, "x")).toBe(true);
    expect(bag.yielded).toBe(2);
    expect(Enumerable.prototype.isInclude.call(new Bag([1, 2]), "1")).toBe(false);
  });

  it("count counts what each yields", () => {
    expect(Enumerable.prototype.count.call(new Bag([1, 2, 3]))).toBe(3);
    expect(Enumerable.prototype.count.call(new Bag([1, 2, 2]), 2)).toBe(2);
  });

  it("Symbol.iterator iterates what each yields, on an includer", () => {
    class Included extends Bag {}
    include(Included, Enumerable);
    const bag = new Included([1, 2, 3]) as Included & Iterable<unknown>;
    expect([...bag]).toEqual([1, 2, 3]);
    expect(Array.from(bag)).toEqual([1, 2, 3]);
    const seen: unknown[] = [];
    for (const i of bag) seen.push(i);
    expect(seen).toEqual([1, 2, 3]);
  });

  it("an includer's own Symbol.iterator is not replaced", () => {
    class Own extends Bag {
      *[Symbol.iterator](): IterableIterator<unknown> {
        yield "own";
      }
    }
    include(Own, Enumerable);
    expect([...new Own([1])]).toEqual(["own"]);
  });

  it("Symbol.iterator sits beneath the includer and above its superclass", () => {
    class Parent extends Bag {
      *[Symbol.iterator](): IterableIterator<unknown> {
        yield "parent";
      }
    }
    class Child extends Parent {}
    include(Child, Enumerable);
    expect([...new Child([1, 2])]).toEqual([1, 2]);
    expect([...new Parent([1, 2])]).toEqual(["parent"]);
  });
});

class AsyncBag {
  constructor(private readonly items: unknown[]) {}

  each(): AsyncIterable<unknown>;
  each(block: (i: unknown) => unknown): Promise<void>;
  each(block?: (i: unknown) => unknown): AsyncIterable<unknown> | Promise<void> {
    const items = this.items;
    const enumerator = (async function* () {
      yield* items;
    })();
    if (!block) return enumerator;
    return (async () => {
      for await (const i of enumerator) await block(i);
    })();
  }
}

describe("AsyncEnumerable", () => {
  it("toA collects what each yields", async () => {
    expect(await AsyncEnumerable.toA.call(new AsyncBag([1, 2, 3]))).toEqual([1, 2, 3]);
  });

  it("isAny stops at the block's first truthy result, with Ruby truthiness", async () => {
    const seen: number[] = [];
    const block = async (i: unknown) => {
      seen.push(i as number);
      return i === 2 ? 0 : null;
    };
    expect(await AsyncEnumerable.isAny.call([1, 2, 3], block)).toBe(true);
    expect(seen).toEqual([1, 2]);
    expect(await AsyncEnumerable.isAny.call([1], block)).toBe(false);
  });

  it("map awaits the block before the next element, as an Array or through each", async () => {
    for (const receiver of [[1, 2, 3], new AsyncBag([1, 2, 3])]) {
      const seen: string[] = [];
      const result = await AsyncEnumerable.map.call(receiver, async (i) => {
        seen.push(`start ${i}`);
        await Promise.resolve();
        seen.push(`end ${i}`);
        return (i as number) * 2;
      });
      expect(result).toEqual([2, 4, 6]);
      expect(seen).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
    }
  });

  it("sum adds the elements to the initial value, as enum_sum does", async () => {
    expect(await AsyncEnumerable.sum.call(new AsyncBag([1, 2, 3]))).toBe(6);
    expect(await AsyncEnumerable.sum.call(new AsyncBag([]))).toBe(0);
    expect(await AsyncEnumerable.sum.call(new AsyncBag([1, 2]), 10)).toBe(13);
    expect(await AsyncEnumerable.sum.call(new AsyncBag([0.1, 0.2, 0.3]))).toBe(0.6);
    expect(await AsyncEnumerable.sum.call(new AsyncBag(["a", "b"]), "x")).toBe("xab");
    const half = new Rational(1, 2);
    expect(await AsyncEnumerable.sum.call(new AsyncBag([half, half, half]))).toEqual(
      new Rational(3, 2),
    );
  });

  it("first breaks out of each after the elements it takes", async () => {
    const first = AsyncEnumerable.first as (this: object, n?: number) => Promise<unknown>;
    const bag = new AsyncBag([1, 2, 3]);
    expect(await first.call(bag)).toBe(1);
    expect(await first.call(bag, 2)).toEqual([1, 2]);
    expect(await first.call(new AsyncBag([]))).toBeNull();
  });

  it("reverseEach yields to_a from the last element, and answers an enumerator with no block", async () => {
    const reverseEach = AsyncEnumerable.reverseEach as (
      this: object,
      block?: (i: unknown) => unknown,
    ) => unknown;
    const bag = new AsyncBag([1, 2, 3]);
    const yielded: unknown[] = [];
    expect(await reverseEach.call(bag, (i) => yielded.push(i))).toBe(bag);
    expect(yielded).toEqual([3, 2, 1]);
    const enumerator = reverseEach.call(bag) as {
      first(n?: number): Promise<unknown>;
      toA(): Promise<unknown[]>;
    };
    expect(await enumerator.first()).toBe(3);
    expect(await enumerator.first(2)).toEqual([3, 2]);
    expect(await enumerator.toA()).toEqual([3, 2, 1]);
  });

  it("sum rejects a second initial value", async () => {
    await expect(AsyncEnumerable.sum.call(new AsyncBag([1]), 1, 2)).rejects.toThrow(
      "wrong number of arguments (given 2, expected 0..1)",
    );
    expect(() => Enumerable.prototype.sum.call(new Bag([1]), 1, 2)).toThrow(ArgumentError);
    expect(Enumerable.prototype.sum.call(new Bag([1, 2]), (i: unknown) => (i as number) * 2)).toBe(
      6,
    );
  });

  it("sum awaits the block before each yields the next element", async () => {
    const events: string[] = [];
    const total = await AsyncEnumerable.sum.call(new AsyncBag([1, 2]), async (i: unknown) => {
      events.push(`enter ${i}`);
      await Promise.resolve();
      events.push(`leave ${i}`);
      return (i as number) * 2;
    });
    expect(total).toBe(6);
    expect(events).toEqual(["enter 1", "leave 1", "enter 2", "leave 2"]);
  });

  it("the async iterator reads the blockless each", async () => {
    class Included extends AsyncBag {}
    include(Included, AsyncEnumerable);
    const seen: unknown[] = [];
    for await (const i of new Included([1, 2]) as unknown as AsyncIterable<unknown>) seen.push(i);
    expect(seen).toEqual([1, 2]);
  });
});

describe("Enumerable#reduce", () => {
  it("answers nil for an empty receiver and the initial value when one is given", () => {
    expect(reduce([], ":merge")).toBeNull();
    expect(reduce([], 10, ":+")).toBe(10);
    expect(reduce(new Bag([]), ":+")).toBeNull();
  });

  it("answers a lone element without sending the operation", () => {
    const only = new Hash<string, number>();
    expect(reduce([only], ":merge")).toBe(only);
  });

  it("sends the Symbol operation to the memo with each element", () => {
    expect(reduce([1, 2, 3], ":+")).toBe(6);
    expect(reduce([1, 2.5], ":+")).toBe(3.5);
    expect(reduce([1, 2], 10, ":+")).toBe(13);
    expect(reduce([["a"], ["b"]], "+")).toEqual(["a", "b"]);
    expect(reduce(new Bag([1, 2, 3]), ":+")).toBe(6);
  });

  it("merges Hashes into a new one that keeps the first's identity comparison", () => {
    const identity = new Hash<unknown, number>().compareByIdentity();
    identity.set("a", 1);
    const other = new Hash<unknown, number>();
    other.set("b", 2);

    const merged = reduce([identity, other], ":merge") as Hash<unknown, number>;

    expect([...merged]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expect(merged).not.toBe(identity);
    expect(merged.isCompareByIdentity()).toBe(true);
    expect(identity.size).toBe(1);
  });

  it("yields the memo and each element to a block", () => {
    const block = (memo: unknown, i: number) => (memo as number) * i + 1;
    expect(reduce([1, 2, 3], block)).toBe(10);
    expect(reduce([1, 2], 3, (memo: unknown, i: number) => (memo as number) - i)).toBe(0);
    expect(reduce(new Bag([1, 2, 3]), block)).toBe(10);
  });

  it("answers a promise where each does", async () => {
    await expect(reduce(new LazyBag([1, 2, 3]), ":+")).resolves.toBe(6);
  });

  it("checks its arity and its operation", () => {
    expect(() => reduce([1])).toThrow("wrong number of arguments (given 0, expected 1..2)");
    expect(() => reduce([1], 1, 2, 3)).toThrow(ArgumentError);
    expect(() => reduce([1, 2], 3)).toThrow(RbTypeError);
  });
});

describe("Enumerable#find", () => {
  const find = (bag: object, ...argv: unknown[]) =>
    Enumerable.prototype.find.call(bag as Bag, ...argv);

  it("breaks out of each at the first element the block accepts", () => {
    const bag = new Bag([1, 2, 3, 4]);
    expect(find(bag, (i: number) => i > 1)).toBe(2);
    expect(bag.yielded).toBe(2);
  });

  it("calls if_none when no element is found, and answers nil without one", () => {
    expect(find(new Bag([1]), (i: number) => i > 1)).toBeNull();
    expect(
      find(
        new Bag([1]),
        () => "none",
        (i: number) => i > 1,
      ),
    ).toBe("none");
    expect(() => find(new Bag([1]), 3, () => false)).toThrow(
      "undefined method 'call' for an instance of Integer",
    );
  });

  it("checks its arity before it iterates", () => {
    expect(() => find(new Bag([1]), 1, 2, () => true)).toThrow(
      new ArgumentError("wrong number of arguments (given 2, expected 0..1)"),
    );
  });

  it("answers a promise where each does", async () => {
    await expect(find(new LazyBag([1, 2, 3]), (i: number) => i > 1)).resolves.toBe(2);
  });
});

function* gen(items: unknown[]): Generator<unknown> {
  yield* items;
}

const receivers: [string, (items: unknown[]) => Iterable<unknown> | Bag | LazyBag][] = [
  ["an Array", (items) => items],
  ["a Set", (items) => new Set(items)],
  ["a generator", (items) => gen(items)],
  ["an each-answerer", (items) => new Bag(items)],
];

describe("rb_enum_values_pack over a multi-value each", () => {
  const multi = {
    each(block: (...args: unknown[]) => void) {
      block(1, 2);
      block(3);
      block();
      return this;
    },
  };

  it("packs what each yields for a member that reads one value", () => {
    expect(findAll(multi, () => true)).toEqual([[1, 2], 3, null]);
  });

  it("map forwards the yielded values unpacked", () => {
    expect(map(multi, (a: unknown, b?: unknown) => [a, b])).toEqual([
      [1, 2],
      [3, undefined],
      [undefined, undefined],
    ]);
  });

  it("map splats a yielded pair across a two-parameter block", () => {
    const h = new Hash<string, number>().set("a", 1);
    expect(map(h, (k: string, v: number) => `${k}${v}`)).toEqual(["a1"]);
  });

  it("findAll splats a yielded pair across a two-parameter block", () => {
    const h = new Hash<string, number>().set("a", 1).set("b", 2);
    expect(findAll(h, (_k: string, v: number) => v > 1)).toEqual([["b", 2]]);
  });
});

describe("Enumerable free functions over any receiver", () => {
  for (const [kind, build] of receivers) {
    it(`iterate ${kind}`, () => {
      expect(partition(build([1, 2, 3, 4]), (i) => (i as number) % 2 === 0)).toEqual([
        [2, 4],
        [1, 3],
      ]);
      expect([...groupBy(build(["apple", "avocado", "banana"]), (i) => (i as string)[0])]).toEqual([
        ["a", ["apple", "avocado"]],
        ["b", ["banana"]],
      ]);
      expect([...tally(build(["a", "b"]))]).toEqual([
        ["a", 1],
        ["b", 1],
      ]);
      expect(filterMap(build([0, 1, 2, 3]), (i) => (i === 1 ? false : i === 2 ? null : i))).toEqual(
        [0, 3],
      );
      expect(eachSlice(build([1, 2, 3, 4, 5]), 2).toA()).toEqual([[1, 2], [3, 4], [5]]);
      expect(eachCons(build([1, 2, 3, 4]), 2).toA()).toEqual([
        [1, 2],
        [2, 3],
        [3, 4],
      ]);
      expect(minBy(build([5, 15, 10]), (i) => -(i as number))).toBe(15);
      expect(maxBy(build([5, 15, 10]), (i) => -(i as number))).toBe(5);
      expect(minBy(build([4, 1, 3]), 2, (i) => i)).toEqual([1, 3]);
      expect(maxBy(build([4, 1, 3]), 2, (i) => i)).toEqual([4, 3]);
      expect(sortBy(build(["ccc", "a", "bb"]), (s) => (s as string).length)).toEqual([
        "a",
        "bb",
        "ccc",
      ]);
      expect(find(build([1, 2, 3]), (i: unknown) => (i as number) > 1)).toBe(2);
      expect(findAll(build([1, null, 2]), (i) => i)).toEqual([1, 2]);
      expect(first(build([1, 2, 3]), 2)).toEqual([1, 2]);
      expect(drop(build([1, 2, 3]), 1)).toEqual([2, 3]);
      expect(sum(build([1, 2, 3]))).toBe(6);
    });
  }

  it("sort_by raises when <=> answers nil", () => {
    expect(() => sortBy([1, "a"], (i) => i)).toThrow(ArgumentError);
  });

  it("iterate a Map as [key, value] pairs", () => {
    const map = new Map([
      ["a", 1],
      ["b", 2],
    ]);
    expect(partition(map, ([, v]) => v > 1)).toEqual([[["b", 2]], [["a", 1]]]);
    expect(filterMap(map, ([k, v]) => v > 1 && k)).toEqual(["b"]);
    expect(eachSlice(map, 1).toA()).toEqual([[["a", 1]], [["b", 2]]]);
    expect([...groupBy(map, ([, v]) => v % 2)]).toEqual([
      [1, [["a", 1]]],
      [0, [["b", 2]]],
    ]);
    expect([...tally(map)]).toEqual([
      [["a", 1], 1],
      [["b", 2], 1],
    ]);
  });

  it("answer a promise over an each that answers one", async () => {
    const bag = new LazyBag([1, 2, 3]);
    expect(await partition(bag, (i) => (i as number) > 1)).toEqual([[2, 3], [1]]);
    expect([...(await tally(bag))]).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
    expect(await filterMap(bag, (i) => (i as number) > 1 && i)).toEqual([2, 3]);
    const slices: unknown[] = [];
    expect(await eachSlice(bag, 2, (slice) => slices.push(slice))).toBe(bag);
    expect(slices).toEqual([[1, 2], [3]]);
    expect(await first(bag)).toBe(1);
  });

  it("break out of a generator early", () => {
    let yielded = 0;
    function* counting(): Generator<number> {
      for (let i = 1; ; i++) {
        yielded++;
        yield i;
      }
    }
    expect(first(counting(), 2)).toEqual([1, 2]);
    expect(yielded).toBe(2);
  });

  it("partition counts 0 and the empty string as truthy, nil and false as not", () => {
    expect(partition([0, "", null, false, undefined], (i) => i)).toEqual([
      [0, ""],
      [null, false, undefined],
    ]);
  });

  it("tally keys on element identity", () => {
    const a = { toString: () => "Job" };
    const b = { toString: () => "Job" };
    expect([...tally([a, b, a])]).toEqual([
      [a, 2],
      [b, 1],
    ]);
  });

  it("each_slice yields each slice and answers the receiver, and raises on a non-positive size", () => {
    const ary = [1, 2, 3];
    const seen: unknown[] = [];
    expect(eachSlice(ary, 2, (slice) => seen.push(slice))).toBe(ary);
    expect(seen).toEqual([[1, 2], [3]]);
    expect(() => eachSlice(ary, 0)).toThrow(ArgumentError);
  });
});

describe("new Enumerable(obj)", () => {
  it("answers Symbol.asyncIterator over an each that answers a promise", async () => {
    const e = new Enumerable({
      each: async (block: (i: number) => void) => {
        for (const i of [1, 2, 3]) {
          await Promise.resolve();
          block(i);
        }
      },
    });
    const seen: number[] = [];
    for await (const i of e) seen.push(i);
    expect(seen).toEqual([1, 2, 3]);
  });

  it("gives an includer no Symbol.asyncIterator", () => {
    class Klass {
      each(block: (i: number) => void) {
        block(1);
        return this;
      }
    }
    include(Klass, Enumerable);
    expect(Symbol.asyncIterator in Klass.prototype).toBe(false);
  });

  it("wraps an Array", () => {
    const e = new Enumerable([1, 2, 3, 4]);
    expect(e.partition((i) => i % 2 === 0)).toEqual([
      [2, 4],
      [1, 3],
    ]);
    expect((e.eachSlice(3) as Enumerator<number[]>).toA()).toEqual([[1, 2, 3], [4]]);
    expect([...e]).toEqual([1, 2, 3, 4]);
    expect(e.map((i) => i * 2)).toBeInstanceOf(Array);
  });

  it("wraps a Set", () => {
    const slices: number[][] = [];
    const set = new Set([1, 2, 3]);
    const e = new Enumerable(set);
    expect(e.eachSlice(2, (s) => slices.push(s))).toBe(e);
    expect(e.each(() => {})).toBe(set);
    expect(slices).toEqual([[1, 2], [3]]);
    expect(e.isInclude(2)).toBe(true);
    expect(e.reject((i) => i === 2)).toEqual([1, 3]);
    expect(e.sortBy((i) => -i)).toEqual([3, 2, 1]);
    expect(e.partition()).toEqual([1, 2, 3]);
  });

  it("sortBy without a block answers the elements unsorted, as the blockless partition and reject do", () => {
    expect(sortBy(new Set([3, 1, 2]))).toEqual([3, 1, 2]);
    expect(new Enumerable(new Set([3, 1, 2])).sortBy()).toEqual([3, 1, 2]);
  });

  it("wraps a Map as [key, value] pairs", () => {
    const e = new Enumerable(
      new Map([
        ["a", 1],
        ["b", 2],
      ]),
    );
    expect(e.first()).toEqual(["a", 1]);
    expect([...e]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });

  it("wraps a generator", () => {
    function* gen() {
      yield 1;
      yield 2;
      yield 1;
    }
    const tally = new Enumerable(gen()).tally();
    expect(tally).toBeInstanceOf(Hash);
    expect(tally.get(1)).toBe(2);
    expect(new Enumerable(gen()).filterMap((i) => i > 1 && i * 10)).toEqual([20]);
    expect((new Enumerable(gen()).eachSlice(2) as Enumerator<number[]>).toA()).toEqual([
      [1, 2],
      [1],
    ]);
  });

  it("wraps an each-answerer", () => {
    const bag = new Bag([3, 1, 2]);
    const e = new Enumerable(bag);
    expect(e.sortBy((i) => i)).toEqual([1, 2, 3]);
    expect(e.sum()).toBe(6);
    expect(bag.yielded).toBe(6);
  });

  it("answers a promise over an async each-answerer", async () => {
    const e = new Enumerable<number, Promise<unknown>>({
      each: async (block) => {
        for (const i of [1, 2]) block(i);
      },
    });
    expect(await e.map((i) => i + 1)).toEqual([2, 3]);
  });
});

describe("minBy / maxBy / eachCons", () => {
  it("answers nil for an empty receiver", () => {
    expect(minBy([], (i) => i)).toBeNull();
    expect(maxBy(new Set(), (i) => i)).toBeNull();
  });

  it("keeps the first of equal block values", () => {
    expect(minBy(["a", "b"], () => 0)).toBe("a");
    expect(maxBy(["a", "b"], () => 0)).toBe("a");
  });

  it("raises for a negative n", () => {
    expect(() => minBy([1], -1, (i) => i)).toThrow(new ArgumentError("negative size (-1)"));
    expect(minBy([1], -0.5, (i) => i)).toEqual([]);
  });

  it("raises invalid size for a size that is not positive", () => {
    expect(() => eachCons([1, 2], 0)).toThrow(new ArgumentError("invalid size"));
  });

  it("yields no window when the size exceeds the receiver, and answers the receiver", () => {
    const ary = [1, 2];
    const seen: unknown[] = [];
    expect(eachCons(ary, 3, (w) => seen.push(w))).toBe(ary);
    expect(seen).toEqual([]);
  });

  it("answers a sized enumerator without a block", () => {
    const minE = minBy([5, 15, 10]);
    expect(minE).toBeInstanceOf(Enumerator);
    expect(minE.size()).toBe(3);
    expect(minE.each((i) => -(i as number))).toBe(15);
    expect(maxBy(new Set([5, 15, 10])).each((i) => -(i as number))).toBe(5);
    expect(minBy([4, 1, 3], 2).each((i) => i)).toEqual([1, 3]);
    expect(maxBy([4, 1, 3], 2).size()).toBe(3);
    expect(minBy((function* () {})()).size()).toBeNull();
    expect(() => (minBy as (...argv: unknown[]) => unknown)([1], 1, 2)).toThrow(ArgumentError);
    expect(() => (maxBy as (...argv: unknown[]) => unknown)([1], 1, 2)).toThrow(ArgumentError);
    expect([...eachSlice(new Set([1, 2, 3]), 2)]).toEqual([[1, 2], [3]]);

    const cons = eachCons([1, 2, 3, 4], 2);
    expect(cons.size()).toBe(3);
    expect(cons.toA()).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(eachCons([1, 2], 3).size()).toBe(0);
    expect(() => eachCons([1, 2], 0)).toThrow(new ArgumentError("invalid size"));

    const slices = eachSlice([1, 2, 3, 4, 5], 2);
    expect(slices.size()).toBe(3);
    expect(slices.toA()).toEqual([[1, 2], [3, 4], [5]]);
    expect(eachSlice([], 2).size()).toBe(0);
  });
});

describe("Enumerable#take and #take_while", () => {
  const endless = {
    each(block: (i: number) => void): void {
      for (let i = 0; ; i++) block(i);
    },
  };

  it("stops an endless each once enough elements are taken", () => {
    expect(take(endless, 3)).toEqual([0, 1, 2]);
    expect(take(endless, 0)).toEqual([]);
    expect(() => take(endless, -1)).toThrow(ArgumentError);
    expect(new Enumerable(endless).take(2)).toEqual([0, 1]);
  });

  it("stops at the first element the block answers falsy for", () => {
    expect(takeWhile(endless, (i) => i < 4)).toEqual([0, 1, 2, 3]);
    expect(takeWhile([1, 2, null, 4], (i) => i)).toEqual([1, 2]);
    expect(new Enumerable([0, 1, 2]).takeWhile((i) => i === 0)).toEqual([0]);
  });
});

describe("Enumerable#include?", () => {
  it("finds an element of a plain Array, by == where the element defines it", () => {
    class Point {
      constructor(readonly x: number) {}
      equals(other: unknown): boolean {
        return other instanceof Point && other.x === this.x;
      }
    }
    expect(isInclude(["a"], "a")).toBe(true);
    expect(isInclude(["a"], "b")).toBe(false);
    expect(isInclude([new Point(1)], new Point(1))).toBe(true);
    expect(isInclude([new Point(1)], new Point(2))).toBe(false);
  });

  it("stops an each receiver at the first hit", () => {
    const yielded: number[] = [];
    const receiver = {
      each(block: (n: number) => void) {
        for (const n of [1, 2, 3]) {
          yielded.push(n);
          block(n);
        }
      },
    };
    expect(isInclude(receiver, 2)).toBe(true);
    expect(yielded).toEqual([1, 2]);
  });
});

describe("Enumerable#grep", () => {
  it("selects by === and maps through the block", () => {
    class A {}
    class B extends A {}
    const a = new A();
    const b = new B();
    expect(grep([a, b, 1], B)).toEqual([b]);
    expect(grep(["foo", "bar", 3], /o/)).toEqual(["foo"]);
    expect(grep([1, 2, 1], 1, (x: number) => x * 10)).toEqual([10, 10]);
  });
});
