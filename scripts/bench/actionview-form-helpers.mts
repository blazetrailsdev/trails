import { resolve } from "node:path";
import { argv, memoryUsage } from "node:process";

const WARMUP_MS = 500;
const SLICES = 1_200;
const SLICE_NS = 1e6;
const ALLOC_RUNS = 21;
const ALLOC_CALLS = 200;

type Fn = () => unknown;
let sink: unknown;

async function load(checkout: string): Promise<[name: string, fn: Fn][]> {
  const dist = (path: string) => import(resolve(checkout, "packages", path));
  const { FormBuilder } = await dist("actionview/dist/helpers/form-helper.js");
  const { safeJoin } = await dist("actionview/dist/helpers/output-safety-helper.js");
  const { TagBuilder } = await dist("actionview/dist/helpers/tag-helper.js");
  const { Model } = await dist("activemodel/dist/index.js");
  const { unwrappedHtmlEscape } = await dist("activesupport/dist/core-ext/tse/util.js");
  const { humanize } = await dist("activesupport/dist/inflector.js");
  const { Fallbacks, Simple, backend } = await dist("i18n/dist/index.js");
  const { interpolate } = await dist("i18n/dist/interpolate/ruby.js");
  const { except } = await dist("ruby-compat/dist/hash.js");
  const { include } = await dist("ruby-compat/dist/include.js");

  class Boost extends Model {
    static lookupAncestors(): unknown[] {
      return [this];
    }
  }
  include(Simple, Fallbacks);
  backend().storeTranslations("en", { number: { format: { separator: "." } } });

  const builder = new FormBuilder("boost", new Boost(), {}, {});
  const tagBuilder = new TagBuilder({ safeJoin });
  const { modelName } = Boost as unknown as { modelName: { human(): string } };
  const form = {
    class: "button_to",
    action: "/messages/1/boosts",
    "accept-charset": "UTF-8",
    method: "post",
    data: { turboFrame: "boosting_message_1", action: "popup#close" },
  };
  const hidden = { type: "hidden", name: "boost[content]", id: "boost_content", value: "👍" };
  const button = {
    name: "button",
    type: "submit",
    title: "Thumbs up",
    class: "btn message__action-btn",
    data: { emoji: "👍" },
  };
  const options = { scope: ["activemodel", "models"], count: 1, default: [] };

  return [
    ["FormBuilder#submitDefaultValue, no translation", () => builder.submitDefaultValue()],
    ["Name#human, no translation", () => modelName.human()],
    ["tagOptions, <form>", () => tagBuilder.tagOptions(form)],
    ["tagOptions, hidden <input>", () => tagBuilder.tagOptions(hidden)],
    ["tagOptions, <button>", () => tagBuilder.tagOptions(button)],
    ["tagOption", () => tagBuilder.tagOption("action", form.action, true)],
    ["prefixTagOption", () => tagBuilder.prefixTagOption("data", "action", "popup#close", true)],
    ["unwrappedHtmlEscape, nothing to escape", () => unwrappedHtmlEscape(form.action)],
    ["humanize", () => humanize("boost_message")],
    ["interpolate", () => interpolate("Create Boost", { model: "Boost" })],
    [
      "extractNonSymbolDefaultBang",
      () => backend().extractNonSymbolDefaultBang({ default: [":a.b", "Create"] }),
    ],
    ["{ ...except(options) }", () => ({ ...except(options, "default") })],
  ];
}

function time(fn: Fn, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / calls;
}

function quantile(values: number[], q: number): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length * q)];
}

function allocated(fn: Fn): number {
  const bytes: number[] = [];
  for (let run = 0; run < ALLOC_RUNS; run++) {
    globalThis.gc!();
    const before = memoryUsage().heapUsed;
    for (let i = 0; i < ALLOC_CALLS; i++) sink = fn();
    bytes.push((memoryUsage().heapUsed - before) / ALLOC_CALLS);
  }
  return quantile(bytes, 0.5);
}

const checkouts = argv.length > 2 ? [argv[2], "."] : ["."];
const builds: [name: string, fn: Fn][][] = [];
for (const checkout of checkouts) builds.push(await load(checkout));

console.log("p10 ns per call and bytes per call, one pair per checkout, then median old/new");
for (const [i, [name]] of builds[0].entries()) {
  const fns = builds.map((cases) => cases[i][1]);
  for (const fn of fns) if (String(fn()) !== String(fns[0]())) throw new Error(`${name} differs`);
  const start = performance.now();
  while (performance.now() - start < WARMUP_MS) for (const fn of fns) sink = fn();
  const calls = Math.max(5, Math.round(SLICE_NS / time(fns[0], 200)));
  const slices: number[][] = fns.map(() => []);
  for (let slice = 0; slice < SLICES; slice++) {
    for (let k = 0; k < fns.length; k++) {
      const side = (slice + k) % fns.length;
      slices[side].push(time(fns[side], calls));
    }
  }
  const cells = fns.map((fn, side) => {
    const bytes = globalThis.gc ? allocated(fn).toFixed(0) : "";
    return `${quantile(slices[side], 0.1).toFixed(0).padStart(8)}${bytes.padStart(7)}`;
  });
  const ratio =
    fns.length === 2
      ? `${quantile(
          slices[0].map((old, slice) => old / slices[1][slice]),
          0.5,
        ).toFixed(2)}x`
      : "";
  console.log(`${name.padEnd(48)}${cells.join("")}${ratio.padStart(9)}`);
}
if (sink === Symbol()) console.log(sink);
