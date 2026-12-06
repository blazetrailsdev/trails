import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import { Version } from "../version.js";
import { Base } from "./base.js";

export class Opera extends Base {
  static isExtend(agent: Base): boolean {
    const first = agent[0];
    const application = agent.application();
    const last = agent.at(-1);
    return (
      (first != null && first.product === "Opera") ||
      (application != null && application.product === "Opera") ||
      (last != null && last.product === "OPR")
    );
  }

  override browser(): string {
    return "Opera";
  }

  override version(): Version | null {
    let product;
    if (this.isMini()) {
      try {
        return new Version(
          this.application()!
            .comment!.find((c) => /Opera Mini/.test(c))!
            .match(/Opera Mini\/([\d.]+)/)?.[1] ?? null,
        );
      } catch (e) {
        if (!(e instanceof TypeError)) throw e;
        return new Version();
      }
    } else if ((product = this.detectProduct("Version"))) {
      return new Version(product.version);
    } else if ((product = this.detectProduct("OPR"))) {
      return new Version(product.version);
    } else {
      return super.version();
    }
  }

  override platform(): string | null {
    const comment = this.application()!.comment;
    if (!comment) return null;

    if (/Windows/.test(comment[0] ?? "")) {
      return "Windows";
    } else {
      return comment[0] ?? null;
    }
  }

  security(): string | null {
    const comment = this.application()!.comment;
    if (comment == null) {
      return "strong";
    } else if (this.isMacintosh()) {
      const key = comment[2];
      return key != null && Object.hasOwn(BrowsersSeat.Security, key)
        ? BrowsersSeat.Security[key]
        : null;
    } else if (this.isMini()) {
      const key = comment.at(-2);
      return key != null && Object.hasOwn(BrowsersSeat.Security, key)
        ? BrowsersSeat.Security[key]
        : null;
    } else {
      const key = comment[1];
      return key != null && Object.hasOwn(BrowsersSeat.Security, key)
        ? BrowsersSeat.Security[key]
        : null;
    }
  }

  override isMobile(): boolean {
    return this.isMini();
  }

  override os(): string | null {
    const comment = this.application()!.comment;
    if (!comment) return null;

    if (/Windows/.test(comment[0] ?? "")) {
      return OperatingSystems.normalizeOs(comment[0]);
    } else {
      return comment[1] ?? null;
    }
  }

  localization(): string | null {
    const comment = this.application()!.comment;
    if (!comment) return null;

    if (this.isMacintosh()) {
      return comment[3] ?? null;
    } else {
      return comment[2] ?? null;
    }
  }

  /** @internal */
  private isMini(): boolean {
    const application = this.application();
    return application != null && /Opera Mini/.test(application.toString());
  }

  /** @internal */
  private isMacintosh(): boolean {
    return this.platform() === "Macintosh";
  }
}

BrowsersSeat.Opera = Opera;
