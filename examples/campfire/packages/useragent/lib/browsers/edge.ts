import { Browsers as BrowsersSeat } from "../namespaces.js";
import { OperatingSystems } from "../operating-systems.js";
import type { Version } from "../version.js";
import { Base } from "./base.js";

export class Edge extends Base {
  static readonly OS_REGEXP = /Windows NT [\d.]+|Windows Phone (OS )?[\d.]+/;

  static isExtend(agent: Base): boolean | undefined {
    const last = agent.at(-1);
    return last && last.product === "Edge";
  }

  override browser(): string {
    return "Edge";
  }

  override version(): Version {
    return this.at(-1)!.version;
  }

  override platform(): string {
    return "Windows";
  }

  override os(): string | null {
    return OperatingSystems.normalizeOs(this.osComment());
  }

  /** @internal */
  private osComment(): string {
    return this.detectCommentMatch(Edge.OS_REGEXP)?.[0] ?? "";
  }
}

BrowsersSeat.Edge = Edge;
