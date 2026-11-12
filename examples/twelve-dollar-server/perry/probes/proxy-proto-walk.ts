// A static read that reaches a Proxy `get` trap must resolve against the
// receiver it was given, so that a lazy accessor walking up the prototype
// chain with Object.getPrototypeOf ascends. Under Perry the walk does not
// ascend and the accessor recurses forever.
const log: string[] = [];

class Root {
  static __store: string | undefined = "root-store";
}

const Base = new Proxy(Root, {
  get(target, key, receiver) {
    log.push(`trap:${String(key)}`);
    return Reflect.get(target, key, receiver);
  },
});

interface StoreHost {
  name?: string;
  __store?: string;
  __own_store?: unknown;
}

function lift(this: StoreHost, child: StoreHost): void {
  child.__store = `${this.__store}+lifted`;
}

const reader = Object.getOwnPropertyDescriptor(Root, "__store")!;
Object.defineProperty(Root, "__store", {
  configurable: true,
  get(this: StoreHost) {
    if (!Object.hasOwn(this, "__own_store")) {
      const parent = Object.getPrototypeOf(this) as StoreHost | null;
      log.push(`walk:${this.name ?? "?"}->${parent?.name ?? "?"}`);
      if (parent && parent !== Function.prototype) lift.call(parent, this);
    }
    return reader.value;
  },
  set(this: StoreHost, v: unknown) {
    Object.defineProperty(this, "__own_store", { value: v, configurable: true });
  },
});

class Mid extends Base {}
class Leaf extends Mid {}

console.log(`[pp] leaf read = ${String(Leaf.__store)}`);
console.log(`[pp] walk steps = ${log.filter((l) => l.startsWith("walk:")).join(" | ")}`);
console.log(`[pp] ok`);
