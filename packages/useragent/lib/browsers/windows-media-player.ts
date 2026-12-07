import { Browsers as BrowsersSeat } from "../namespaces.js";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { UserAgent } from "../user-agent.js";
import type { Version } from "../version.js";
import { Base } from "./base.js";

export class WindowsMediaPlayer extends Base {
  static isExtend(agent: Base): UserAgent | undefined {
    return agent.find(
      (useragent) =>
        ["NSPlayer", "Windows-Media-Player", "WMFSDK"].includes(useragent.product) &&
        !rbEqual(agent.version(), "4.1.0.3856") &&
        !rbEqual(agent.version(), "7.10.0.3059") &&
        !rbEqual(agent.version(), "7.0.0.1956"),
    );
  }

  wmfsdkVersion(): Version | null {
    return (this.isRespondTo("WMFSDK") && this.methodMissing("WMFSDK").version) || null;
  }

  hasWmfsdk(version: string): boolean {
    const wmfsdkVersion = this.wmfsdkVersion();
    if (wmfsdkVersion && new RegExp(`^${version}`).test(wmfsdkVersion.toString())) {
      return true;
    } else {
      return false;
    }
  }

  override browser(): string {
    return "Windows Media Player";
  }

  override platform(): string {
    return "Windows";
  }

  isClassic(): boolean {
    return (this.version()!.toA()[0] as number) <= 4;
  }

  override isMobile(): boolean {
    return ["Windows Phone 8", "Windows Phone 8.1"].includes(this.os());
  }

  override os(): string {
    if (this.isClassic()) {
      switch (this.version()!.toA()[3]) {
        case 3564:
        case 3925:
          return "Windows 98";
        case 3857:
          return "Windows 9x";
        case 3936:
          return "Windows XP";
        case 3938:
          return "Windows 2000";
        default:
          return "Windows";
      }
    } else if (this.version()!.toA()[0] === 7) {
      switch (this.version()!.toA()[3]) {
        case 3055:
          return "Windows 98";
        default:
          return "Windows";
      }
    } else if (this.version()!.toA()[0] === 8) {
      return "Windows XP";
    } else if (this.version()!.toA()[0] === 9 || this.version()!.toA()[0] === 10) {
      switch (this.version()!.toA()[3]) {
        case 2980:
          return "Windows 98/2000";
        case 3268:
        case 3367:
        case 3270:
          return "Windows 2000";
        case 3802:
        case 4503:
          return "Windows XP";
        default:
          return "Windows";
      }
    } else if (this.version()!.toA()[0] === 11 || this.version()!.toA()[0] === 12) {
      switch (this.version()!.toA()[2]) {
        case 9841:
        case 9858:
        case 9860:
        case 9879:
          return "Windows 10";
        case 9651:
          return "Windows Phone 8.1";
        case 9600:
          return "Windows 8.1";
        case 9200:
          return "Windows 8";
        case 7600:
        case 7601:
          return "Windows 7";
        case 6000:
        case 6001:
        case 6002:
          return "Windows Vista";
        case 5721:
          return "Windows XP";
        default:
          return "Windows";
      }
    } else {
      return "Windows";
    }
  }
}

BrowsersSeat.WindowsMediaPlayer = WindowsMediaPlayer;
