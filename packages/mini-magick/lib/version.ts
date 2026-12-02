import { Gem } from "@blazetrails/ruby-compat/gem";
import { classModule } from "@blazetrails/ruby-compat/include";

export function version() {
  return new Gem.Version(VERSION.STRING as string | number | null);
}

export class VERSION {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static MAJOR: unknown = 5;

  static MINOR: unknown = 3;

  static TINY: unknown = 1;

  static PRE: unknown = null;

  static STRING: unknown = [VERSION.MAJOR, VERSION.MINOR, VERSION.TINY, VERSION.PRE]
    .filter((x) => x != null)
    .join(".");
}
