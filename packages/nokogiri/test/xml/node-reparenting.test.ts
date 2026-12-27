import { describe, it, expect, beforeEach } from "vitest";

import { ArgumentError } from "@blazetrails/ruby-compat";
import { Document } from "../../lib/xml/document.js";
import { DocumentFragment } from "../../lib/xml/document-fragment.js";
import type { Node } from "../../lib/xml/node.js";
import type { NodeSet } from "../../lib/xml/node-set.js";

type Arg = Node | NodeSet | DocumentFragment | string;

describe("Nokogiri::XML::TestNodeReparenting", () => {
  describe("standard node reparenting behavior", () => {
    const source = "<root><a1>First node</a1><a2>Second node</a2><a3>Third <bx />node</a3></root>";
    let doc: Document;
    let doc2: Document;
    const fragmentString = "<b1>foo</b1><b2>bar</b2>";
    let fragment: DocumentFragment;
    let nodeSet: NodeSet;

    beforeEach(() => {
      doc = Document.parse(source);
      doc2 = Document.parse(source);
      fragment = DocumentFragment.parse(fragmentString);
      nodeSet = Document.parse("<root><b1>foo</b1><b2>bar</b2></root>").xpath("/root/node()");
    });

    const methods = {
      swap: {
        target: "/root/a1/node()",
        send: (node: Node, arg: Arg) => node.swap(arg),
        returns: (sendee: Node, _arg: Arg) => sendee,
      },
      "children=": {
        target: "/root/a1",
        send: (node: Node, arg: Arg) => (node.children = arg),
        returns: (_sendee: Node, arg: Arg) => arg,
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

          it("returns the expected value", () => {
            const sendee = doc.atXpath(params.target)!;
            const result = params.send(sendee, fragmentString);
            expect(result).toBe(params.returns(sendee, fragmentString));
          });
        });

        describe("passed a fragment", () => {
          it("inserts the fragment roots in the proper position", () => {
            params.send(doc.atXpath(params.target)!, fragment);
            const result = doc.xpath("/root/a1/node()").map((n) => n.name);
            expect(result).toEqual(["b1", "b2"]);
          });
        });

        describe("passed a document", () => {
          it("raises an exception", () => {
            expect(() => params.send(doc.atXpath("/root/a1")!, doc2)).toThrow(ArgumentError);
          });
        });

        describe("passed a non-Node", () => {
          it("raises an exception", () => {
            expect(() => params.send(doc.atXpath("/root/a1")!, 42 as never)).toThrow(ArgumentError);
          });
        });

        describe("passed a NodeSet", () => {
          it("inserts each member of the NodeSet in the proper order", () => {
            params.send(doc.atXpath(params.target)!, nodeSet);
            const result = doc.xpath("/root/a1/node()").map((n) => n.name);
            expect(result).toEqual(["b1", "b2"]);
          });
        });
      });
    }
  });
});
