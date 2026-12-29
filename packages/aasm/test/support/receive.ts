import { afterEach, expect } from "vitest";

interface ReceiveOptions {
  times?: number;
  ordered?: boolean;
  with?: readonly unknown[];
  returns?: unknown;
  calls?: (...args: unknown[]) => unknown;
  callOriginal?: boolean;
}

interface Expectation extends ReceiveOptions {
  name: string;
  times: number;
  received: number;
}

declare module "vitest" {
  interface Assertion {
    toReceive(name: string, options?: ReceiveOptions): void;
  }
}

let expectations: Expectation[] = [];
let failures: string[] = [];
let restores: (() => void)[] = [];
let received = new WeakMap<object, Map<string, Expectation[]>>();

function isSame(a: unknown, b: unknown): boolean {
  try {
    expect(a).toEqual(b);
    return true;
  } catch {
    return false;
  }
}

function matches(expectation: Expectation, args: readonly unknown[]): boolean {
  if (expectation.with === undefined) return true;
  return (
    args.length === expectation.with.length &&
    args.every((arg, i) => isSame(arg, expectation.with![i]))
  );
}

function seat(object: Record<string, unknown>, name: string): Expectation[] {
  let table = received.get(object);
  if (table === undefined) received.set(object, (table = new Map()));
  const known = table.get(name);
  if (known !== undefined) return known;

  const list: Expectation[] = [];
  table.set(name, list);
  const descriptor = Object.getOwnPropertyDescriptor(object, name);
  restores.push(() => {
    if (descriptor === undefined) delete object[name];
    else Object.defineProperty(object, name, descriptor);
  });
  const original = object[name] as ((...args: unknown[]) => unknown) | undefined;
  object[name] = function (this: unknown, ...args: unknown[]): unknown {
    const matching = list.filter((expectation) => matches(expectation, args));
    const expectation = matching.find(({ received, times }) => received < times) ?? matching[0];
    if (expectation === undefined) {
      failures.push(`received ${name} with unexpected arguments`);
      return null;
    }
    expectation.received += 1;
    if (expectation.ordered) {
      const earlier = expectations.slice(0, expectations.indexOf(expectation));
      if (earlier.some((other) => other.ordered && other.received < other.times)) {
        failures.push(`received ${name} out of order`);
      }
    }
    if (expectation.calls) return expectation.calls(...args);
    if (expectation.callOriginal) return original!.apply(this, args);
    return "returns" in expectation ? expectation.returns : null;
  };
  return list;
}

expect.extend({
  toReceive(object: Record<string, unknown>, name: string, options: ReceiveOptions = {}) {
    const expectation = { ...options, name, times: options.times ?? 1, received: 0 };
    if (this.isNot) expectation.times = 0;
    seat(object, name).push(expectation);
    expectations.push(expectation);
    return { pass: !this.isNot, message: () => `expected to receive ${name}` };
  },
});

afterEach(() => {
  const unmet = expectations.filter(({ received, times }) => received !== times);
  const messages = [
    ...failures,
    ...unmet.map(({ name, received, times }) => `${name}: expected ${times}, received ${received}`),
  ];
  for (const restore of restores) restore();
  restores = [];
  received = new WeakMap();
  expectations = [];
  failures = [];
  expect(messages).toEqual([]);
});
