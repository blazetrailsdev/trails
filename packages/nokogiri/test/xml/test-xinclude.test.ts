import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { File, RuntimeError } from "@blazetrails/ruby-compat";
import { Nokogiri, XML, type Node, type Document } from "../../lib/index.js";
import type { Namespace } from "../../lib/xml/namespace.js";
import type { ParseOptions } from "../../lib/xml/parse-options.js";

const ASSETS_DIR = File.expandPath("vendor/nokogiri/v1.19.7/test/files");
const XML_XINCLUDE_FILE = File.join(ASSETS_DIR, "xinclude.xml");

const fileUrlFor = (path: string) => `file://${path}`;

const xi2001 = "http://www.w3.org/2001/XInclude";
const xi2003 = "http://www.w3.org/2003/XInclude";
const namespaces = { "2001": xi2001, "2003": xi2003 };

const includedFile = File.join(ASSETS_DIR, "to_be_xincluded.xml");
const includedFileUri = fileUrlFor(includedFile);

beforeAll(async () => {
  const { XmlBufferInputProvider, xmlRegisterInputProvider } = Nokogiri.LibXml2!;
  const included = await File.binreadAsync(includedFile);
  xmlRegisterInputProvider(
    new XmlBufferInputProvider({ [includedFile]: included, [includedFileUri]: included }),
  );
});

describe("xinclude processing", () => {
  const includedContent = "this snippet is to be included from xinclude.xml";

  const parseInclude = (namespace: string) =>
    XML.parse(`<root xmlns:xi="${namespace}">
  <xi:include href="${includedFileUri}"/>
</root>
`);

  function runXinclude(
    target: Node,
    { noxincnode = false, safeCopy = true, nowarning = false } = {},
  ): Node {
    return target.doXinclude(undefined, { safeCopy }, (options) => {
      if (noxincnode) options.noxincnode();
      if (nowarning) options.nowarning();
    });
  }

  it("performs XInclude substitution only when requested during parsing", () => {
    const parse = (block: (conf: ParseOptions) => void) =>
      File.open(XML_XINCLUDE_FILE, "r", (fp) => XML(fp, null, null, undefined, block));

    let xmlDoc = parse((conf) => conf.strict().dtdload().noent().nocdata().xinclude());

    expect(xmlDoc).not.toBeNull();
    const included = xmlDoc.atXpath("//included");
    expect(included).not.toBeNull();
    expect(included!.content).toBe(includedContent);

    xmlDoc = parse((conf) => conf.strict().dtdload().noent().nocdata());

    expect(xmlDoc).not.toBeNull();
    expect(xmlDoc.atXpath("//included")).toBeNull();
  });

  it("yields the parse options to a block", () => {
    const nonDefaultOptions = XML.ParseOptions.NOBLANKS | XML.ParseOptions.XINCLUDE;

    parseInclude(xi2001).doXinclude(nonDefaultOptions, {}, (options) => {
      expect(options.toI()).toBe(nonDefaultOptions);
    });
  });

  it("defaults safe_copy to true, protecting wrapped nodes", () => {
    const document = parseInclude(xi2001);
    const wrapped = document.atXpath("//xi:include", { xi: xi2001 })!;
    expect(wrapped.name).toBe("include");

    document.doXinclude(undefined, undefined, (options) => options.noxincnode());

    expect(wrapped.name).toBe("include");
    expect(document.atXpath("//included")).not.toBeNull();
  });

  describe("a bare include", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          for (const safeCopy of [true, false]) {
            it(`substitutes the include${noxincnode ? " with NOXINCNODE" : ""}${safeCopy ? "" : " without safe_copy"}`, () => {
              const document = parseInclude(namespace);
              runXinclude(document, { noxincnode, safeCopy });

              const included = document.atXpath("//included");
              expect(included).not.toBeNull();
              expect(included!.content).toBe(includedContent);
              // eslint-disable-next-line vitest/no-conditional-in-test -- mirrors test_xinclude.rb:93
              if (noxincnode) {
                // eslint-disable-next-line vitest/no-conditional-expect -- mirrors test_xinclude.rb:93
                expect(document.atXpath("//xi:include", { xi: namespace })).toBeNull();
              }
            });
          }
        }
      });
    }
  });

  describe("a wrapped <xi:include> element", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          it(`survives processing${noxincnode ? " with NOXINCNODE" : ""}`, () => {
            const document = parseInclude(namespace);
            const wrapped = document.atXpath("//xi:include", { xi: namespace })!;
            expect(wrapped.name).toBe("include");

            runXinclude(document, { noxincnode });

            expect(wrapped.name).toBe("include");
            expect(document.atXpath("//included")).not.toBeNull();
          });
        }
      });
    }
  });

  describe("a wrapped fallback child", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          it(`survives processing${noxincnode ? " with NOXINCNODE" : ""}`, () => {
            const document = XML.parse(`<root xmlns:xi="${namespace}">
  <xi:include href="${includedFileUri}">
    <xi:fallback><fallback_content/></xi:fallback>
  </xi:include>
</root>
`);
            const wrapped = document.atXpath("//xi:fallback", { xi: namespace })!;
            expect(wrapped.name).toBe("fallback");

            runXinclude(document, { noxincnode });

            expect(wrapped.name).toBe("fallback");
            expect(document.atXpath("//included")).not.toBeNull();
          });
        }
      });
    }
  });

  describe("a wrapped namespace in the subtree", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          it(`survives processing${noxincnode ? " with NOXINCNODE" : ""}`, () => {
            const document = XML.parse(`<root xmlns:xi="${namespace}">
  <xi:include href="${includedFileUri}">
    <xi:fallback xmlns:foo="http://example.com/foo"/>
  </xi:include>
</root>
`);
            const wrapped: Namespace = document.atXpath("//xi:fallback", { xi: namespace })!
              .namespaceDefinitions[0];
            expect(wrapped.prefix).toBe("foo");

            runXinclude(document, { noxincnode });

            expect(wrapped.prefix).toBe("foo");
            expect(wrapped.href).toBe("http://example.com/foo");
          });
        }
      });
    }
  });

  describe("multiple wrapped top-level includes", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          it(`preserves every wrapped include${noxincnode ? " with NOXINCNODE" : ""}`, () => {
            const document = XML.parse(`<root xmlns:xi="${namespace}">
  <xi:include href="${includedFileUri}"/>
  <xi:include href="${includedFileUri}"/>
</root>
`);
            const wrapped = document.xpath("//xi:include", { xi: namespace }).toA();
            expect(wrapped.length).toBe(2);
            for (const includeNode of wrapped) expect(includeNode.name).toBe("include");

            runXinclude(document, { noxincnode });

            for (const includeNode of wrapped) expect(includeNode.name).toBe("include");
            expect(document.xpath("//included").length).toBe(2);
          });
        }
      });
    }
  });

  describe("do_xinclude called on the include node itself", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        for (const noxincnode of [true, false]) {
          it(`survives processing${noxincnode ? " with NOXINCNODE" : ""}`, () => {
            const document = parseInclude(namespace);
            const wrapped = document.atXpath("//xi:include", { xi: namespace })!;
            expect(wrapped.parent).not.toBeNull();
            expect(wrapped.name).toBe("include");

            runXinclude(wrapped, { noxincnode });

            expect(wrapped.name).toBe("include");
            expect(document.atXpath("//included")).not.toBeNull();
          });
        }
      });
    }
  });

  describe("a nested include inside a fallback", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        const source = `<root xmlns:xi="${namespace}">
  <xi:include href="${includedFileUri}">
    <xi:fallback>
      <xi:include href="nonexistent.xml"/>
    </xi:fallback>
  </xi:include>
</root>
`;

        it("does not process the nested include", () => {
          const document = XML.parse(source);
          expect(() => runXinclude(document)).not.toThrow();

          expect(document.atXpath("//included")).not.toBeNull();
        });

        it("does not process the nested include when parsed with XINCLUDE (safe_copy: false)", () => {
          let parsed: Document | null = null;

          expect(() => {
            parsed = XML.parse(source, null, null, undefined, (options) => options.xinclude());
          }).not.toThrow();

          expect(parsed!.atXpath("//included")).not.toBeNull();
        });
      });
    }
  });

  describe("an ancestor namespace used inside a fallback", () => {
    for (const [label, namespace] of Object.entries(namespaces)) {
      describe(`in the ${label} namespace`, () => {
        it("reconciles the ancestor namespace in the copied subtree", () => {
          const document =
            XML.parse(`<root xmlns:xi="${namespace}" xmlns:foo="http://example.com/foo">
  <xi:include href="nonexistent.xml">
    <xi:fallback><foo:content/></xi:fallback>
  </xi:include>
</root>
`);
          runXinclude(document, { nowarning: true });

          const content = document.atXpath("//foo:content", { foo: "http://example.com/foo" });
          expect(content).not.toBeNull();
          expect(content!.namespace!.href).toBe("http://example.com/foo");
        });
      });
    }
  });

  describe("an unlinked <xi:include> node", () => {
    for (const safeCopy of [true, false]) {
      it(`raises because there is no parent to receive the content${safeCopy ? "" : " with safe_copy false"}`, () => {
        const orphan = parseInclude(xi2001).atXpath("//xi:include", { xi: xi2001 })!.unlink();
        expect(() => orphan.doXinclude(undefined, { safeCopy })).toThrow(RuntimeError);
      });
    }
  });

  describe("an <xi:include> inside an unlinked subtree", () => {
    let container: Node;

    beforeEach(() => {
      container = XML.parse(
        `<root xmlns:xi="${xi2001}">
  <container>
    <xi:include href="${includedFileUri}"/>
  </container>
</root>
`,
      )
        .atXpath("//container")!
        .unlink();
    });

    it("processes when called on the unlinked container", () => {
      container.doXinclude();

      expect(container.atXpath(".//included")).not.toBeNull();
    });

    it("processes when called on the include whose ancestor is unlinked", () => {
      const includeNode = container.atXpath("./xi:include", { xi: xi2001 })!;

      includeNode.doXinclude();

      expect(container.atXpath(".//included")).not.toBeNull();
    });
  });
});

describe("Node#do_xinclude on any backend", () => {
  let document: Document;

  beforeEach(() => {
    document = XML.parse(`<root xmlns:xi="http://www.w3.org/2001/XInclude">
  <xi:include href="${includedFileUri}"/>
</root>
`);
  });

  it("is callable on a document and returns self", () => {
    expect(document.doXinclude()).toBe(document);
  });

  it("is callable on a node and returns self", () => {
    const node = document.root!;

    expect(node.doXinclude()).toBe(node);
  });
});
