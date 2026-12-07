import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { UserAgent } from "../user-agent.js";
import { Version } from "../version.js";
import { Base } from "./base.js";

export class Webkit extends Base {
  static readonly WEBKIT_PRODUCT_REGEXP = /^AppleWebKit$/i;
  static readonly WEBKIT_VERSION_REGEXP = /^(?<webkit>AppleWebKit)\/(?<version>[\d.]+)/i;

  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find(
      (useragent) =>
        Webkit.WEBKIT_PRODUCT_REGEXP.test(useragent.product) ||
        useragent.detectComment((c) => Webkit.WEBKIT_VERSION_REGEXP.test(c)),
    );
  }

  override browser(): string | null {
    const os = this.os();
    if (os != null && /Android/.test(os)) {
      return "Android";
    } else if (this.platform() === "BlackBerry") {
      return this.platform();
    } else {
      return "Safari";
    }
  }

  build(): Version | null {
    return this.webkit()!.version;
  }

  static readonly BuildVersions: Readonly<Record<string, string>> = Object.freeze({
    "85.7": "1.0",
    "85.8.5": "1.0.3",
    "85.8.2": "1.0.3",
    "124": "1.2",
    "125.2": "1.2.2",
    "125.4": "1.2.3",
    "125.5.5": "1.2.4",
    "125.5.6": "1.2.4",
    "125.5.7": "1.2.4",
    "312.1.1": "1.3",
    "312.1": "1.3",
    "312.5": "1.3.1",
    "312.5.1": "1.3.1",
    "312.5.2": "1.3.1",
    "312.8": "1.3.2",
    "312.8.1": "1.3.2",
    "412": "2.0",
    "412.6": "2.0",
    "412.6.2": "2.0",
    "412.7": "2.0.1",
    "416.11": "2.0.2",
    "416.12": "2.0.2",
    "417.9": "2.0.3",
    "418": "2.0.3",
    "418.8": "2.0.4",
    "418.9": "2.0.4",
    "418.9.1": "2.0.4",
    "419": "2.0.4",
    "425.13": "2.2",
    "534.52.7": "5.1.2",
  });

  override version(): Version {
    let str: Version | string | null;
    let product;
    let m: RegExpMatchArray | null | undefined;
    if ((product = this.detectProduct("Version"))) {
      str = product.version;
    } else if ((m = this.os()?.match(/iOS ([\d.]+)/)) && this.browser() === "Safari") {
      str = m[1].replaceAll("_", ".");
    } else {
      const build = this.build()!.toString();
      str = Object.hasOwn(Webkit.BuildVersions, build) ? Webkit.BuildVersions[build] : null;
    }

    return new Version(str);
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
    } else if (comment[0] === "BB10") {
      return "BlackBerry";
    } else if (comment.some((c) => /Android/.test(c))) {
      return "Android";
    } else {
      return comment[0] ?? null;
    }
  }

  webkit(): UserAgent | null {
    let productMatch;
    let commentMatch;
    if (
      (productMatch = this.find((useragent) =>
        Webkit.WEBKIT_PRODUCT_REGEXP.test(useragent.product),
      ))
    ) {
      return productMatch;
    } else if ((commentMatch = this.detectCommentMatch(Webkit.WEBKIT_VERSION_REGEXP))) {
      return new TopLevel.UserAgent!(commentMatch.groups!.webkit, commentMatch.groups!.version);
    }
    return null;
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
    let osString;

    if (/Windows NT/.test(comment[0] ?? "")) {
      return OperatingSystems.normalizeOs(comment[0]);
    } else if (comment[2] == null) {
      return OperatingSystems.normalizeOs(comment[1]);
    } else if (/Android/.test(comment[1] ?? "")) {
      return OperatingSystems.normalizeOs(comment[1]);
    } else if ((osString = comment.find((c) => OperatingSystems.IOS_VERSION_REGEX.test(c)))) {
      return OperatingSystems.normalizeOs(osString);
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

BrowsersSeat.Webkit = Webkit;
