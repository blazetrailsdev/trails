import { demodulize, include } from "@blazetrails/activesupport";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Socket } from "@blazetrails/ruby-compat/socket";
import { AppExecutor } from "../app-executor.js";
import { Callbacks, type ClassMethods as CallbacksClassMethods } from "./callbacks.js";
import { Procline } from "./procline.js";
import { Registrable } from "./registrable.js";
import type { Process as ProcessRecord } from "../process.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include` of the process concerns (`processes/base.rb:6-7`). */
export class Base {
  declare static beforeBoot: CallbacksClassMethods["beforeBoot"];
  declare static aroundBoot: CallbacksClassMethods["aroundBoot"];
  declare static afterBoot: CallbacksClassMethods["afterBoot"];
  declare static beforeShutdown: CallbacksClassMethods["beforeShutdown"];
  declare static aroundShutdown: CallbacksClassMethods["aroundShutdown"];
  declare static afterShutdown: CallbacksClassMethods["afterShutdown"];

  static {
    include(this, Callbacks);
    include(this, AppExecutor);
    include(this, Registrable);
    include(this, Procline);
  }

  readonly name: string;
  protected _stopped: boolean;
  private _hostname?: string;
  private _pid?: number;

  constructor(..._args: unknown[]) {
    this.name = this.generateName();
    this._stopped = false;
  }

  get kind(): string {
    return demodulize(rbModName(this.constructor)!);
  }

  get hostname(): string {
    return (this._hostname ??= Socket.gethostname());
  }

  get pid(): number {
    return (this._pid ??= Process.pid);
  }

  async metadata(): Promise<Record<string, unknown>> {
    return {};
  }

  async stop(): Promise<void> {
    this._stopped = true;
  }

  /** @internal */
  generateName(): string {
    return [this.kind.toLowerCase(), SecureRandom.hex(10)].join("-");
  }

  /** @internal */
  isStopped(): boolean {
    return this._stopped;
  }
}

export interface Base {
  process: ProcessRecord | null;
  readonly processId: unknown;
  runCallbacks(kind: string, block?: () => unknown): Promise<unknown>;
  wrapInAppExecutor<T>(block: () => T): T;
  handleThreadError(error: unknown): void;
  procline(string: string): void;
  wakeUp(): Promise<void>;
  interruptibleSleep(time: unknown): Promise<null>;
  isRegistered(): boolean;
  register(): Promise<void>;
}
/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */
