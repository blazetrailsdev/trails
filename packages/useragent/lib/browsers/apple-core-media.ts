import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import type { UserAgent } from "../user-agent.js";
import { Base } from "./base.js";

export class AppleCoreMedia extends Base {
  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find((useragent) => useragent.product === "AppleCoreMedia");
  }

  override browser(): string {
    return "AppleCoreMedia";
  }

  override application(): UserAgent | null {
    return (
      this.filter((agent) => !(agent.comment == null || agent.comment.length === 0))[0] ?? null
    );
  }

  override platform(): string | null {
    const application = this.application();
    if (!application) return null;

    if (/Windows/.test(application.comment![0] ?? "")) {
      return "Windows";
    } else {
      return application.comment![0] ?? null;
    }
  }

  security(): string | null {
    const key = this.application()!.comment![1];
    return key != null && Object.hasOwn(BrowsersSeat.Security, key)
      ? BrowsersSeat.Security[key]
      : null;
  }

  override os(): string | null {
    const application = this.application();
    if (!application) return null;
    const comment = application.comment!;

    if (/Windows NT/.test(comment[0] ?? "")) {
      return OperatingSystems.normalizeOs(comment[0]);
    } else if (comment[2] == null) {
      return OperatingSystems.normalizeOs(comment[1]);
    } else if (/Android/.test(comment[1] ?? "")) {
      return OperatingSystems.normalizeOs(comment[1]);
    } else {
      return OperatingSystems.normalizeOs(comment[2]);
    }
  }

  localization(): string | null {
    const application = this.application();
    if (!application) return null;

    return application.comment![3] ?? null;
  }
}

BrowsersSeat.AppleCoreMedia = AppleCoreMedia;
