import { Browsers as BrowsersSeat } from "../namespaces.js";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { UserAgent } from "../user-agent.js";
import type { Version } from "../version.js";
import { Base } from "./base.js";

export class Libavformat extends Base {
  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find(
      (useragent) =>
        useragent.product === "Lavf" ||
        (useragent.product === "NSPlayer" && rbEqual(agent.version(), "4.1.0.3856")),
    );
  }

  override browser(): string {
    return "libavformat";
  }

  override version(): Version | null {
    if (!this.detectProduct("NSPlayer")) return super.version();
    return null;
  }

  override os(): null {
    return null;
  }

  override platform(): null {
    return null;
  }
}

BrowsersSeat.Libavformat = Libavformat;
