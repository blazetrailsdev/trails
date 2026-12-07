import { Browsers as BrowsersSeat } from "../namespaces.js";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Base } from "./base.js";

export class PodcastAddict extends Base {
  static isExtend(agent: Base): boolean {
    return (
      agent.length >= 3 &&
      agent[0].product === "Podcast" &&
      agent[1].product === "Addict" &&
      agent[2].product === "-"
    );
  }

  override browser(): string {
    return "Podcast Addict";
  }

  device(): string | null {
    if (!(this.length >= 4)) return null;
    if (!this[3].comment!.at(-1)!.includes(" Build/")) return null;

    return stringSplit(this[3].comment!.at(-1)!, " Build/")[0] ?? null;
  }

  deviceBuild(): string | null {
    if (!(this.length >= 4)) return null;
    if (!this[3].comment!.at(-1)!.includes(" Build/")) return null;

    return stringSplit(this[3].comment!.at(-1)!, " Build/").at(-1) ?? null;
  }

  localization(): string | null {
    if (!(this.length >= 4)) return null;
    if (!this[3].comment!.at(-1)!.includes("ALCATEL ")) return null;
    if (!(this[3].comment!.length >= 5)) return null;

    return this[3].comment![3] ?? null;
  }

  override isMobile(): boolean {
    return true;
  }

  override os(): string | null {
    if (!(this.length >= 4)) return null;

    if (
      (this[3].product === "Dalvik" || this[3].product === "Mozilla") &&
      this[3].comment!.length > 3
    ) {
      return this[3].comment![2] ?? null;
    } else if (
      (this[3].product === "Dalvik" || this[3].product === "Mozilla") &&
      this[3].comment!.length === 3
    ) {
      return "Android";
    } else {
      return null;
    }
  }

  override platform(): string | null {
    if (this.os()!.includes("Android")) {
      return "Android";
    } else {
      return null;
    }
  }

  security(): string | null {
    if (!(this.length >= 4)) return null;
    if (!(this[3].product === "Dalvik" || this[3].product === "Mozilla")) return null;

    const key = this[3].comment![1];
    return key != null && Object.hasOwn(BrowsersSeat.Security, key)
      ? BrowsersSeat.Security[key]
      : null;
  }

  override version(): null {
    return null;
  }
}

BrowsersSeat.PodcastAddict = PodcastAddict;
