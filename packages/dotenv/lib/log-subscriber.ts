import {
  LogSubscriber as BaseLogSubscriber,
  type Logger,
  type NotificationEvent as Event,
} from "@blazetrails/activesupport";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { Diff } from "./diff.js";
import { Dotenv } from "./dotenv.js";
import type { Environment } from "./environment.js";

export class LogSubscriber extends BaseLogSubscriber {
  static {
    this.attachTo("dotenv");
  }

  override get logger(): Logger {
    return Dotenv.Trails.logger as Logger;
  }

  load(event: Event): void {
    const env = event.payload.env as Environment;

    this.info(`Loaded ${this._colorFilename(env.filename)}`);
  }

  update(event: Event): void {
    const diff = event.payload.diff as Diff;
    const changed = Object.keys(diff.env).map((key) => this._colorVar(key));
    if (diff.isAny()) this.debug(`Set ${changed.join(", ")}`);
  }

  save(_event: Event): void {
    this.info(`Saved a snapshot of ${this._colorEnvConstant()}`);
  }

  restore(event: Event): void {
    const diff = event.payload.diff as Diff;

    const removed = Object.keys(diff.removed).map((key) => this.color(key, "RED"));
    const restored = [...Object.keys(diff.changed), ...Object.keys(diff.added)].map((key) =>
      this._colorVar(key),
    );

    if (removed.length > 0 || restored.length > 0) {
      this.info(`Restored snapshot of ${this._colorEnvConstant()}`);
      if (removed.length > 0) this.debug(`Unset ${removed.join(", ")}`);
      if (restored.length > 0) this.debug(`Restored ${restored.join(", ")}`);
    }
  }

  /** @internal */
  private _colorFilename(filename: string): string {
    return this.color(
      new Pathname(filename).relativePathFrom(Dotenv.Trails.root().toString()).toString(),
      "YELLOW",
    );
  }

  /** @internal */
  private _colorVar(name: string): string {
    return this.color(name, "CYAN");
  }

  /** @internal */
  private _colorEnvConstant(): string {
    return this.color("ENV", "GREEN");
  }
}
