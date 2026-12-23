import { resolve } from "node:path";
import { argv } from "node:process";

const TEXT = "<div>worker merge database merge browser roadmap ticket bot deploy migration</div>";
const RICH =
  "<div>see <strong>this</strong> <a href='https://example.com/a'>link</a> now</div>" +
  "<p>one &amp; two</p><ul><li>a</li><li>b <em>c</em></li></ul><blockquote>quoted</blockquote>";

async function load(checkout: string): Promise<Record<string, () => unknown>> {
  const { CSS, HTML5, Nokogiri, XML } = await import(
    resolve(checkout, "packages/nokogiri/dist/index.js")
  );
  await Nokogiri.loadPath["nokogiri/extension"]();
  const [text, decorated] = [TEXT, TEXT].map((html) => HTML5.fragment(html));
  decorated.document.decorators(XML.Node).push({ scrubBang: () => null });
  decorated.document.decorators(XML.NodeSet).push({ scrubBang: () => null });
  decorated.document.decorate(decorated);
  const rich = HTML5.fragment(RICH);
  const visitor = new CSS.XPathVisitor({
    builtins: "optimal",
    doctype: "html5",
    prefix: ".//",
    namespaces: {},
  });
  const selector = "action-text-attachment";
  const nots = Array.from({ length: 40 }, (_, i) => `:not(${i < 39 ? `tag${i}` : "div"})`).join("");
  return {
    "HTML5.fragment (text)": () => HTML5.fragment(TEXT),
    "HTML5.fragment (rich)": () => HTML5.fragment(RICH),
    "HTML5.fragment (rich, maxErrors 10)": () => HTML5.fragment(RICH, null, { maxErrors: 10 }),
    "DocumentFragment#dup (text)": () => text.dup(),
    "DocumentFragment#dup (text, decorated)": () => decorated.dup(),
    "Document#decorate (new NodeSet)": () => new XML.NodeSet(decorated.document),
    "SelectorCache.get(key)": () =>
      CSS.SelectorCache.get(CSS.SelectorCache.key({ selector, visitor })),
    "XPathContext.new": () => new XML.XPathContext(text),
    "DocumentFragment#css (text)": () => text.css(selector),
    "DocumentFragment#css (rich)": () => rich.css(selector),
    "DocumentFragment#css (text, 40 :not)": () => text.css(nots),
    "DocumentFragment#xpath (rich)": () => rich.xpath(".//text()[not(ancestor::a)]"),
    "DocumentFragment#to_html (text)": () => text.toHtml(),
  };
}

function time(fn: () => unknown, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) fn();
  return ((performance.now() - t) * 1e6) / calls;
}

const quantile = (values: number[], q: number): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];

const builds = await Promise.all([argv[2] ?? ".", "."].map(load));
console.log("p10 ns per call, old then new, then median old/new");
for (const name of Object.keys(builds[0])) {
  const fns = builds.map((cases) => cases[name]);
  const start = performance.now();
  while (performance.now() - start < 1500) for (const fn of fns) time(fn, 100);
  const calls = Math.max(5, Math.round(2e6 / time(fns[0], 200)));
  const slices: number[][] = [[], []];
  for (let slice = 0; slice < 300; slice++) {
    for (const side of slice % 2 ? [1, 0] : [0, 1]) slices[side].push(time(fns[side], calls));
  }
  const cells = slices.map((side) => quantile(side, 0.1).toFixed(0).padStart(8));
  const ratios = slices[0].map((old, i) => old / slices[1][i]);
  const ratio = quantile(ratios, 0.5).toFixed(2);
  console.log(`${name.padEnd(40)}${cells.join("")}${ratio.padStart(8)}x`);
}
