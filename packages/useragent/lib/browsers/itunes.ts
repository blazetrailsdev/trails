import { Browsers as BrowsersSeat } from "../namespaces.js";
import type { UserAgent } from "../user-agent.js";
import type { Version } from "../version.js";
import type { Base } from "./base.js";
import { Webkit } from "./webkit.js";

export class ITunes extends Webkit {
  static override isExtend(agent: Base): UserAgent | undefined {
    return agent.find((useragent) => useragent.product === "iTunes");
  }

  override browser(): string {
    return "iTunes";
  }

  override version(): Version {
    return this.methodMissing("iTunes").version;
  }

  override security(): null {
    return null;
  }

  override build(): Version | null {
    if (this.webkit()) return super.build();
    return null;
  }

  override os(): string | null {
    const fullOs = this.fullOs();
    const application = this.application();

    if (application && /Windows/.test(application.comment![0] ?? "")) {
      if (/Windows 8\.1/.test(fullOs ?? "")) {
        return "Windows 8.1";
      } else if (/Windows 8/.test(fullOs ?? "")) {
        return "Windows 8";
      } else if (/Windows 7/.test(fullOs ?? "")) {
        return "Windows 7";
      } else if (/Windows Vista/.test(fullOs ?? "")) {
        return "Windows Vista";
      } else if (/Windows XP/.test(fullOs ?? "")) {
        return "Windows XP";
      } else {
        return "Windows";
      }
    } else {
      return super.os();
    }
  }

  fullOs(): string | null {
    const application = this.application();
    if (application && application.comment && application.comment.length > 1) {
      let fullOs = application.comment[1];

      if (/\(Build [0-9][0-9][0-9][0-9]$/.test(fullOs)) fullOs = `${fullOs})`;

      return fullOs;
    }
    return null;
  }
}

BrowsersSeat.ITunes = ITunes;
