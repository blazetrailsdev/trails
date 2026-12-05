import { Logger, SimpleFormatter, type LoggerFormatter } from "./logger.js";
import type { BroadcastLogger } from "./broadcast-logger.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { extend, extended, rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbObjAsString, rbObjId } from "@blazetrails/ruby-compat/object";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import { isBlank } from "./core-ext/object/blank.js";

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === "function";
}

type Tag = string | number | boolean | null | undefined | readonly Tag[];

export interface TaggedFormatter {
  call(severity: string, timestamp: Temporal.Instant, progname: unknown, msg: unknown): string;
  tagged<T>(...tags: (Tag | ((formatter: TaggedFormatter) => T))[]): T;
  pushTags(...tags: unknown[]): unknown[];
  popTags(count?: number): unknown[];
  clearTagsBang(): unknown[];
  tagStack: TagStack;
  readonly currentTags: unknown[];
  readonly tagsText: string;
  /** @internal */
  _threadKey?: string;
}

export interface TaggedLogger extends Logger {
  get formatter(): TaggedFormatter;
  set formatter(value: LoggerFormatter | null);
  tagged<T>(...tags: [...Tag[], (logger: TaggedLogger) => T]): T;
  tagged(...tags: Tag[]): TaggedLogger;
  pushTags(...tags: unknown[]): unknown[];
  popTags(count?: number): unknown[];
  clearTagsBang(): unknown[];
  flush(): void;
}

export const Formatter = {
  call(
    this: TaggedFormatter,
    severity: string,
    timestamp: Temporal.Instant,
    progname: unknown,
    msg: unknown,
  ): string {
    return (Object.getPrototypeOf(this) as TaggedFormatter).call.call(
      this,
      severity,
      timestamp,
      progname,
      this.tagStack.formatMessage(msg),
    );
  },

  /** @inventedArm if — PERMANENT */
  tagged<T>(this: TaggedFormatter, ...tags: (Tag | ((formatter: TaggedFormatter) => T))[]): T {
    const block = tags.pop() as (formatter: TaggedFormatter) => T;
    const pushedCount = this.tagStack.pushTags(tags).length;
    let deferred = false;
    try {
      const result = block(this);
      if (isThenable(result)) {
        deferred = true;
        return Promise.resolve(result).finally(() => this.popTags(pushedCount)) as T;
      }
      return result;
    } finally {
      if (!deferred) this.popTags(pushedCount);
    }
  },

  pushTags(this: TaggedFormatter, ...tags: unknown[]): unknown[] {
    return this.tagStack.pushTags(tags);
  },

  popTags(this: TaggedFormatter, count: number = 1): unknown[] {
    return this.tagStack.popTags(count);
  },

  clearTagsBang(this: TaggedFormatter): unknown[] {
    return this.tagStack.clear();
  },

  get tagStack(): TagStack {
    this._threadKey ??= `activesupport_tagged_logging_tags:${rbObjId(this)}`;
    return (
      IsolatedExecutionState.get<TagStack>(this._threadKey) ??
      IsolatedExecutionState.set(this._threadKey, new TagStack())
    );
  },

  get currentTags(): unknown[] {
    return this.tagStack.tags;
  },

  get tagsText(): string {
    return this.tagStack.formatMessage("") as string;
  },
} satisfies ThisType<TaggedFormatter>;

export class TagStack {
  private _tags: unknown[] = [];
  private _tagsString: string | null = null;

  get tags(): unknown[] {
    return this._tags;
  }

  pushTags(tags: unknown[]): unknown[] {
    this._tagsString = null;
    tags.splice(0, tags.length, ...tags.flat(Infinity));
    tags.splice(0, tags.length, ...tags.filter((tag) => !isBlank(tag)));
    this._tags.push(...tags);
    return tags;
  }

  popTags(count: number): unknown[] {
    this._tagsString = null;
    if (count < 0) throw new ArgumentError("negative array size");
    return this._tags.splice(Math.max(this._tags.length - count, 0), count);
  }

  clear(): unknown[] {
    this._tagsString = null;
    this._tags.length = 0;
    return this._tags;
  }

  formatMessage(message: unknown): unknown {
    if (this._tags.length === 0) {
      return message;
    } else if (this._tags.length === 1) {
      return `[${rbObjAsString(this._tags[0])}] ${rbObjAsString(message)}`;
    } else {
      if (this._tagsString === null) {
        this._tagsString = `[${this._tags.map((tag) => rbObjAsString(tag)).join("] [")}] `;
      }
      return `${this._tagsString}${rbObjAsString(message)}`;
    }
  }
}

export const LocalTagStorage = {
  get tagStack(): TagStack {
    return this._tagStack;
  },
  set tagStack(value: TagStack) {
    this._tagStack = value;
  },

  [extended](base: TaggedFormatter): void {
    base.tagStack = new TagStack();
  },
} satisfies ThisType<{ _tagStack: TagStack }>;

export const TaggedLogging = {
  logger(...args: ConstructorParameters<typeof Logger>): TaggedLogger {
    return TaggedLogging.new(new Logger(...args));
  },

  new<L extends Logger | BroadcastLogger>(logger: L): L & TaggedLogger {
    logger = rbObjClone(logger);

    if (logger.formatter) {
      const formatter = logger.formatter;
      logger.formatter =
        typeof formatter === "function"
          ? (Object.create({ call: formatter }) as TaggedFormatter)
          : rbObjClone(formatter);
    } else {
      logger.formatter = new SimpleFormatter();
    }

    extend(logger.formatter, Formatter);
    extend(logger, TaggedLogging);
    return logger as L & TaggedLogger;
  },

  pushTags(this: TaggedLogger, ...tags: unknown[]): unknown[] {
    return this.formatter.pushTags(...tags);
  },

  popTags(this: TaggedLogger, count: number = 1): unknown[] {
    return this.formatter.popTags(count);
  },

  clearTagsBang(this: TaggedLogger): unknown[] {
    return this.formatter.clearTagsBang();
  },

  tagged(this: TaggedLogger, ...tags: (Tag | ((logger: TaggedLogger) => unknown))[]): unknown {
    const block =
      typeof tags.at(-1) === "function" ? (tags.pop() as (logger: TaggedLogger) => unknown) : null;
    if (block) {
      return this.formatter.tagged(...(tags as Tag[]), () => block(this));
    } else {
      const logger = TaggedLogging.new(this);
      extend(logger.formatter, LocalTagStorage);
      logger.pushTags(...this.formatter.currentTags, ...(tags as Tag[]));
      return logger;
    }
  },

  flush(this: TaggedLogger): void {
    this.clearTagsBang();
    const superFlush = (Object.getPrototypeOf(this) as { flush?: () => void }).flush;
    if (superFlush) superFlush.call(this);
  },
};

Object.defineProperties(TaggedLogging, {
  logger: { enumerable: false },
  new: { enumerable: false },
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TaggedLogging, null, "ActiveSupport::TaggedLogging"],
  [() => Formatter, null, "ActiveSupport::TaggedLogging::Formatter"],
  [() => LocalTagStorage, null, "ActiveSupport::TaggedLogging::LocalTagStorage"],
  [() => TagStack, null, "ActiveSupport::TaggedLogging::TagStack"],
]);
