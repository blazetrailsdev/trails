import { describe, expect, it } from "vitest";
import { Nokogiri, XML } from "../../lib/index.js";

describe("xinclude processing (trails)", () => {
  it("keeps a wrapped <xi:include> valid, unlinked from the document it was replaced in", () => {
    const { XmlBufferInputProvider, xmlRegisterInputProvider } = Nokogiri.LibXml2!;
    xmlRegisterInputProvider(
      new XmlBufferInputProvider({
        "trails-xinclude.xml": new TextEncoder().encode("<included/>"),
      }),
    );
    const xi = "http://www.w3.org/2001/XInclude";
    const document = XML.parse(
      `<root xmlns:xi="${xi}"><xi:include href="trails-xinclude.xml"/></root>`,
    );
    const wrapped = document.atXpath("//xi:include", { xi })!;

    document.doXinclude(undefined, {}, (options) => options.noxincnode());
    for (let i = 0; i < 200; i++) document.createElement(`churn${i}`, { href: `other${i}` });

    expect(document.root!.children.toA().map((node) => node.name)).toEqual(["included"]);
    expect(wrapped.parent).toBeNull();
    expect(wrapped.name).toBe("include");
    expect(wrapped.get("href")).toBe("trails-xinclude.xml");
  });
});
