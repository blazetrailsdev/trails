const thenlessViews = new WeakMap<object, object>();
const thenlessViewSet = new WeakSet<object>();

/** @perf 12% — PERMANENT */
const _thenlessHandler: ProxyHandler<object> = {
  get(target, prop) {
    if (prop === "then") return undefined;
    return Reflect.get(target, prop, target);
  },
  set(target, prop, value) {
    return Reflect.set(target, prop, value, target);
  },
  has(target, prop) {
    return prop === "then" ? false : Reflect.has(target, prop);
  },
  getOwnPropertyDescriptor(target, prop) {
    return prop === "then" ? undefined : Reflect.getOwnPropertyDescriptor(target, prop);
  },
};

/** @noRailsEquivalent PERMANENT */
export type Thenless<T> = { [K in keyof T as K extends "then" ? never : K]: T[K] };

/** @noRailsEquivalent PERMANENT */
export function stripThenable<T extends object>(obj: T): Thenless<T> {
  if (thenlessViewSet.has(obj)) return obj;

  const cached = thenlessViews.get(obj);
  if (cached) return cached as Thenless<T>;

  const view = new Proxy<T>(obj, _thenlessHandler);

  thenlessViews.set(obj, view);
  thenlessViewSet.add(view);
  return view;
}
