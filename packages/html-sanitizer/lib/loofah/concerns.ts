import {
  XML,
  type Html5Document,
  type Html5DocumentFragment,
  type Html5Node,
  type NodeSet,
} from "@blazetrails/nokogiri";
import { rbInspect } from "@blazetrails/ruby-compat/object";

import { Scrubber, ScrubberNotFound } from "./scrubber.js";
import { Scrubbers } from "./scrubbers.js";

export const ScrubBehavior = {
  Node: {
    scrubBang(
      this: Html5Node | Html5DocumentFragment | Html5Document,
      scrubber: unknown,
    ): Html5Node | Html5DocumentFragment | Html5Document {
      const resolved = ScrubBehavior.resolveScrubber(scrubber);
      if (this instanceof XML.Document) {
        const root = this.root;
        if (root) resolved.traverse(root as Html5Node);
      } else if (this instanceof XML.DocumentFragment) {
        ScrubBehavior.NodeSet.scrubBang.call(this.children, resolved);
      } else {
        resolved.traverse(this);
      }
      return this;
    },
  },

  NodeSet: {
    scrubBang(this: NodeSet, scrubber: unknown): NodeSet {
      for (const node of this) ScrubBehavior.Node.scrubBang.call(node, scrubber);
      return this;
    },
  },

  resolveScrubber(scrubber: unknown): Scrubber {
    if (typeof scrubber === "string" && Object.hasOwn(Scrubbers.MAP, scrubber)) {
      scrubber = new Scrubbers.MAP[scrubber]();
    }
    if (!(scrubber instanceof Scrubber)) {
      throw new ScrubberNotFound(`not a Scrubber or a scrubber name: ${rbInspect(scrubber)}`);
    }

    return scrubber;
  },
};
