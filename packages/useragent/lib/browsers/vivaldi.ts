import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import type { UserAgent } from "../user-agent.js";
import type { Version } from "../version.js";
import { Base } from "./base.js";

export class Vivaldi extends Base {
  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find((useragent) => useragent.product === "Vivaldi");
  }

  override browser(): string {
    return "Vivaldi";
  }

  build(): Version {
    return this.webkit()!.version;
  }

  override version(): Version {
    return this.at(-1)!.version;
  }

  override application(): UserAgent | null {
    return (
      this.filter((agent) => !(agent.comment == null || agent.comment.length === 0))[0] ?? null
    );
  }

  override platform(): string | null {
    const application = this.application();
    if (!application) return null;
    const comment = application.comment!;

    if (/Windows/.test(comment[0] ?? "")) {
      return "Windows";
    } else if (comment.some((c) => /CrOS/.test(c))) {
      return "ChromeOS";
    } else if (comment.some((c) => /Android/.test(c))) {
      return "Android";
    } else {
      return comment[0] ?? null;
    }
  }

  webkit(): UserAgent | null {
    return this.detectProduct("AppleWebKit");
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

BrowsersSeat.Vivaldi = Vivaldi;
