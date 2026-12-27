import { unpack1 } from "@blazetrails/ruby-compat/array";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { rbInspect, rbModName, rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { Branch } from "@blazetrails/state-machines/branch";
import type { Event } from "@blazetrails/state-machines/event";
import type { Machine } from "@blazetrails/state-machines/machine";
import type { IO, StateName } from "@blazetrails/state-machines/namespaces";
import type { State } from "@blazetrails/state-machines/state";
import {
  Builder,
  Introspection,
  Labels,
  StateDiagram,
  type StateMetadata,
  type TransitionMetadata,
} from "@blazetrails/state-machines-diagram";
import type { NodeModel } from "ts-graphviz";
import { Graph, type GraphOptions } from "./graph.js";

/** @noRailsEquivalent PERMANENT */
export type DrawMachineOptions = GraphOptions & {
  name?: string | null;
  humanNames?: boolean | null;
};

const START_NODE_ID = StateDiagram.TERMINAL;
const UNSAFE_ID = /[\\\p{Cc}]/u;
const LABEL_ESCAPES = /[\\<]/g;

export const Renderer = {
  START_NODE_ID,

  async drawMachine(machine: Machine, options: DrawMachineOptions = {}): Promise<Graph> {
    const graphOptions = { ...options };
    const name = graphOptions.name ?? `${rbModName(machine.ownerClass) ?? ""}_${machine.name}`;
    delete graphOptions.name;
    const humanNames = graphOptions.humanNames;
    delete graphOptions.humanNames;
    const graph = await Graph.new(name, graphOptions);

    const builder = new Builder(machine, { humanNames });
    await builder.build();
    Renderer.drawBuilt(graph, builder);
    await graph.output();
    return graph;
  },

  async drawState(
    state: State,
    graph: Graph,
    options: { humanName?: boolean | null } = {},
    _io: IO = STDOUT,
  ): Promise<Graph> {
    const builder = new Builder(state.machine, { humanNames: options.humanName });
    await builder.buildState(state);
    Renderer.addStateNode(graph, builder, state);
    return graph;
  },

  async drawEvent(
    event: Event,
    graph: Graph,
    options: { humanName?: boolean | null } = {},
    _io: IO = STDOUT,
  ): Promise<Graph> {
    const builder = new Builder(event.machine, { humanNames: options.humanName });
    await builder.buildEvent(event);
    Renderer.drawBuilt(graph, builder);
    return graph;
  },

  async drawBranch(
    branch: Branch,
    graph: Graph,
    event: Event,
    _validStates: readonly StateName[],
    _io: IO = STDOUT,
  ): Promise<Graph> {
    const builder = new Builder(event.machine);
    await builder.buildBranch(branch, event);
    Renderer.drawBuilt(graph, builder);
    return graph;
  },

  nodeId(stateId: string): string {
    return UNSAFE_ID.test(stateId)
      ? `%${unpack1(new TextEncoder().encode(stateId), "H*")}`
      : stateId;
  },

  /** @internal */
  guardLabel(conditions: TransitionMetadata["conditions"]): string | null {
    const phrases = Labels.conditionPhrases(conditions);
    return phrases.length === 0 ? null : `[${phrases.join(" && ")}]`;
  },

  /** @internal */
  drawBuilt(graph: Graph, builder: Builder): void {
    const states = new Map(
      Introspection.statesOf(builder.machine).map((it) => [Builder.stateId(it.name), it]),
    );
    const nodes = new Map(
      builder.diagram!.states.map((it) => [
        it.id,
        Renderer.addStateNode(graph, builder, fetch(states, it.id) as State),
      ]),
    );

    for (const metadata of builder.transitionMetadata!) {
      const transition = metadata.transition;
      Renderer.addTransitionEdge(
        graph,
        fetch(nodes, transition.sourceStateId) as NodeModel,
        fetch(nodes, transition.targetStateId) as NodeModel,
        metadata,
      );
    }
  },

  /** @internal */
  addStateNode(graph: Graph, builder: Builder, state: State): NodeModel {
    const id = Builder.stateId(state.name);
    const metadata = fetch(builder.stateMetadata!, id) as StateMetadata;
    const node = graph.addNodes(Renderer.nodeId(id), {
      label: Renderer.dotText([Renderer.nodeLabel(state, metadata.label)]),
      width: 1,
      height: 1,
      shape: metadata.final ? "doublecircle" : "ellipse",
    });
    if (metadata.initial) graph.addEdges(graph.addNodes(START_NODE_ID, { shape: "point" }), node);
    return node;
  },

  /** @internal */
  nodeLabel(state: State, label: string): string {
    const value = state.value(false);
    if ((state.name ?? "") === rbObjAsString(value)) return label;

    return `${label} (${typeof value === "function" ? "*" : rbInspect(value)})`;
  },

  /** @internal */
  addTransitionEdge(
    graph: Graph,
    from: NodeModel,
    to: NodeModel,
    metadata: TransitionMetadata,
  ): void {
    const sequence = metadata.callbackSequence.filter((it) => it.phase !== "exit");
    const [after, before] = partition(sequence, (it) => it.kind === "after");
    graph.addEdges(from, to, {
      label: Renderer.dotText([metadata.label, Renderer.guardLabel(metadata.conditions)]),
      labelfontsize: 10,
      taillabel: Renderer.dotText(before.map((it) => it.text)),
      headlabel: Renderer.dotText(after.map((it) => it.text)),
    });
  },

  /** @internal */
  dotText(lines: readonly (string | null)[]): string {
    return lines
      .filter((line) => line != null)
      .map((line) => line.replace(LABEL_ESCAPES, "\\$&"))
      .join("\n");
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Renderer, null, "StateMachines::Graphviz::Renderer"]]);
