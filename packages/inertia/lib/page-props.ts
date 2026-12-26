import type { AlwaysProp } from "./always-prop.js";
import type { PropBlock } from "./base-prop.js";
import type { CachedProp } from "./cached-prop.js";
import type { DeferProp } from "./defer-prop.js";
import type { LazyProp } from "./lazy-prop.js";
import type { LiveProp } from "./live-prop.js";
import type { MergeProp } from "./merge-prop.js";
import type { OnceProp } from "./once-prop.js";
import type { OptionalProp } from "./optional-prop.js";
import type { ScrollProp } from "./scroll-prop.js";

/** @noRailsEquivalent PERMANENT */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InertiaPages {}

/** @noRailsEquivalent PERMANENT */
export type Deferred<T> = T | undefined;

/** @noRailsEquivalent PERMANENT */
export type Optional<T> = T | undefined;

/** @noRailsEquivalent PERMANENT */
export type Merge<T> = T;

/** @noRailsEquivalent PERMANENT */
export type PageProps<K extends keyof InertiaPages> = InertiaPages[K];

type FirstLoadProp<T> =
  AlwaysProp<T> | CachedProp<T> | LiveProp<T> | MergeProp<T> | OnceProp<T> | ScrollProp<T>;

type LaterProp<T> = DeferProp<T> | LazyProp<T> | OptionalProp<T>;

type PropInput<T> =
  | T
  | PropBlock<T>
  | FirstLoadProp<T>
  | (undefined extends T ? LaterProp<T> | LaterProp<Exclude<T, undefined>> : never);

/** @noRailsEquivalent PERMANENT */
export type PagePropsInput<K extends keyof InertiaPages> = {
  [P in keyof InertiaPages[K]]: PropInput<InertiaPages[K][P]>;
};

/** @noRailsEquivalent PERMANENT */
export type InertiaRenderOptions<I> = { inertia?: I } & (I extends keyof InertiaPages
  ? { props: PagePropsInput<I> }
  : { props?: unknown });
