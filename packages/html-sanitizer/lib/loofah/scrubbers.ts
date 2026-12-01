import { HTML5, type Html5Document, type Html5Node, type NodeSet } from "@blazetrails/nokogiri";

import { Elements } from "./elements.js";
import { Scrub } from "./html5/scrub.js";
import { Scrubber } from "./scrubber.js";

export class Strip extends Scrubber {
  constructor() {
    super();
    this.direction = "bottom_up";
  }

  override scrub(node: Html5Node): unknown {
    if (this.html5libSanitize(node) === Scrubber.CONTINUE) return Scrubber.CONTINUE;

    node.before(node.children);
    node.remove();
    return Scrubber.STOP;
  }
}

export class Prune extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (this.html5libSanitize(node) === Scrubber.CONTINUE) return Scrubber.CONTINUE;

    node.remove();
    return Scrubber.STOP;
  }
}

export class Escape extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (this.html5libSanitize(node) === Scrubber.CONTINUE) return Scrubber.CONTINUE;

    node.addNextSibling((node.document as Html5Document).createTextNode(node.toString()));
    node.remove();
    return Scrubber.STOP;
  }
}

export class Whitewash extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    switch (node.type) {
      case HTML5.Node.ELEMENT_NODE:
        if (Scrub.isAllowedElement(node.name)) {
          for (const attr of Object.entries(node.attributes)) node.removeAttribute(attr[0]);
          if (Object.keys(node.namespaces).length === 0) return Scrubber.CONTINUE;
        }
        break;
      case HTML5.Node.TEXT_NODE:
      case HTML5.Node.CDATA_SECTION_NODE:
        return Scrubber.CONTINUE;
    }
    node.remove();
    return Scrubber.STOP;
  }
}

export class NoFollow extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (!(node.type === HTML5.Node.ELEMENT_NODE && node.name === "a")) return Scrubber.CONTINUE;

    this.appendAttribute(node, "rel", "nofollow");
    return Scrubber.STOP;
  }
}

export class TargetBlank extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (!(node.type === HTML5.Node.ELEMENT_NODE && node.name === "a")) return Scrubber.CONTINUE;

    const href = node.get("href");

    if (href != null && href[0] !== "#") node.setAttribute("target", "_blank");

    return Scrubber.STOP;
  }
}

export class NoOpener extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (!(node.type === HTML5.Node.ELEMENT_NODE && node.name === "a")) return Scrubber.CONTINUE;

    this.appendAttribute(node, "rel", "noopener");
    return Scrubber.STOP;
  }
}

export class NoReferrer extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (!(node.type === HTML5.Node.ELEMENT_NODE && node.name === "a")) return Scrubber.CONTINUE;

    this.appendAttribute(node, "rel", "noreferrer");
    return Scrubber.STOP;
  }
}

export class NewlineBlockElements extends Scrubber {
  constructor() {
    super();
    this.direction = "bottom_up";
  }

  override scrub(node: Html5Node): unknown {
    if (!Elements.LINEBREAKERS.has(node.name)) return Scrubber.CONTINUE;

    const replacement = Elements.INLINE_LINE_BREAK.has(node.name) ? "\n" : `\n${node.content}\n`;
    node.addNextSibling((node.document as Html5Document).createTextNode(replacement));
    return node.remove();
  }
}

export class Unprintable extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (node.type === HTML5.Node.TEXT_NODE || node.type === HTML5.Node.CDATA_SECTION_NODE) {
      node.content = node.content.replace(/\u2028|\u2029/g, "");
    }
    return Scrubber.CONTINUE;
  }
}

export class DoubleBreakpoint extends Scrubber {
  constructor() {
    super();
    this.direction = "top_down";
  }

  override scrub(node: Html5Node): unknown {
    if (!(node.type === HTML5.Node.ELEMENT_NODE && node.name === "p")) return Scrubber.CONTINUE;

    const paragraphWithBreakPointNodes = node.xpath("//p[br[following-sibling::br]]");

    for (const paragraphNode of paragraphWithBreakPointNodes as Iterable<Html5Node>) {
      let newParagraph = (paragraphNode.addPreviousSibling("<p>") as NodeSet).first() as Html5Node;

      for (const child of paragraphNode.children as Iterable<Html5Node>) {
        this.removeBlankTextNodes(child);
      }

      for (const child of paragraphNode.children as Iterable<Html5Node>) {
        if (child.parent == null) continue;

        if (child.name === "br" && child.nextSibling!.name === "br") {
          newParagraph = (paragraphNode.addPreviousSibling("<p>") as NodeSet).first() as Html5Node;
          child.nextSibling!.unlink();
          child.unlink();
        } else {
          child.parent = newParagraph;
        }
      }

      paragraphNode.unlink();
    }

    return Scrubber.CONTINUE;
  }

  /** @internal */
  private removeBlankTextNodes(node: Html5Node): void {
    if (node.isText() && node.isBlank()) node.unlink();
  }
}

export const Scrubbers = {
  Strip,
  Prune,
  Escape,
  Whitewash,
  NoFollow,
  TargetBlank,
  NoOpener,
  NoReferrer,
  NewlineBlockElements,
  Unprintable,
  DoubleBreakpoint,

  MAP: {
    escape: Escape,
    prune: Prune,
    whitewash: Whitewash,
    strip: Strip,
    nofollow: NoFollow,
    noopener: NoOpener,
    noreferrer: NoReferrer,
    targetblank: TargetBlank,
    "newline-block-elements": NewlineBlockElements,
    unprintable: Unprintable,
    "double-breakpoint": DoubleBreakpoint,
  } as Record<string, new () => Scrubber>,

  scrubberSymbols(): string[] {
    return Object.keys(Scrubbers.MAP);
  },
};
