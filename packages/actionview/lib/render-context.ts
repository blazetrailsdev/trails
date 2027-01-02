import type { SafeBuffer } from "@blazetrails/activesupport";
import type { OutputBuffer } from "./buffers.js";
import type { TemplateLocals, TemplateRegistry } from "./template-registry.js";

export type RenderOptions<P extends string, A extends string = DeriveLocalName<P>> =
  RenderSingleOptions<P> | RenderCollectionOptions<P, A>;

type RenderSingleOptions<P extends string> = {
  partial: P;
  collection?: undefined;
  as?: string;
  spacerTemplate?: undefined;
} & (P extends keyof TemplateRegistry
  ? // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    {} extends TemplateLocals<TemplateRegistry[P]>
    ? { locals?: TemplateLocals<TemplateRegistry[P]> }
    : { locals: TemplateLocals<TemplateRegistry[P]> }
  : { locals?: Record<string, unknown> });

type LastSegment<P extends string> = P extends `${string}/${infer L}` ? L : P;
type StripLeadingUnderscore<S extends string> = S extends `_${infer R}` ? R : S;
type BeforeFirstDot<S extends string> = S extends `${infer B}.${string}` ? B : S;
type Camelize<S extends string> = S extends `${infer H}-${infer T}`
  ? Camelize<`${H}_${T}`>
  : S extends `${infer H}_${infer T}`
    ? `${H}${Capitalize<Camelize<T>>}`
    : S;
export type DeriveLocalName<P extends string> = Camelize<
  BeforeFirstDot<StripLeadingUnderscore<LastSegment<P>>>
>;
type CollectionAutoKeysFor<A extends string> = string extends A
  ? never
  : A | `${A}Counter` | `${A}Iteration`;
type NamedLocalsExcept<T, Excluded> = {
  [
    K in keyof T as string extends K
      ? [T[K]] extends [undefined]
        ? never
        : K
      : Exclude<K, Excluded>
  ]: T[K];
};
type CollectionLocals<
  P extends keyof TemplateRegistry,
  A extends string = DeriveLocalName<P>,
> = NamedLocalsExcept<TemplateLocals<TemplateRegistry[P]>, CollectionAutoKeysFor<A>>;

type RenderCollectionOptions<P extends string, A extends string = DeriveLocalName<P>> = {
  partial: P;
  collection:
    readonly unknown[] | PromiseLike<readonly unknown[]> | { isLoaded: boolean } | null | undefined;
  as?: A;
  spacerTemplate?: string;
} & (P extends keyof TemplateRegistry
  ? // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    {} extends CollectionLocals<P, A>
    ? { locals?: CollectionLocals<P, A> }
    : { locals: CollectionLocals<P, A> }
  : { locals?: Record<string, unknown> });

export interface TseRenderContext {
  outputBuffer: OutputBuffer;

  capture(callback: () => unknown): Promise<SafeBuffer | null>;

  concat(value: unknown): void;

  raw(value: unknown): SafeBuffer;

  yield(section?: string): SafeBuffer;

  contentFor(name: string, callback: () => unknown): Promise<SafeBuffer | null>;

  render<P extends string, A extends string = DeriveLocalName<P>>(
    options: RenderOptions<P, A>,
  ): SafeBuffer;
}
