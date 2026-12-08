import { include, type Included } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { Node as PPNode } from "./pp/node.js";

export class Namespace {
  declare inspect: Included<typeof PPNode>["inspect"];
  declare prettyPrint: Included<typeof PPNode>["prettyPrint"];

  constructor(
    /**
     * @internal
     * @noRailsEquivalent PERMANENT
     */
    readonly _node: {
      readonly owner?: unknown;
      readonly prefix: string | null;
      readonly href: string;
      readonly nsPtr?: number;
    },
    readonly document: unknown = null,
  ) {}

  get prefix(): string | null {
    return this._node.prefix;
  }

  get href(): string {
    return this._node.href;
  }

  deconstructKeys(_keys: string[] | null): { prefix: string | null; href: string } {
    return { prefix: this.prefix, href: this.href };
  }

  /** @internal */
  protected inspectAttributes(): string[] {
    return ["prefix", "href"];
  }
}

include(Namespace, PPNode);
XML.Namespace = Namespace;
