import type { Silencer, SilencerOptions } from "../silencer.js";

export class Controller {
  private _silencer: Silencer;
  private _prevSilencerOptions: SilencerOptions;

  constructor(silencer: Silencer, defaultOptions: SilencerOptions) {
    this._silencer = silencer;

    const opts = defaultOptions;

    this._prevSilencerOptions = {};
    const rules: SilencerOptions = {};
    for (const option of ["only", "ignore", "ignoreBang"] as const) {
      if (option in opts) rules[option] = opts[option];
    }

    this._reconfigureSilencer(rules);
  }

  appendIgnores(...regexps: (RegExp | RegExp[] | null)[]): void {
    const prevIgnores = [this._prevSilencerOptions.ignore ?? []].flat();
    this._reconfigureSilencer({ ignore: [[...prevIgnores, ...regexps]] as unknown as RegExp[] });
  }

  replaceWithBangIgnores(regexps: RegExp | RegExp[]): void {
    this._reconfigureSilencer({ ignoreBang: regexps });
  }

  replaceWithOnly(regexps: RegExp | RegExp[]): void {
    this._reconfigureSilencer({ only: regexps });
  }

  /** @internal */
  private _reconfigureSilencer(extraOptions: SilencerOptions): void {
    const opts: SilencerOptions = {};
    for (const [key, value] of Object.entries(extraOptions)) {
      opts[key as keyof SilencerOptions] = [value as RegExp[]]
        .flat(Infinity)
        .filter((x) => x != null) as RegExp[];
    }

    if ("ignore" in opts && (opts.ignore as RegExp[]).length === 0) {
      delete opts.ignore;
    }

    this._prevSilencerOptions = opts;
    this._silencer.configure(Object.freeze({ ...this._prevSilencerOptions }));
  }
}
