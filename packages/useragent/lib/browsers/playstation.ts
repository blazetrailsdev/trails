import { Browsers as BrowsersSeat } from "../namespaces.js";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Version } from "../version.js";
import { Base } from "./base.js";

export class PlayStation extends Base {
  static isExtend(agent: Base): boolean {
    return (
      agent.application() != null &&
      agent.application()!.comment != null &&
      agent.application()!.comment!.length > 0 &&
      (agent.application()!.comment![0].includes("PLAYSTATION 3") ||
        agent.application()!.comment![0].includes("PlayStation Vita") ||
        agent.application()!.comment![0].includes("PlayStation 4"))
    );
  }

  override browser(): string | null {
    if (this.application()!.comment![0].includes("PLAYSTATION 3")) {
      return "PS3 Internet Browser";
    } else if (this.at(-1)!.product === "Silk") {
      return "Silk";
    } else if (this.application()!.comment![0].includes("PlayStation 4")) {
      return "PS4 Internet Browser";
    } else {
      return null;
    }
  }

  override isMobile(): boolean {
    return this.platform() === "PlayStation Vita";
  }

  override os(): string {
    return this.application()!.comment!.join(" ");
  }

  override platform(): string | null {
    if (this.os().includes("PLAYSTATION 3")) {
      return "PlayStation 3";
    } else if (this.os().includes("PlayStation 4")) {
      return "PlayStation 4";
    } else if (this.os().includes("PlayStation Vita")) {
      return "PlayStation Vita";
    } else {
      return null;
    }
  }

  override version(): Version | null {
    if (this.browser() === "Silk") {
      return this.at(-1)!.version;
    } else if (this.platform() === "PlayStation 3") {
      return new Version(stringSplit(this.os(), "PLAYSTATION 3 ").at(-1) ?? null);
    } else if (this.platform() === "PlayStation 4") {
      return new Version(stringSplit(this.os(), "PlayStation 4 ").at(-1) ?? null);
    } else if (this.platform() === "PlayStation Vita") {
      return new Version(stringSplit(this.os(), "PlayStation Vita ").at(-1) ?? null);
    } else {
      return null;
    }
  }
}

BrowsersSeat.PlayStation = PlayStation;
