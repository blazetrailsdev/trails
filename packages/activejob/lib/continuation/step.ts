import { succ } from "@blazetrails/ruby-compat/string/succ";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import {
  rbInspect,
  rbObjAsString,
  rbObjClass,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { ContinuableJob } from "../continuation.js";
import { ActiveJob } from "../namespaces.js";

export class Step {
  readonly name: string;

  get cursor(): unknown {
    return this._cursor;
  }

  /** @internal */
  private _initialCursor: unknown;
  /** @internal */
  private _cursor: unknown;
  /** @internal */
  private _resumed: boolean;
  /** @internal */
  private _job: ContinuableJob;

  constructor(
    name: string,
    cursor: unknown,
    { job, resumed }: { job: ContinuableJob; resumed: boolean },
  ) {
    this.name = stringToSym(name);
    this._initialCursor = cursor;
    this._cursor = cursor;
    this._resumed = resumed;
    this._job = job;
  }

  async checkpointBang(): Promise<void> {
    await this.job.checkpointBang();
  }

  async setBang(cursor: unknown): Promise<void> {
    this._cursor = cursor;
    await this.checkpointBang();
  }

  /** @inventedArm if — PERMANENT */
  async advanceBang({ from = null }: { from?: unknown } = {}): Promise<void> {
    if (from == null) from = this.cursor;

    let to: unknown;
    if (typeof from === "string") {
      to = succ(from);
    } else if (typeof from === "bigint") {
      to = from + 1n;
    } else if (Number.isInteger(from)) {
      to = (from as number) + 1;
    } else if (rbObjRespondTo(from, "succ")) {
      to = (from as { succ(): unknown }).succ();
    } else {
      throw new ActiveJob.Continuation.UnadvanceableCursorError(
        `Cursor class '${rbObjAsString(rbObjClass(from))}' does not implement 'succ'`,
      );
    }

    await this.setBang(to);
  }

  isResumed(): boolean {
    return this._resumed;
  }

  isAdvanced(): boolean {
    return !rbEqual(this.initialCursor, this.cursor);
  }

  toA(): [string, unknown] {
    return [symbolToS(this.name), this.cursor];
  }

  description(): string {
    return `at '${symbolToS(this.name)}', cursor '${rbInspect(this.cursor)}'`;
  }

  /** @internal */
  private get initialCursor(): unknown {
    return this._initialCursor;
  }

  /** @internal */
  private get job(): ContinuableJob {
    return this._job;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Step, null, "ActiveJob::Continuation::Step"]]);
