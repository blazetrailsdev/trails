import { defineModule } from "@blazetrails/ruby-compat/include";
import {
  IsolatedExecutionState,
  isPlainObject,
  isPresent,
  slice,
  type SafeBuffer,
} from "@blazetrails/activesupport";

import { OutputBuffer } from "../buffers.js";
import { Digestor } from "../digestor.js";
import type { LookupContext } from "../lookup-context.js";
import type { Template } from "../template.js";

export class UncacheableFragmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UncacheableFragmentError";
  }
}

export interface CacheHelperController {
  performCaching?: boolean;
  urlFor(options: unknown): string;
  readFragment(key: unknown, options?: unknown): Promise<unknown>;
  writeFragment(key: unknown, content: unknown, options?: unknown): Promise<unknown>;
}

export interface CacheHelperHost {
  controller: CacheHelperController;
  currentTemplate: Template | null;
  lookupContext: LookupContext | null;
  outputBuffer: OutputBuffer;
  viewRenderer?: { cacheHits: Record<string, unknown> };
  safeConcat(string: unknown): unknown;
  viewCacheDependencies(): unknown[];
  cacheFragmentName(name?: unknown, options?: CacheFragmentNameOptions): unknown;
  digestPathFromTemplate(template: Template): string;
}

export interface CacheFragmentNameOptions {
  skipDigest?: unknown;
  digestPath?: string | null;
}

/** @inventedArm if — CONVERGEABLE helper-async-block-promise-arms */
export async function cache(
  this: CacheHelperHost,
  name: unknown = {},
  options: Record<string, unknown> = {},
  block?: () => unknown,
): Promise<null> {
  if ("performCaching" in this.controller && this.controller.performCaching) {
    await CachingRegistry.trackCaching(async () => {
      const nameOptions = slice(options, "skipDigest");
      this.safeConcat(
        await fragmentFor.call(this, this.cacheFragmentName(name, nameOptions), options, block),
      );
    });
  } else {
    const value = await block?.();
    if (value instanceof OutputBuffer) this.safeConcat(value.toString());
  }

  return null;
}

export function isCaching(this: CacheHelperHost): boolean {
  return CachingRegistry.isCaching();
}

export function uncacheableBang(this: CacheHelperHost): void {
  if (isCaching.call(this)) throw new UncacheableFragmentError("can't be fragment cached");
}

/** @inventedArm if — CONVERGEABLE helper-async-block-promise-arms */
export async function cacheIf(
  this: CacheHelperHost,
  condition: unknown,
  name: unknown = {},
  options: Record<string, unknown> = {},
  block?: () => unknown,
): Promise<null> {
  if (condition != null && condition !== false) {
    await cache.call(this, name, options, block);
  } else {
    const value = await block?.();
    if (value instanceof OutputBuffer) this.safeConcat(value.toString());
  }

  return null;
}

export async function cacheUnless(
  this: CacheHelperHost,
  condition: unknown,
  name: unknown = {},
  options: Record<string, unknown> = {},
  block?: () => unknown,
): Promise<null> {
  return await cacheIf.call(
    this,
    !(condition != null && condition !== false),
    name,
    options,
    block,
  );
}

export function cacheFragmentName(
  this: CacheHelperHost,
  name: unknown = {},
  { skipDigest, digestPath }: CacheFragmentNameOptions = {},
): unknown {
  if (skipDigest != null && skipDigest !== false) {
    return name;
  } else {
    return fragmentNameWithDigest.call(this, name, digestPath);
  }
}

export function digestPathFromTemplate(this: CacheHelperHost, template: Template): string {
  const digest = Digestor.digest({
    name: template.virtualPath as string,
    format: template.format,
    finder: this.lookupContext as LookupContext,
    dependencies: this.viewCacheDependencies() as string[],
  });

  if (isPresent(digest)) {
    return `${template.virtualPath}:${digest}`;
  } else {
    return template.virtualPath as string;
  }
}

/** @internal */
function fragmentNameWithDigest(
  this: CacheHelperHost,
  name: unknown,
  digestPath: string | null | undefined,
): unknown {
  if (isPlainObject(name)) name = this.controller.urlFor(name).split("://").at(-1);

  if (this.currentTemplate?.virtualPath != null || digestPath != null) {
    digestPath ??= this.digestPathFromTemplate(this.currentTemplate as Template);
    return [digestPath, name];
  } else {
    return name;
  }
}

/** @internal */
async function fragmentFor(
  this: CacheHelperHost,
  name: unknown = {},
  options?: unknown,
  block?: () => unknown,
): Promise<unknown> {
  const content = await readFragmentFor.call(this, name, options);
  if (content != null && content !== false) {
    if (this.viewRenderer !== undefined)
      this.viewRenderer.cacheHits[this.currentTemplate?.virtualPath as string] = "hit";
    return content;
  } else {
    if (this.viewRenderer !== undefined)
      this.viewRenderer.cacheHits[this.currentTemplate?.virtualPath as string] = "miss";
    return await writeFragmentFor.call(this, name, options, block!);
  }
}

/** @internal */
async function readFragmentFor(
  this: CacheHelperHost,
  name: unknown,
  options?: unknown,
): Promise<unknown> {
  return await this.controller.readFragment(name, options ?? undefined);
}

/**
 * @internal
 * @inventedArm if — CONVERGEABLE helper-async-block-promise-arms
 */
async function writeFragmentFor(
  this: CacheHelperHost,
  name: unknown,
  options: unknown,
  block: () => unknown,
): Promise<unknown> {
  let value: unknown;
  let fragment: SafeBuffer = this.outputBuffer.capture(() => (value = block()));
  const resolved = await value;
  if (resolved instanceof OutputBuffer) fragment = resolved.toString();
  return await this.controller.writeFragment(name, fragment, options ?? undefined);
}

const ACTION_VIEW_CACHING = "action_view_caching";

export const CachingRegistry = {
  isCaching(): boolean {
    const caching = IsolatedExecutionState.get<boolean>(ACTION_VIEW_CACHING);
    return caching != null && caching !== false
      ? caching
      : IsolatedExecutionState.set(ACTION_VIEW_CACHING, false);
  },

  async trackCaching<T>(block: () => T | Promise<T>): Promise<T> {
    const cachingWas = IsolatedExecutionState.get<boolean>(ACTION_VIEW_CACHING);
    IsolatedExecutionState.set(ACTION_VIEW_CACHING, true);

    try {
      return await block();
    } finally {
      IsolatedExecutionState.set(ACTION_VIEW_CACHING, cachingWas);
    }
  },
};

export const CacheHelper = defineModule({
  cache,
  isCaching,
  uncacheableBang,
  cacheIf,
  cacheUnless,
  cacheFragmentName,
  digestPathFromTemplate,
  fragmentFor,
});
