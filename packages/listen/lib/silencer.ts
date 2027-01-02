import type { Pathname } from "@blazetrails/ruby-compat/pathname";

import { Controller } from "./silencer/controller.js";

/** @noRailsEquivalent PERMANENT */
export interface SilencerOptions {
  only?: RegExp | RegExp[];
  ignore?: RegExp | RegExp[];
  ignoreBang?: RegExp | RegExp[];
}

export class Silencer {
  static Controller = Controller;

  static readonly DEFAULT_IGNORED_FILES =
    /^(?:\.git|\.svn|\.hg|\.rbx|\.bundle|bundle|vendor\/bundle|log|tmp|vendor\/ruby|#.+#|\.#.+)(\/|$)/;

  static readonly DEFAULT_IGNORED_EXTENSIONS =
    /(?:\..*\d+\.new|\.kate-swp|\.goutputstream-.{6}|___jb_bak___|___jb_old___|\.sw[px]|\.swpx|^4913|(?:^sed(?:[A-Z][a-zA-Z0-9]{5}|[a-zA-Z0-9][A-Z][a-zA-Z0-9]{4}|[a-zA-Z0-9]{2}[A-Z][a-zA-Z0-9]{3}|[a-zA-Z0-9]{3}[A-Z][a-zA-Z0-9]{2}|[a-zA-Z0-9]{4}[A-Z][a-zA-Z0-9]|[a-zA-Z0-9]{5}[A-Z]))|\.mutagen-temporary.*|\.DS_Store|\.tmp|~)$/;

  onlyPatterns: RegExp[] | null = null;
  ignorePatterns: RegExp[] = [];

  constructor(options: SilencerOptions = {}) {
    this.configure(options);
  }

  configure(options: SilencerOptions): void {
    this.onlyPatterns = options.only ? [options.only].flat() : null;
    this.ignorePatterns = this._initIgnores(options.ignore, options.ignoreBang);
  }

  isSilenced(relativePath: string | Pathname, type: "dir" | "file"): boolean {
    const path = relativePath.toString();

    return (
      this._isIgnore(path) || (this.onlyPatterns != null && type === "file" && !this._isOnly(path))
    );
  }

  /** @internal */
  private _isIgnore(path: string): boolean {
    return this.ignorePatterns.some((pattern) => path.search(pattern) !== -1);
  }

  /** @internal */
  private _isOnly(path: string): boolean {
    return this.onlyPatterns!.some((pattern) => path.search(pattern) !== -1);
  }

  /** @internal */
  private _initIgnores(
    ignores: RegExp | RegExp[] | undefined,
    overrides: RegExp | RegExp[] | undefined,
  ): RegExp[] {
    const patterns: (RegExp | RegExp[] | undefined)[] = [];
    if (!overrides) {
      patterns.push(Silencer.DEFAULT_IGNORED_FILES);
      patterns.push(Silencer.DEFAULT_IGNORED_EXTENSIONS);
    }

    patterns.push(ignores);
    patterns.push(overrides);

    return patterns.filter((x) => x != null).flat(Infinity) as RegExp[];
  }
}
