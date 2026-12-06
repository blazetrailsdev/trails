import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { OperatingSystems } from "./operating-systems.js";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Base } from "./browsers/base.js";
import { Browsers } from "./browsers.js";
import { Browsers as BrowsersSeat } from "./namespaces.js";
import { Comparable } from "./comparable.js";
import { Version } from "./version.js";
import "./constants.generated.js";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include` / `delegate` (`user_agent.rb:51`); the class/interface merge is how the mixin surfaces on the type side. */
export interface UserAgent extends Included<typeof Comparable> {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class UserAgent {
  static readonly MATCHER = /^['"]*([^/\s]+)\/?([^\s,]*)(\s\(([^)]*)\)|,gzip\(gfe\))?/m;

  static readonly DEFAULT_USER_AGENT = "Mozilla/4.0 (compatible)";

  static parse(string: string | null | undefined): Base {
    if (string == null || strip(string) === "") {
      string = UserAgent.DEFAULT_USER_AGENT;
    }

    const agents = new Base();
    let m: RegExpMatchArray | null;
    while ((m = String(string).match(UserAgent.MATCHER))) {
      agents.push(new this(m[1], m[2], m[4] ?? null));
      string = strip(string.slice(m[0].length));
    }
    return Browsers.extend(agents);
  }

  readonly product: string;
  readonly version: Version;
  readonly comment: string[] | null;

  constructor(product: string | null, version: string | null = null, comment: unknown = null) {
    if (product != null) {
      this.product = product;
    } else {
      throw new ArgumentError("expected a value for product");
    }

    if (version != null && version !== "") {
      this.version = new Version(version);
    } else {
      this.version = new Version();
    }

    if (typeof comment === "string") {
      this.comment = stringSplit(comment, "; ");
    } else {
      this.comment = comment as string[] | null;
    }
  }

  detectComment(block: (c: string) => unknown): string | null {
    return this.comment != null
      ? (this.comment.find((c) => {
          const r = block(c);
          return r != null && r !== false;
        }) ?? null)
      : null;
  }

  compareTo(other: UserAgent): number | false | null {
    if (this.product === other.product) {
      return this.version.compareTo(other.version);
    } else {
      return false;
    }
  }

  eql(other: UserAgent): boolean {
    return (
      this.product === other.product &&
      this.version.equals(other.version) &&
      rbEqual(this.comment, other.comment)
    );
  }

  toString(): string {
    return this.toStr();
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): string {
    if (this.product != null && !this.version.isNil() && this.comment != null) {
      return `${this.product}/${this.version} (${this.comment.join("; ")})`;
    } else if (this.product != null && !this.version.isNil()) {
      return `${this.product}/${this.version}`;
    } else if (this.product != null && this.comment != null) {
      return `${this.product} (${this.comment.join("; ")})`;
    } else {
      return this.product;
    }
  }
}

include(UserAgent, Comparable);

constSet(TopLevel, "UserAgent", UserAgent);
constSet(UserAgent, "Browsers", BrowsersSeat);
constSet(UserAgent, "Comparable", Comparable);
constSet(UserAgent, "OperatingSystems", OperatingSystems);
constSet(UserAgent, "Version", Version);
