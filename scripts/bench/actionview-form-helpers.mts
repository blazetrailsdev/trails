import { argv, memoryUsage } from "node:process";
import { FormBuilder } from "../../packages/actionview/dist/helpers/form-helper.js";
import { safeJoin } from "../../packages/actionview/dist/helpers/output-safety-helper.js";
import { TagBuilder } from "../../packages/actionview/dist/helpers/tag-helper.js";
import { Model } from "../../packages/activemodel/dist/index.js";
import { Fallbacks, Simple, backend } from "../../packages/i18n/dist/index.js";
import { include } from "@blazetrails/ruby-compat/include";

const WARMUP_MS = 500;
const RUNS = 400;
const RUN_MS = 2;
const ALLOC_RUNS = 21;
const ALLOC_CALLS = 200;

class Boost extends Model {
  static lookupAncestors() {
    return [this] as never[];
  }
}

include(Simple, Fallbacks);
backend().storeTranslations("en", { number: { format: { separator: "." } } });

const builder = new FormBuilder("boost", new Boost(), {}, {}) as unknown as {
  submitDefaultValue(): string;
};
const tagBuilder = new TagBuilder({ safeJoin } as never);
const { tagOption } = tagBuilder as unknown as {
  tagOption(this: TagBuilder, key: string, value: unknown, escape: boolean): string;
};
const { modelName } = Boost as unknown as { modelName: { human(): string } };

const FORM = {
  class: "button_to",
  action: "/messages/1/boosts",
  "accept-charset": "UTF-8",
  method: "post",
  data: { turboFrame: "boosting_message_1", action: "popup#close" },
};
const HIDDEN = { type: "hidden", name: "boost[content]", id: "boost_content", value: "👍" };
const BUTTON = {
  name: "button",
  type: "submit",
  title: "Thumbs up",
  class: "btn message__action-btn",
  data: { emoji: "👍" },
};

const ONLY = argv[2] ?? "";
const CASES: [name: string, fn: () => unknown][] = [
  ["FormBuilder#submitDefaultValue, no translation", () => builder.submitDefaultValue()],
  ["Name#human, no translation", () => modelName.human()],
  ["tagOption", () => tagOption.call(tagBuilder, "action", FORM.action, true)],
  ["tagOptions, <form>", () => tagBuilder.tagOptions(FORM)],
  ["tagOptions, hidden <input>", () => tagBuilder.tagOptions(HIDDEN)],
  ["tagOptions, <button>", () => tagBuilder.tagOptions(BUTTON)],
];

let sink: unknown;

function time(fn: () => unknown, calls: number): number {
  const t = performance.now();
  for (let i = 0; i < calls; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / calls;
}

function allocated(fn: () => unknown): number {
  const bytes: number[] = [];
  for (let run = 0; run < ALLOC_RUNS; run++) {
    globalThis.gc!();
    const before = memoryUsage().heapUsed;
    for (let i = 0; i < ALLOC_CALLS; i++) sink = fn();
    bytes.push((memoryUsage().heapUsed - before) / ALLOC_CALLS);
  }
  return bytes.sort((a, b) => a - b)[ALLOC_RUNS >> 1];
}

console.log(`${"".padEnd(50)}${"ns/call".padStart(9)}${"bytes/call".padStart(12)}`);
for (const [name, fn] of CASES.filter(([name]) => name.includes(ONLY))) {
  const start = performance.now();
  while (performance.now() - start < WARMUP_MS) sink = fn();
  const calls = Math.max(1, Math.round((RUN_MS * 1e6) / time(fn, 100)));
  let best = Infinity;
  for (let run = 0; run < RUNS; run++) best = Math.min(best, time(fn, calls));
  const bytes = globalThis.gc ? allocated(fn).toFixed(0) : "";
  console.log(`${name.padEnd(50)}${best.toFixed(0).padStart(9)}${bytes.padStart(12)}`);
}
for (const [name, fn] of CASES) console.log(`${name}: ${String(fn())}`);
if (sink === Symbol()) console.log(sink);
