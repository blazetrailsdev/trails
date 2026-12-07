import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import type { UserAgent } from "../user-agent.js";
import { Version } from "../version.js";
import { Base } from "./base.js";

export class WechatBrowser extends Base {
  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find((useragent) => /MicroMessenger/i.test(useragent.product));
  }

  override browser(): string {
    return "Wechat Browser";
  }

  override version(): Version {
    const microMessenger = this.detectProduct("MicroMessenger");
    return new Version(microMessenger!.version);
  }

  override platform(): string | null {
    const application = this.application();
    if (!(application && application.comment)) return null;
    const comment = application.comment;

    if (/iPhone/.test(comment[0] ?? "")) {
      return "iPhone";
    } else if (comment.some((c) => /Android/.test(c))) {
      return "Android";
    } else {
      return comment[0] ?? null;
    }
  }

  override os(): string | null {
    const application = this.application();
    if (!(application && application.comment)) return null;
    const comment = application.comment;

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
}

BrowsersSeat.WechatBrowser = WechatBrowser;
