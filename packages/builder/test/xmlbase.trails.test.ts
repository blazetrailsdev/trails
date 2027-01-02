import { htmlSafe } from "@blazetrails/activesupport";
import { ArgumentError, TypeError } from "@blazetrails/ruby-compat";
import { describe, expect, it } from "vitest";
import { XmlMarkup } from "../lib/xmlmarkup.js";
import { XmlBase } from "../lib/xmlbase.js";

describe("prototype-chain method_missing", () => {
  it("a subclass with a #private field still answers the dynamic names", () => {
    class Sub extends XmlMarkup {
      #secret = 1;
      secret(): number {
        return this.#secret;
      }
    }
    const target = {
      out: "",
      append(text: string) {
        this.out += text;
        return this;
      },
    };
    const sub = new Sub({ target }) as Sub & Record<string, (...args: unknown[]) => unknown>;
    expect(sub.secret()).toBe(1);
    expect(Object.getPrototypeOf(sub)).toBe(Sub.prototype);
    sub.hello("world");
    expect(target.out).toBe("<hello>world</hello>");
    expect(sub instanceof XmlBase).toBe(true);
  });
});

describe("text that starts with a colon is a String", () => {
  const S = Symbol.for;
  const cases: [string, (xml: XmlMarkup) => unknown, string][] = [
    ["a text argument", (xml) => xml.title(":hi there"), "<title>:hi there</title>"],
    ["an emoticon", (xml) => xml.title(":)"), "<title>:)</title>"],
    [
      "markup in a text argument",
      (xml) => xml.title(":x><script>alert(1)</script><y"),
      "<title>:x&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;y</title>",
    ],
    [
      "markup in an attribute value",
      (xml) => xml.title("hi", { id: ':x" onload="y' }),
      '<title id=":x&quot; onload=&quot;y">hi</title>',
    ],
    [
      "a text argument with attributes",
      (xml) => xml.title(":hi", { a: 1 }),
      '<title a="1">:hi</title>',
    ],
    ["a second text argument", (xml) => xml.title("a", ":b"), "<title>a:b</title>"],
    [
      "a text argument after a namespace",
      (xml) => xml.title(S("a"), ":b"),
      "<title:a>:b</title:a>",
    ],
    ["a text argument to tagBang", (xml) => xml.tagBang("a", ":b"), "<a>:b</a>"],
    ["a tag name given to tagBang", (xml) => xml.tagBang(":a", "x"), "<:a>x</:a>"],
    ["an argument of declareBang", (xml) => xml.declareBang(S("a"), ":b", S("c")), '<!a ":b" c>'],
    ["the first argument of declareBang", (xml) => xml.declareBang(":a"), "<!:a>"],
    ["a comment", (xml) => xml.commentBang(":a"), "<!-- :a -->"],
    ["textBang", (xml) => xml.textBang(":a"), ":a"],
    ["append", (xml) => xml.append(":a"), ":a"],
    ["cdataBang", (xml) => xml.cdataBang(":a"), "<![CDATA[:a]]>"],
  ];

  it.each(cases)("%s", (_name, build, expected) => {
    const xml = new XmlMarkup();
    build(xml);
    expect(xml.targetBang()).toBe(expected);
  });

  it("a text argument cannot be mixed with a block", () => {
    const xml = new XmlMarkup();
    expect(() => xml.title(":a", () => xml.b())).toThrow(ArgumentError);
  });
});

describe("a Ruby Symbol is a JS symbol", () => {
  const S = Symbol.for;
  const cases: [string, (xml: XmlMarkup) => unknown, string][] = [
    ["a namespace", (xml) => xml.SOAP(S("Envelope")), "<SOAP:Envelope/>"],
    ["a tag name and a namespace", (xml) => xml.tagBang(S("a"), S("b")), "<a:b/>"],
    ["an attribute value is not escaped", (xml) => xml.a({ t: S("<b>") }), '<a t="<b>"/>'],
    ["a later argument is text", (xml) => xml.title("a", S("b")), "<title>ab</title>"],
  ];

  it.each(cases)("%s", (_name, build, expected) => {
    const xml = new XmlMarkup();
    build(xml);
    expect(xml.targetBang()).toBe(expected);
  });

  it("declareBang quotes a SafeBuffer", () => {
    const xml = new XmlMarkup();
    xml.declareBang(S("a"), htmlSafe("x"));
    expect(xml.targetBang()).toBe('<!a "x">');
  });

  it("a comment appends an Integer as a code point", () => {
    const xml = new XmlMarkup();
    xml.commentBang(65);
    expect(xml.targetBang()).toBe("<!-- A -->");
  });

  it("a nested builder passes a comment on to its own String target", () => {
    const xml = new XmlMarkup();
    new XmlMarkup({ target: xml }).commentBang(65);
    expect(xml.targetBang()).toBe("<!-- A -->");
  });

  it("a comment raises on a String target", () => {
    expect(() => new XmlMarkup().commentBang(S("a"))).toThrow(
      new TypeError("no implicit conversion of Symbol into String"),
    );
  });
});

describe("method_missing for a name that starts with a colon", () => {
  it("keeps the colon in the tag", () => {
    const xml = new XmlMarkup() as XmlMarkup & Record<string, (...args: unknown[]) => unknown>;
    xml[":hi"]("there");
    expect(xml.targetBang()).toBe("<:hi>there</:hi>");
  });
});
