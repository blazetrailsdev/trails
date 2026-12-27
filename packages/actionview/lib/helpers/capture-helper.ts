import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { SafeBuffer, htmlEscape, isPresent, presence } from "@blazetrails/activesupport";

import { OutputBuffer } from "../buffers.js";
import { OutputFlow } from "../flows.js";

export interface CaptureHelperHost {
  outputBuffer: OutputBuffer | null;
  viewFlow: OutputFlow;
}

export async function capture<TArgs extends unknown[]>(
  this: CaptureHelperHost,
  block: (...args: TArgs) => unknown,
  ...args: TArgs
): Promise<SafeBuffer | null> {
  let value: unknown = null;
  if (!this.outputBuffer) this.outputBuffer = new OutputBuffer();
  const buffer = await this.outputBuffer.capture(async () => {
    value = await block(...args);
  });

  let string: unknown;
  if (this.outputBuffer === value) {
    string = buffer;
  } else {
    string = isPresent(buffer.toString()) ? buffer : value;
  }

  if (string instanceof OutputBuffer) return string.toString();
  if (string instanceof SafeBuffer) return string;
  if (typeof string === "string") return htmlEscape(string);
  return null;
}

export async function contentFor(
  this: CaptureHelperHost,
  name: string,
  content: unknown = null,
  options: { flush?: boolean } = {},
  block?: () => unknown,
): Promise<SafeBuffer | null> {
  if (typeof content === "function" && block === undefined) {
    block = content as () => unknown;
    content = null;
  }
  if ((content != null && content !== false) || block) {
    if (block) {
      if (content != null && content !== false) options = content;
      content = await capture.call(this, block);
    }
    if (content != null && content !== false) {
      if (options.flush) {
        this.viewFlow.set(name, content);
      } else {
        this.viewFlow.append(name, content);
      }
    }
    return null;
  } else {
    return presence(await this.viewFlow.get(name));
  }
}

export async function provide(
  this: CaptureHelperHost,
  name: string,
  content?: unknown,
  block?: () => unknown,
): Promise<SafeBuffer | null> {
  if (block) content = await capture.call(this, block);
  if (content !== undefined && content !== null) {
    this.viewFlow.appendBang(name, content);
    return null;
  }
  return null;
}

export function isContentFor(this: CaptureHelperHost, name: string): boolean | Promise<boolean> {
  const stored = this.viewFlow.get(name);
  return stored instanceof Promise
    ? stored.then((value) => isPresent(value.toString()))
    : isPresent(stored.toString());
}

/** @internal */
export function withOutputBuffer(
  this: CaptureHelperHost,
  buf: OutputBuffer | null,
  block: () => Promise<unknown>,
): Promise<OutputBuffer>;
/** @internal */
export function withOutputBuffer(
  this: CaptureHelperHost,
  buf: OutputBuffer | null,
  block: () => unknown,
): OutputBuffer;
/** @internal */
export function withOutputBuffer(
  this: CaptureHelperHost,
  buf: OutputBuffer | null,
  block: () => unknown,
): OutputBuffer | Promise<OutputBuffer> {
  const next = buf ?? new OutputBuffer();
  const old = this.outputBuffer;
  this.outputBuffer = next;
  return rbEnsure(
    () => {
      const result = block();
      return result instanceof Promise ? result.then(() => next) : next;
    },
    () => {
      this.outputBuffer = old;
    },
  );
}

export const CaptureHelper = defineModule({
  capture,
  contentFor,
  provide,
  isContentFor,
  withOutputBuffer,
});
