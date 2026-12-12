import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Thread, rbIterBreakValue } from "@blazetrails/ruby-compat/thread";
import type { Location } from "@blazetrails/ruby-compat/backtrace-location";

type LineFilter = (line: string) => string;
type LineSilencer = (line: string) => boolean;

export type CleanKind = "silent" | "noise" | "all";

export class BacktraceCleaner {
  protected _filters: LineFilter[] = [];
  protected _silencers: LineSilencer[] = [];

  constructor() {
    this.addCoreSilencer();
    this.addGemFilter();
    this.addGemSilencer();
    this.addStdlibSilencer();
  }

  addFilter(filter: LineFilter): this {
    this._filters.push(filter);
    return this;
  }

  addSilencer(silencer: LineSilencer): this {
    this._silencers.push(silencer);
    return this;
  }

  removeSilencersBang(): LineSilencer[] {
    return (this._silencers = []);
  }

  removeFiltersBang(): LineFilter[] {
    return (this._filters = []);
  }

  clean<T>(backtrace: T[], kind: CleanKind = "silent"): Array<T | string> {
    const filtered = this.filterBacktrace(backtrace);

    switch (kind) {
      case "silent":
        return this.silence(filtered);
      case "noise":
        return this.noise(filtered);
      default:
        return filtered;
    }
  }

  filter<T>(backtrace: T[], kind: CleanKind = "silent"): Array<T | string> {
    return this.clean(backtrace, kind);
  }

  cleanLocations<T extends object>(locations: T[], kind: CleanKind = "silent"): T[] {
    return locations.filter((location) => this.cleanFrame(location, kind) != null);
  }

  cleanFrame(
    frame: string | object | number | bigint | boolean | null | undefined,
    kind: CleanKind = "silent",
  ): string | null {
    frame = rbObjAsString(frame);
    for (const f of this._filters) frame = f(rbObjAsString(frame));

    switch (kind) {
      case "silent":
        return this._silencers.some((s) => s(frame)) ? null : frame;
      case "noise":
        return this._silencers.some((s) => s(frame)) ? frame : null;
      default:
        return frame;
    }
  }

  firstCleanFrame(kind: CleanKind = "silent"): string | null {
    let callerLocationSkipped = false;

    return Thread.eachCallerLocation<string>((location) => {
      if (!callerLocationSkipped) {
        callerLocationSkipped = true;
        return;
      }

      const frame = this.cleanFrame(location, kind);
      if (frame != null) rbIterBreakValue(frame);
    });
  }

  firstCleanLocation(kind: CleanKind = "silent"): Location | null {
    let callerLocationSkipped = false;

    return Thread.eachCallerLocation<Location>((location) => {
      if (!callerLocationSkipped) {
        callerLocationSkipped = true;
        return;
      }

      if (this.cleanFrame(location, kind) != null) rbIterBreakValue(location);
    });
  }

  static readonly FORMATTED_GEMS_PATTERN = /^[^/]+ \([\w.]+\) /;

  dup(): this {
    const Ctor = this.constructor as new () => this;
    const copy = new Ctor();
    copy._filters = [...this._filters];
    copy._silencers = [...this._silencers];
    return copy;
  }

  /** @internal */
  private addGemFilter(): void {
    const gemsPaths = [...new Set([...Gem.path, Gem.defaultDir])].map((p) => regexpEscape(p));
    if (gemsPaths.length === 0) return;

    const gemsRegexp = new RegExp(
      `^(${gemsPaths.join("|")})/(bundler/)?gems/([^/]+)-([\\w.]+)/(.*)`,
    );
    const gemsResult = "$3 ($4) $5";
    this.addFilter((line) => line.replace(gemsRegexp, gemsResult));
  }

  /** @internal */
  protected addCoreSilencer(): void {
    this.addSilencer((line) => line.includes("<internal:"));
  }

  /** @internal */
  private addGemSilencer(): void {
    this.addSilencer((line) => BacktraceCleaner.FORMATTED_GEMS_PATTERN.test(line));
  }

  /** @internal */
  protected addStdlibSilencer(): void {
    this.addSilencer((line) => line.startsWith(RbConfig.CONFIG["rubylibdir"]));
  }

  protected filterBacktrace<T>(backtrace: Array<T | string>): Array<T | string> {
    for (const f of this._filters) backtrace = backtrace.map((line) => f(rbObjAsString(line)));

    return backtrace;
  }

  protected silence<T>(backtrace: Array<T | string>): Array<T | string> {
    for (const s of this._silencers) {
      backtrace = backtrace.filter((line) => !s(rbObjAsString(line)));
    }

    return backtrace;
  }

  protected noise<T>(backtrace: Array<T | string>): Array<T | string> {
    return backtrace.filter((line) => this._silencers.some((s) => s(rbObjAsString(line))));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => BacktraceCleaner, null, "ActiveSupport::BacktraceCleaner"]]);
