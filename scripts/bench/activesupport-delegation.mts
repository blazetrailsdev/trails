import { resolve } from "node:path";
import { argv } from "node:process";

const RUNS = 60;
const CALLS = 20_000;

type Fn = () => unknown;
let sink: unknown;

async function load(checkout: string): Promise<[name: string, fn: Fn][]> {
  const dist = (path: string) => import(resolve(checkout, "packages", path));
  const { Delegation } = await dist("activesupport/dist/delegation.js");
  const { InheritableOptions } = await dist("activesupport/dist/ordered-options.js");
  const { include } = await dist("ruby-compat/dist/include.js");

  const options = new InheritableOptions({ token: "authenticity_token" })
    .inheritableCopy()
    .inheritableCopy();
  class AbstractController {
    config(): unknown {
      return options;
    }
    greet(): string {
      return "hi";
    }
  }
  class Metal extends AbstractController {}
  class Base extends Metal {}
  class ApplicationController extends Base {}
  class RoomsController extends ApplicationController {}
  Delegation.generate(Base.prototype, ["token="], { to: "config" });
  Delegation.generate(Base.prototype, ["token"], { to: "config" });

  const ControllerHelper = {};
  Delegation.generate(ControllerHelper, ["token", "greet"], { to: "controller" });
  class View {
    controller = new RoomsController();
  }
  include(View, ControllerHelper);
  class Responder {
    controller = new RoomsController();
  }
  Delegation.generate(Responder.prototype, ["greet"], { to: "controller" });

  const controller = new RoomsController() as unknown as { token: unknown };
  const view = new View() as unknown as { token: unknown; greet(): unknown };
  const responder = new Responder() as unknown as { greet(): unknown };
  return [
    ["included delegator (ControllerHelper#token)", () => view.token],
    ["included, to a method (ControllerHelper#greet)", () => view.greet()],
    ["to a config option (RoomsController#token)", () => controller.token],
    ["to an inherited method (Responder#greet)", () => responder.greet()],
    ["InheritableOptions#get, two parents", () => options.get("token")],
  ];
}

function time(fn: Fn): number {
  const t = performance.now();
  for (let i = 0; i < CALLS; i++) sink = fn();
  return ((performance.now() - t) * 1e6) / CALLS;
}

console.log("best ns per call");
for (const [name, fn] of await load(argv[2] ?? ".")) {
  let best = Infinity;
  for (let run = 0; run < RUNS; run++) best = Math.min(best, time(fn));
  console.log(`${name.padEnd(48)}${best.toFixed(0).padStart(8)}`);
}
if (sink === Symbol()) console.log(sink);
