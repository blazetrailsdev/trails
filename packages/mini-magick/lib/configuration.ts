import { Logger } from "@blazetrails/ruby-compat/logger";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { classModule, extended } from "@blazetrails/ruby-compat/include";
import { stdout as $stdout } from "@blazetrails/ruby-compat/process-adapter";

export class Configuration {
  /** @internal */
  declare _graphicsmagick: unknown;
  /** @internal */
  declare _cliPrefix: unknown;
  /** @internal */
  declare _cliEnv: unknown;
  /** @internal */
  declare _restrictedEnv: unknown;
  /** @internal */
  declare _timeout: unknown;
  /** @internal */
  declare _logger: Logger | null;
  /** @internal */
  declare _tmpdir: string | null;
  /** @internal */
  declare _errors: unknown;
  /** @internal */
  declare _warnings: unknown;

  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  get graphicsmagick() {
    return this._graphicsmagick ?? null;
  }

  set graphicsmagick(value) {
    this._graphicsmagick = value;
  }

  get cliPrefix() {
    return this._cliPrefix ?? null;
  }

  set cliPrefix(value) {
    this._cliPrefix = value;
  }

  get cliEnv() {
    return this._cliEnv ?? null;
  }

  set cliEnv(value) {
    this._cliEnv = value;
  }

  get restrictedEnv() {
    return this._restrictedEnv ?? null;
  }

  set restrictedEnv(value) {
    this._restrictedEnv = value;
  }

  get timeout() {
    return this._timeout ?? null;
  }

  set timeout(value) {
    this._timeout = value;
  }

  get logger() {
    return this._logger ?? null;
  }

  set logger(value) {
    this._logger = value;
  }

  get tmpdir() {
    return this._tmpdir ?? null;
  }

  set tmpdir(value) {
    this._tmpdir = value;
  }

  get errors() {
    return this._errors ?? null;
  }

  set errors(value) {
    this._errors = value;
  }

  get warnings() {
    return this._warnings ?? null;
  }

  set warnings(value) {
    this._warnings = value;
  }

  static [extended](base: Record<string, unknown>) {
    base.tmpdir = Dir.tmpdir();
    base.errors = true;
    base.logger = ((l) => {
      l.level = Logger.INFO;
      return l;
    })(new Logger($stdout));
    base.warnings = true;
    base.cliEnv = Object.freeze({});
    base.restrictedEnv = false;
    base.graphicsmagick = false;
    return base.graphicsmagick;
  }

  configure<T>(this: T, block: (config: T) => unknown) {
    return block(this);
  }
}
