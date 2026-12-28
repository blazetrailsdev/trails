import {
  IsolatedExecutionState,
  SafeBuffer,
  htmlEscape,
  htmlSafe,
  isHtmlSafe,
} from "@blazetrails/activesupport";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbObjDup } from "@blazetrails/ruby-compat/include";

export class OutputBuffer {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _threadRawBuffer = "";

  /**
   * @internal
   * @perf 4% — PERMANENT
   */
  private _captures = 0;

  constructor(buffer: string | SafeBuffer = "") {
    this._rawBuffer = buffer instanceof SafeBuffer ? buffer.toString() : String(buffer);
  }

  get length(): number {
    return this._rawBuffer.length;
  }

  isEmpty(): boolean {
    return this._rawBuffer.length === 0;
  }

  isBlank(): boolean {
    return /^\s*$/.test(this._rawBuffer);
  }

  toString(): SafeBuffer {
    return htmlSafe(this._rawBuffer);
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): string {
    return this._rawBuffer;
  }

  get htmlSafe(): true {
    return true;
  }

  append(value: unknown): this {
    if (value === null || value === undefined) return this;
    rejectThenable(value);
    if (isHtmlSafe(value)) {
      this._rawBuffer += (value as SafeBuffer).toString();
    } else if (value instanceof OutputBuffer) {
      this._rawBuffer += value.toStr();
    } else {
      this._rawBuffer += htmlEscape(value).toString();
    }
    return this;
  }

  safeAppend(value: unknown): this {
    if (value === null || value === undefined) {
      throw new TypeError("no implicit conversion of nil into String");
    }
    rejectThenable(value);
    this._rawBuffer += value instanceof SafeBuffer ? value.toString() : String(value);
    return this;
  }

  /** @deprecated */
  concat(value: unknown): this {
    return this.append(value);
  }

  /** @deprecated */
  safeConcat(value: unknown): this {
    return this.safeAppend(value);
  }

  safeExprAppend(value: unknown): this {
    if (value === null || value === undefined) return this;
    rejectThenable(value);
    this._rawBuffer += value instanceof SafeBuffer ? value.toString() : rbObjAsString(value);
    return this;
  }

  initializeCopy(other: OutputBuffer): this {
    this._rawBuffer = other.toStr();
    return this;
  }

  dup(): this {
    return rbObjDup(this);
  }

  /** @internal */
  private get _rawBuffer(): string {
    return this._captures !== 0 && IsolatedExecutionState.isKey(this)
      ? IsolatedExecutionState.get<string>(this)!
      : this._threadRawBuffer;
  }

  /** @internal */
  private set _rawBuffer(value: string) {
    if (this._captures !== 0 && IsolatedExecutionState.isKey(this)) {
      IsolatedExecutionState.set(this, value);
    } else this._threadRawBuffer = value;
  }

  /** @inventedArm fork — PERMANENT */
  capture<TArgs extends unknown[]>(
    ...args: [...TArgs, (...args: TArgs) => unknown]
  ): Promise<SafeBuffer> {
    const block = args.pop() as (...args: unknown[]) => unknown;
    const inherited = this._rawBuffer;
    this._captures += 1;
    return IsolatedExecutionState.fork(this, async () => {
      IsolatedExecutionState.set(this, inherited);
      let newBuffer = "";
      const oldBuffer = this._rawBuffer;
      this._rawBuffer = newBuffer;
      try {
        await block(...args);
        newBuffer = this._rawBuffer;
        return htmlSafe(newBuffer);
      } finally {
        this._rawBuffer = oldBuffer;
        this._captures -= 1;
      }
    });
  }

  equals(other: unknown): boolean {
    return other instanceof OutputBuffer && other.toStr() === this._rawBuffer;
  }

  raw(): RawOutputBuffer {
    return new RawOutputBuffer(this);
  }

  /** @internal */
  get rawBuffer(): string {
    return this._rawBuffer;
  }

  /** @internal */
  appendRaw(value: string): void {
    this._rawBuffer += value;
  }
}

export class RawOutputBuffer {
  constructor(private readonly buffer: OutputBuffer) {}

  append(value: unknown): this {
    if (value === null || value === undefined) return this;
    this.buffer.appendRaw(toRawString(value));
    return this;
  }

  /** @deprecated */
  concat(value: unknown): this {
    return this.append(value);
  }

  raw(): this {
    return this;
  }
}

export class StreamingBuffer {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _threadBlock!: (value: string) => void;

  constructor(block: (value: string) => void) {
    this._block = block;
  }

  get block(): (value: string) => void {
    return this._block;
  }

  append(value: unknown): this {
    const str = toRawString(value);
    const safe = isHtmlSafe(value) || value instanceof OutputBuffer;
    this._block(safe ? str : htmlEscape(str).toString());
    return this;
  }

  safeAppend(value: unknown): this {
    this._block(toRawString(value));
    return this;
  }

  /** @deprecated */
  concat(value: unknown): this {
    return this.append(value);
  }

  /** @deprecated */
  safeConcat(value: unknown): this {
    return this.safeAppend(value);
  }

  /** @internal */
  private get _block(): (value: string) => void {
    return IsolatedExecutionState.isKey(this)
      ? IsolatedExecutionState.get<(value: string) => void>(this)!
      : this._threadBlock;
  }

  /** @internal */
  private set _block(value: (value: string) => void) {
    if (IsolatedExecutionState.isKey(this)) IsolatedExecutionState.set(this, value);
    else this._threadBlock = value;
  }

  /** @inventedArm fork — PERMANENT */
  capture(fn: () => unknown): Promise<SafeBuffer> {
    return IsolatedExecutionState.fork(this, async () => {
      IsolatedExecutionState.set(this, this._block);
      let buffer = "";
      const oldBlock = this._block;
      this._block = (value: string) => {
        buffer += value;
      };
      try {
        await fn();
        return htmlSafe(buffer);
      } finally {
        this._block = oldBlock;
      }
    });
  }

  get htmlSafe(): true {
    return true;
  }

  raw(): RawStreamingBuffer {
    return new RawStreamingBuffer(this);
  }
}

export class RawStreamingBuffer {
  constructor(private readonly buffer: StreamingBuffer) {}

  append(value: unknown): this {
    if (value === null || value === undefined) return this;
    this.buffer.block(toRawString(value));
    return this;
  }

  /** @deprecated */
  concat(value: unknown): this {
    return this.append(value);
  }

  raw(): this {
    return this;
  }
}

function toRawString(value: unknown): string {
  if (value == null) return "";
  rejectThenable(value);
  if (value instanceof SafeBuffer) return value.toString();
  if (value instanceof OutputBuffer) return value.toStr();
  if (typeof value === "symbol") return value.description!;
  return String(value);
}

function rejectThenable(value: unknown): void {
  if (typeof (value as PromiseLike<unknown>).then === "function") {
    throw new TypeError("no implicit conversion of Promise into String");
  }
}
