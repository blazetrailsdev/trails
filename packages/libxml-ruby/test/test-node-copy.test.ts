import "../../nokogiri/test/support/setup-extension.js";
import { beforeEach, describe, expect, it } from "vitest";
import { LibXML } from "../lib/libxml-ruby.js";
import type { Node } from "../lib/node.js";
import type { Object as XPathObject } from "../lib/xpath/object.js";

describe("TestNodeCopy", () => {
  let div1: Node;
  let div2: Node;

  beforeEach(() => {
    const str = `      <html><body>
        <div class="textarea" id="t1" style="STATIC">foo</div>
        <div class="textarea" id="t2" style="STATIC">bar</div>
      </body></html>
`;

    const doc = LibXML.XML.Parser.string(str).parse();

    const xpath = "//div";
    div1 = (doc.find(xpath) as XPathObject).toA()[0] as Node;
    div2 = (doc.find(xpath) as XPathObject).toA()[1] as Node;
  });

  it("libxml node copy not segv", () => {
    div2.each((child) => {
      const c = child.copy(false);
      div1.append(c);
    });
    expect(/foo/.test(div1.toString())).toBeTruthy();
  });

  it("libxml node clone not segv", () => {
    div2.each((child) => {
      const c = child.clone();
      div1.append(c);
    });
    expect(/foo/.test(div1.toString())).toBeTruthy();
  });
});
