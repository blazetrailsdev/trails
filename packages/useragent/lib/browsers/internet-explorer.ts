import { Browsers as BrowsersSeat } from "../namespaces.js";
import { cmp, rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { OperatingSystems } from "../operating-systems.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { UserAgent } from "../user-agent.js";
import { Version } from "../version.js";
import { Base } from "./base.js";

export class InternetExplorer extends Base {
  static readonly TRIDENT_ENGINES: Readonly<Record<string, string>> = Object.freeze({
    "Trident/8.0": "11.0",
    "Trident/7.0": "11.0",
    "Trident/6.0": "10.0",
    "Trident/5.0": "9.0",
    "Trident/4.0": "8.0",
  });

  static isExtend(agent: Base): boolean {
    const application = agent.application();
    return (
      application != null &&
      application.comment != null &&
      (/MSIE/.test(application.comment[1] ?? "") ||
        /Trident.+rv:/.test(application.comment.join("; ")))
    );
  }

  override browser(): string {
    return "Internet Explorer";
  }

  override version(): Version {
    const str =
      this.application()!
        .comment!.join("; ")
        .match(/(MSIE\s|rv:)([\d.]+)/)?.[2] ?? null;
    return new Version(str);
  }

  tridentVersion(): Version | null {
    const trident = this.application()!.comment!.find((c) => c.includes("Trident/"));
    if (trident != null) {
      const tridentVersion = Object.hasOwn(InternetExplorer.TRIDENT_ENGINES, trident)
        ? InternetExplorer.TRIDENT_ENGINES[trident]
        : trident;
      return new Version(tridentVersion);
    }
    return null;
  }

  realVersion(): Version | null {
    return (
      [this.tridentVersion(), this.version()].sort((a, b) => rbCmpint(cmp(a, b), a, b)).at(-1) ??
      null
    );
  }

  isCompatibilityView(): boolean | null {
    const tridentVersion = this.tridentVersion();
    return tridentVersion && this.version().lessThan(this.realVersion());
  }

  chromeframe(): UserAgent | boolean | null {
    const comment = this.application()!.comment!;
    const cf = comment.includes("chromeframe") || this.detectProduct("chromeframe");
    if (cf) return cf;
    const cfComment = comment.find((c) => c.includes("chromeframe/"));
    if (cfComment) {
      const i = cfComment.indexOf("/");
      return new TopLevel.UserAgent!(cfComment.slice(0, i), cfComment.slice(i + 1));
    }
    return null;
  }

  override platform(): string {
    return "Windows";
  }

  override os(): string | null {
    return OperatingSystems.normalizeOs(
      this.application()!
        .comment!.join("; ")
        .match(/Windows NT [\d.]+|Windows Phone (OS )?[\d.]+/)?.[0] ?? "",
    );
  }
}

BrowsersSeat.InternetExplorer = InternetExplorer;
