import { beforeEach, describe, expect, it } from "vitest";
import { HTML5, Nokogiri, XML, type Node } from "@blazetrails/nokogiri";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

describe("Sanitize::Transformers::CleanProcessingInstruction", () => {
  let frag: InstanceType<typeof HTML5.DocumentFragment>;
  let pi: InstanceType<typeof XML.ProcessingInstruction>;

  beforeEach(() => {
    frag = HTML5.fragment("<b>foo</b>");
    pi = new XML.ProcessingInstruction(frag.document, "x", "><img src=x onerror=alert(1)>");
    frag.atCss("b")!.append(pi);
  });

  it("should remove processing instructions", () => {
    Sanitize.nodeBang(frag, Sanitize.Config.RESTRICTED);
    expect(frag.toHtml()).toBe("<b>foo</b>");
  });

  it("should remove processing instructions even if they're allowlisted", () => {
    Sanitize.nodeBang(
      frag,
      Sanitize.Config.merge(Sanitize.Config.RESTRICTED, {
        transformers: (env: { node: Node }) =>
          env.node.isProcessingInstruction() ? { nodeAllowlist: [env.node] } : null,
      }),
    );

    expect(frag.toHtml()).toBe("<b>foo</b>");
  });

  it("should empty a processing instruction that doesn't have a parent", () => {
    pi.unlink();
    Sanitize.nodeBang(pi, Sanitize.Config.RESTRICTED);

    expect(pi.content).toBe("");
  });
});
