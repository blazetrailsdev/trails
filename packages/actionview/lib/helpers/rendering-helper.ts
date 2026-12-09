import type { SafeBuffer } from "@blazetrails/activesupport";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";

import { capture, type CaptureHelperHost } from "./capture-helper.js";

/** @internal */
export function _layoutFor(
  this: CaptureHelperHost,
  ...args: (string | null | undefined | ((...args: unknown[]) => unknown))[]
): SafeBuffer | null | Promise<SafeBuffer | null> {
  const block =
    typeof args[args.length - 1] === "function"
      ? (args.pop() as (...args: unknown[]) => unknown)
      : undefined;
  const name = args[0] as string | null | undefined;

  if (block && !isSymbol(name)) {
    return capture.call(this, block, ...args);
  } else {
    return rbCallSuper(this, _layoutFor, ...args) as SafeBuffer | Promise<SafeBuffer | null>;
  }
}

export const RenderingHelper = defineModule({ _layoutFor });
