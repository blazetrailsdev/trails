import type {} from "@blazetrails/vitest-matchers";
import { extend } from "@blazetrails/ruby-compat/include";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { MacroMethods, Machine } from "@blazetrails/state-machines";
import type { MachineClass } from "@blazetrails/state-machines/namespaces";
import { State } from "@blazetrails/state-machines/state";
import { Graph, Renderer } from "@blazetrails/state-machines-graphviz";
import { toDot, type EdgeModel, type NodeModel } from "ts-graphviz";

Machine.renderer = Renderer;

export function newClass(name = ""): MachineClass {
  const klass = class {
    static {
      Object.defineProperty(this, "name", { value: name, configurable: true });
      extend(this, MacroMethods);
    }
  };
  return klass as unknown as MachineClass;
}

export const vehicleClass = (): MachineClass => newClass(`Vehicle_${SecureRandom.hex(6)}`);

export async function drawState(
  options: ConstructorParameters<typeof State>[2] = {},
  { name = "parked" as string | null, ignite = true, humanName = false } = {},
): Promise<Graph> {
  const machine = new Machine(newClass());
  const state = new State(machine, name, options);
  machine.states.append(state);
  if (ignite) machine.event("ignite", (event) => event.transition({ parked: "idling" }));

  const graph = await Graph.new("test");
  await state.draw(graph, { humanName });
  return graph;
}

export function attribute(element: NodeModel | EdgeModel | undefined, name: string): string {
  return String((element!.attributes.get as (key: string) => unknown)(name) ?? "");
}

export function dot(element: NodeModel | EdgeModel | undefined, name: string): string {
  const source = toDot(element!);
  return new RegExp(`\\b${name} = ("(?:\\\\.|[^"\\\\])*")`).exec(source)?.[1] ?? "";
}
