import { beforeEach, describe, expect, it } from "vitest";
import { Nokogiri, XML, type Node } from "@blazetrails/nokogiri";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { Set } from "@blazetrails/ruby-compat/set";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { URI } from "@blazetrails/ruby-compat/uri/common";
import { Sanitize } from "@blazetrails/sanitize";

await Nokogiri.loadPath["nokogiri/extension"]();

type Env = {
  config: Record<string, unknown>;
  isAllowlisted: boolean;
  isWhitelisted: boolean;
  node: Node;
  nodeAllowlist: Set<Node>;
  nodeName: string;
  nodeWhitelist: Set<Node>;
};

describe("Transformers", () => {
  function fragmentWithoutHanging(html: string, config: Record<string, unknown>) {
    let calls = 0;

    const countCalls = (_env: Env) => {
      calls += 1;
      if (calls > 1_000) {
        expect.unreachable("Sanitize is probably stuck in an infinite loop");
      }
    };

    return Sanitize.fragment(html, {
      ...config,
      transformers: [countCalls, ...[config.transformers].flat()],
    });
  }

  it("should receive a complete env Hash as input", () => {
    Sanitize.fragment("<SPAN>foo</SPAN>", {
      foo: ":bar",
      transformers: (env: Env) => {
        if (!env.node.isElement()) return;

        expect(env.config.foo).toBe(":bar");
        expect(env.isAllowlisted).toBe(false);
        expect(env.isWhitelisted).toBe(env.isAllowlisted);
        expect(env.node).toBeInstanceOf(XML.Node);
        expect(env.nodeName).toBe("span");
        expect(env.nodeAllowlist).toBeInstanceOf(Set);
        expect(env.nodeAllowlist).toBeEmpty();
        expect(env.nodeWhitelist).toEqual(env.nodeAllowlist);
      },
    });
  });

  it("should traverse all node types, including the fragment itself", () => {
    const nodes: string[] = [];

    Sanitize.fragment("<div>foo</div><!--bar--><script>cdata!</script>", {
      transformers: (env: Env) => {
        nodes.push(env.nodeName);
      },
    });

    expect(nodes).toEqual([
      "#document-fragment",
      "div",
      "text",
      "text",
      "text",
      "comment",
      "script",
    ]);
  });

  it("should not traverse the contents of an element whose contents are removed", () => {
    const nodes: string[] = [];

    Sanitize.fragment("<b><i>foo</i></b><span>bar</span>", {
      elements: ["span"],
      removeContents: ["b"],
      transformers: (env: Env) => {
        nodes.push(env.nodeName);
      },
    });

    expect(nodes).toEqual(["#document-fragment", "b", "span", "text"]);
  });

  it("should sanitize the contents of a node that was removed by a transformer", () => {
    const removed: Node[] = [];

    Sanitize.fragment("<p>body</p><aside><b>note</b><img src=x onerror=alert(1)></aside>", {
      elements: ["aside", "b", "p"],
      transformers: (env: Env) => {
        if (env.nodeName === "aside") {
          removed.push(env.node);
          env.node.unlink();
        }
      },
    });

    expect(removed.map((node) => node.toHtml())).toEqual(["<aside><b>note</b></aside>"]);
  });

  it("should sanitize the contents of a removed element whose previous sibling was moved after it by a transformer", () => {
    const transformer = (env: Env) => {
      const node = env.node;
      if (node.name === "div" && node.previousSibling?.name === "p") {
        node.addNextSibling(node.previousSibling);
      }
    };

    expect(
      Sanitize.fragment(
        '<p>a</p><div><b onclick="alert(1)">x</b><script>alert(1)</script></div><i>y</i>',
        Sanitize.Config.merge(Sanitize.Config.BASIC, { transformers: transformer }),
      ),
    ).toBe(" <b>x</b> <p>a</p><i>y</i>");
  });

  it("should sanitize the siblings of a removed element that a transformer moved past them", () => {
    const transformer = (env: Env) => {
      const node = env.node;
      if (node.name === "x" && node.nextSibling) node.parent!.addChild(node);
    };

    expect(
      Sanitize.fragment(
        '<div><x>k</x><img src="x" onerror="alert(1)"><b onclick="alert(2)">b</b></div>',
        {
          elements: ["b", "div", "img"],
          attributes: { img: ["src"] },
          transformers: transformer,
        },
      ),
    ).toBe('<div><img src="x"><b>b</b>k</div>');
  });

  it("should sanitize the contents and siblings of a removed element whose previous sibling was moved to a different parent by a transformer", () => {
    const transformer = (env: Env) => {
      const node = env.node;
      if (node.name === "x" && node.previousSibling?.name === "b") {
        node.parent!.nextSibling!.prependChild(node.previousSibling);
      }
    };

    expect(
      fragmentWithoutHanging(
        '<div><b>k</b><x><img src="x" onerror="alert(1)"></x><i onclick="alert(2)">z</i></div><p><u>q</u></p>',
        {
          elements: ["b", "div", "i", "img", "p", "u"],
          attributes: { img: ["src"] },
          transformers: transformer,
        },
      ),
    ).toBe('<div><img src="x"><i>z</i></div><p><b>k</b><u>q</u></p>');
  });

  it("should sanitize the siblings of an element that a transformer unlinked after moving its previous sibling to a different parent", () => {
    const transformer = (env: Env) => {
      const node = env.node;

      if (node.name === "x") {
        if (node.previousSibling?.name === "b") {
          node.parent!.nextSibling!.prependChild(node.previousSibling);
        }
        node.unlink();
      }
    };

    expect(
      fragmentWithoutHanging(
        '<div><b>k</b><x>x</x><i onclick="alert(1)">z</i></div><p><u>q</u></p>',
        {
          elements: ["b", "div", "i", "p", "u"],
          transformers: transformer,
        },
      ),
    ).toBe("<div><i>z</i></div><p><b>k</b><u>q</u></p>");
  });

  it("should sanitize the contents of a removed element that was moved to a different parent by a transformer", () => {
    const transformer = (env: Env) => {
      const node = env.node;
      const previousSibling = node.previousSibling;
      if (node.name === "x" && previousSibling?.name === "div") previousSibling.append(node);
    };

    expect(
      Sanitize.fragment('<div>a</div><x><img src="x" onerror="alert(1)"></x><i>z</i>', {
        elements: ["div", "i", "img"],
        attributes: { img: ["src"] },
        transformers: transformer,
      }),
    ).toBe('<div>a<img src="x"></div><i>z</i>');
  });

  it("should not loop forever when a transformer adds an element to text in a removed text content element", () => {
    const linkify = (env: Env) => {
      const node = env.node;
      if (!node.isText()) return;
      if ([...node.ancestors()].some((a) => a.name === "a")) return;

      const url = /https?:\/\/\S+/.exec(node.text()!)?.[0];
      if (url === undefined) return;

      const [before, after] = stringSplit(node.text()!, url, 2);
      const link = new XML.Node("a", node.document);
      link.set("href", url);
      link.content = url;
      node.content = before;
      node.addNextSibling(link);
      link.addNextSibling(new XML.Text(after, node.document));
    };

    let config: Record<string, unknown> = {
      elements: ["a"],
      attributes: { a: ["href"] },
      removeContents: ["script", "style", "textarea"],
      transformers: linkify,
    };

    expect(fragmentWithoutHanging("<style>https://example.com</style>", config)).toBe("");
    expect(fragmentWithoutHanging("<script>https://example.com</script>", config)).toBe("");
    expect(fragmentWithoutHanging("<textarea>https://example.com</textarea>", config)).toBe("");

    expect(fragmentWithoutHanging("<p>https://example.com</p>", config)).toBe(
      ' <a href="https://example.com">https://example.com</a> ',
    );

    config = { ...config, elements: ["a", "noscript", "style"], removeContents: false };

    expect(fragmentWithoutHanging("<noscript>https://example.com</noscript>", config)).toBe("");
    expect(fragmentWithoutHanging("<style>https://example.com</style>", config)).toBe("");
  });

  it("should perform top-down traversal", () => {
    const nodes: string[] = [];

    Sanitize.fragment("<div><span><strong>foo</strong></span><b></b></div><p>bar</p>", {
      transformers: (env: Env) => {
        if (env.node.isElement()) nodes.push(env.nodeName);
      },
    });

    expect(nodes).toEqual(["div", "span", "strong", "b", "p"]);
  });

  it("should allowlist nodes in the node allowlist", () => {
    expect(
      Sanitize.fragment('<div class="foo">foo</div><span>bar</span>', {
        transformers: [
          (env: Env) => {
            if (env.nodeName === "div") return { nodeAllowlist: [env.node] };
          },

          (env: Env) => {
            /* eslint-disable vitest/no-conditional-expect -- test_transformers.rb:202-204 asserts under `if` / `unless` */
            if (!(env.nodeName === "div")) expect(env.isAllowlisted).toBe(false);
            if (env.nodeName === "div") expect(env.isAllowlisted).toBe(true);
            if (env.nodeName === "div") expect([...env.nodeAllowlist]).toContain(env.node);
            /* eslint-enable vitest/no-conditional-expect */
            expect(env.isWhitelisted).toBe(env.isAllowlisted);
            expect(env.nodeWhitelist).toEqual(env.nodeAllowlist);
          },
        ],
      }),
    ).toBe('<div class="foo">foo</div>bar');
  });

  it("should clear the node allowlist after each fragment", () => {
    let called = false;

    Sanitize.fragment("<div>foo</div>", {
      transformers: (env: Env) => ({ nodeAllowlist: [env.node] }),
    });

    Sanitize.fragment("<div>foo</div>", {
      transformers: (env: Env) => {
        called = true;
        expect(env.isAllowlisted).toBe(false);
        expect(env.isWhitelisted).toBe(env.isAllowlisted);
        expect(env.nodeAllowlist).toBeEmpty();
        expect(env.nodeWhitelist).toEqual(env.nodeAllowlist);
      },
    });

    expect(called).toBe(true);
  });

  it("should accept a method transformer", () => {
    const self = { transformer(_env: Env) {} };
    expect(
      Sanitize.fragment("<div>foo</div>", { transformers: rbObjMethod(self, "transformer") }),
    ).toBe(" foo ");
  });

  describe("Image allowlist transformer", () => {
    const imageAllowlistTransformer = (env: Env) => {
      if (!(env.nodeName === "img")) return;

      const node = env.node;
      const imageUri = URI.parse(node.get("src")!);

      if (!(imageUri.host === "example.com")) {
        if (!(imageUri.host === null && imageUri.isRelative())) {
          node.unlink();
        }
      }
    };

    let s: Sanitize;
    beforeEach(() => {
      s = new Sanitize(
        Sanitize.Config.merge(Sanitize.Config.RELAXED, {
          transformers: imageAllowlistTransformer,
        }),
      );
    });

    it("should allow images with relative URLs", () => {
      const input = '<img src="/foo/bar.jpg">';
      expect(s.fragment(input)).toBe(input);
    });

    it("should allow images at the example.com domain", () => {
      let input = '<img src="http://example.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe(input);

      input = '<img src="https://example.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe(input);

      input = '<img src="//example.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe(input);
    });

    it("should not allow images at other domains", () => {
      let input = '<img src="http://evil.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe("");

      input = '<img src="https://evil.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe("");

      input = '<img src="//evil.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe("");

      input = '<img src="http://subdomain.example.com/foo/bar.jpg">';
      expect(s.fragment(input)).toBe("");
    });
  });

  describe("YouTube transformer", () => {
    const youtubeTransformer = (env: Env) => {
      const node = env.node;
      const nodeName = env.nodeName;

      if (env.isAllowlisted || !node.isElement()) return;

      if (!(nodeName === "iframe")) return;

      if (!/^(?:https?:)?\/\/(?:www\.)?youtube(?:-nocookie)?\.com\//.exec(node.get("src") ?? "")) {
        return;
      }

      Sanitize.nodeBang(node, {
        elements: ["iframe"],

        attributes: {
          iframe: ["allowfullscreen", "frameborder", "height", "src", "width"],
        },
      });

      return { nodeAllowlist: [node] };
    };

    it("should allow HTTP YouTube video embeds", () => {
      const input =
        '<iframe width="420" height="315" src="http://www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen bogus="bogus"><script>alert()</script></iframe>';

      expect(Sanitize.fragment(input, { transformers: youtubeTransformer })).toBe(
        '<iframe width="420" height="315" src="http://www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen=""></iframe>',
      );
    });

    it("should allow HTTPS YouTube video embeds", () => {
      const input =
        '<iframe width="420" height="315" src="https://www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen bogus="bogus"><script>alert()</script></iframe>';

      expect(Sanitize.fragment(input, { transformers: youtubeTransformer })).toBe(
        '<iframe width="420" height="315" src="https://www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen=""></iframe>',
      );
    });

    it("should allow protocol-relative YouTube video embeds", () => {
      const input =
        '<iframe width="420" height="315" src="//www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen bogus="bogus"><script>alert()</script></iframe>';

      expect(Sanitize.fragment(input, { transformers: youtubeTransformer })).toBe(
        '<iframe width="420" height="315" src="//www.youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen=""></iframe>',
      );
    });

    it("should allow privacy-enhanced YouTube video embeds", () => {
      const input =
        '<iframe width="420" height="315" src="https://www.youtube-nocookie.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen bogus="bogus"><script>alert()</script></iframe>';

      expect(Sanitize.fragment(input, { transformers: youtubeTransformer })).toBe(
        '<iframe width="420" height="315" src="https://www.youtube-nocookie.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen=""></iframe>',
      );
    });

    it("should not allow non-YouTube video embeds", () => {
      const input =
        '<iframe width="420" height="315" src="http://www.fake-youtube.com/embed/QH2-TGUlwu4" frameborder="0" allowfullscreen></iframe>';

      expect(Sanitize.fragment(input, { transformers: youtubeTransformer })).toBe("");
    });
  });

  describe("DOM modification transformer", () => {
    const bToStrongTagTransformer = (env: Env) => {
      const node = env.node;
      const nodeName = env.nodeName;

      if (nodeName === "b") {
        node.name = "strong";
      }
    };

    it("should allow the <b> tag to be changed to a <strong> tag", () => {
      const input = "<b>text</b>";

      expect(
        Sanitize.fragment(input, { elements: ["strong"], transformers: bToStrongTagTransformer }),
      ).toBe("<strong>text</strong>");
    });
  });

  describe("Linkify transformer", () => {
    const linkableParents = new Set<string | null | undefined>(["#document-fragment", "b", "p"]);

    const linkifyTransformer = (env: Env) => {
      const node = env.node;
      if (!node.isText()) return;
      if (!(env.config.elements as Set<string>).has("a")) return;
      if (!linkableParents.has(node.parent?.name)) return;
      if ([...node.ancestors()].some((a) => a.name === "a")) return;

      const url = /https?:\/\/\S+/.exec(node.text()!)?.[0];
      if (url === undefined) return;

      const [before, after] = stringSplit(node.text()!, url, 2);
      const link = new XML.Node("a", node.document);
      link.set("href", url);
      link.content = url;
      node.content = before;
      node.addNextSibling(link);
      link.addNextSibling(new XML.Text(after, node.document));
    };

    const config = {
      elements: ["a", "b", "p"],
      attributes: { a: ["href"] },
      transformers: linkifyTransformer,
    };

    it("should turn URLs into links", () => {
      expect(
        fragmentWithoutHanging("see https://example.com/ and <b>http://example.net/</b>", config),
      ).toBe(
        'see <a href="https://example.com/">https://example.com/</a> and <b><a href="http://example.net/">http://example.net/</a></b>',
      );

      expect(
        fragmentWithoutHanging("<p>https://example.com/ https://example.net/</p>", config),
      ).toBe(
        '<p><a href="https://example.com/">https://example.com/</a> <a href="https://example.net/">https://example.net/</a></p>',
      );

      expect(fragmentWithoutHanging("<span>https://example.com/</span>", config)).toBe(
        '<a href="https://example.com/">https://example.com/</a>',
      );
    });

    it("should not link URLs that are already inside links", () => {
      const input = '<a href="https://example.com/"><b>https://example.com/</b></a>';
      expect(fragmentWithoutHanging(input, config)).toBe(input);
    });

    it("should not link URLs where links aren't allowed", () => {
      const relaxedConfig = Sanitize.Config.merge(Sanitize.Config.RELAXED, {
        elements: [...Sanitize.Config.RELAXED.elements, "option", "select", "textarea"],
        transformers: linkifyTransformer,
      });

      [
        "<select><option>https://example.com/</option></select>",
        "<style>a{background:url(https://example.com/x.png)}</style>",
        "<textarea>https://example.com/</textarea>",
        "<title>https://example.com/</title>",
      ].forEach((input) => {
        expect(fragmentWithoutHanging(input, relaxedConfig)).toBe(input);
      });

      expect(
        fragmentWithoutHanging("<p>https://example.com/</p>", { ...config, elements: ["b", "p"] }),
      ).toBe("<p>https://example.com/</p>");
    });
  });
});
