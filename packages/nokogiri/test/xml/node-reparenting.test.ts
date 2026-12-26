import { describe, it, expect, beforeEach } from "vitest";

import { Document } from "../../lib/xml/document.js";
import type { Node } from "../../lib/xml/node.js";

describe("Nokogiri::XML::TestNodeReparenting", () => {
  describe("standard node reparenting behavior", () => {
    const source = "<root><a1>First node</a1><a2>Second node</a2><a3>Third <bx />node</a3></root>";
    let doc: Document;
    let doc2: Document;
    const fragmentString = "<b1>foo</b1><b2>bar</b2>";

    beforeEach(() => {
      doc = Document.parse(source);
      doc2 = Document.parse(source);
    });

    const methods = {
      swap: {
        target: "/root/a1/node()",
        send: (node: Node, arg: Node | string) => node.swap(arg),
        returns: (sendee: Node, _arg: Node) => sendee,
      },
      "children=": {
        target: "/root/a1",
        send: (node: Node, arg: Node | string) => (node.children = arg),
        returns: (_sendee: Node, arg: Node) => arg,
      },
    };
    for (const [method, params] of Object.entries(methods)) {
      describe(`#${method}`, () => {
        describe("passed a Node", () => {
          for (const which of ["current", "another"] as const) {
            describe(`passed a Node in the ${which} document`, () => {
              let otherDoc: Document;
              let otherNode: Node;

              beforeEach(() => {
                otherDoc = which === "current" ? doc : doc2;
                otherNode = otherDoc.atXpath("/root/a2")!;
              });

              it("unlinks the Node from its previous position", () => {
                params.send(doc.atXpath(params.target)!, otherNode);
                const result = otherDoc.atXpath("/root/a2");
                expect(result).toBeNull();
              });

              it("inserts the Node in the proper position", () => {
                params.send(doc.atXpath(params.target)!, otherNode);
                const result = doc.atXpath("/root/a1/a2");
                expect(result).not.toBeNull();
              });

              it("returns the expected value", () => {
                const sendee = doc.atXpath(params.target)!;
                const result = params.send(sendee, otherNode);
                expect(result).toBe(params.returns(sendee, otherNode));
              });
            });
          }
        });

        describe("passed a markup string", () => {
          it("inserts the fragment roots in the proper position", () => {
            params.send(doc.atXpath(params.target)!, fragmentString);
            const result = doc.xpath("/root/a1/node()").map((n) => n.name);
            expect(result).toEqual(["b1", "b2"]);
          });
        });
      });
    }
  });
});
