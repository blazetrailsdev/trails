import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import type { Version } from "../version.js";
import type { UserAgent } from "../user-agent.js";
import { Base } from "./base.js";

export class Gecko extends Base {
  static isExtend(agent: Base): boolean | null {
    const application = agent.application();
    return application && application.product === "Mozilla";
  }

  static readonly GeckoBrowsers = Object.freeze([
    "PaleMoon",
    "Firefox",
    "Camino",
    "Iceweasel",
    "Seamonkey",
  ]);

  override browser(): string | null {
    return Gecko.GeckoBrowsers.find((browser) => this.isRespondTo(browser)) ?? super.browser();
  }

  override version(): Version | null {
    const v = (this as unknown as Record<string, UserAgent>)[this.browser()!].version;
    return v.isNil() ? super.version() : v;
  }

  override platform(): string | null {
    const comment = this.application()!.comment;
    if (comment) {
      if (comment[0] === "compatible" || comment[0] === "Mobile") {
        return null;
      } else if (/^Windows /m.test(comment[0] ?? "")) {
        return "Windows";
      } else {
        return comment[0] ?? null;
      }
    }
    return null;
  }

  security(): string {
    const key = this.application()!.comment![1];
    return (
      (key != null && Object.hasOwn(BrowsersSeat.Security, key)
        ? BrowsersSeat.Security[key]
        : null) ?? "strong"
    );
  }

  override os(): string | null {
    const comment = this.application()!.comment;
    if (comment) {
      const i =
        comment[1] === "U"
          ? 2
          : /^Windows /m.test(comment[0] ?? "") || /^Android/m.test(comment[0] ?? "")
            ? 0
            : comment[0] === "Mobile"
              ? null
              : 1;

      if (i == null) return null;

      return OperatingSystems.normalizeOs(comment[i]);
    }
    return null;
  }

  localization(): string | null {
    const comment = this.application()!.comment;
    if (comment) {
      return comment[3] ?? null;
    }
    return null;
  }
}

BrowsersSeat.Gecko = Gecko;
