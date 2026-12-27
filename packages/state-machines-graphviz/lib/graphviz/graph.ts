import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { OptionsValidator } from "@blazetrails/state-machines/options-validator";
import { StateMachines } from "@blazetrails/state-machines/namespaces";
import type { EdgeModel, NodeModel } from "ts-graphviz";
import { GraphViz } from "./graph-viz.js";

/** @noRailsEquivalent PERMANENT */
export type GraphOptions = {
  path?: string;
  format?: string;
  font?: string;
  orientation?: string;
};

export class Graph extends GraphViz {
  readonly font: string;
  readonly filePath: string;
  readonly fileFormat: string;

  static async new(name: string, options: GraphOptions = {}): Promise<Graph> {
    options = {
      path: "doc/state-machines",
      format: "png",
      font: "Arial",
      orientation: "portrait",
      ...options,
    };
    const graph = rbClassNewInstance<Graph>(this, name, options);
    await FileUtils.mkpathAsync(options.path!);
    return graph;
  }

  protected constructor(name: string, options: Required<GraphOptions>) {
    OptionsValidator.assertValidKeysBang(options, "path", "format", "font", "orientation");

    super("G", { rankdir: options.orientation === "landscape" ? "LR" : "TB" });
    this.font = options.font;
    this.filePath = File.join(options.path, `${name}.${options.format}`);
    this.fileFormat = options.format;
  }

  override async output(): Promise<void> {
    await super.output({ [this.fileFormat]: this.filePath });
  }

  override addNodes(...args: Parameters<GraphViz["addNodes"]>): NodeModel {
    const node = super.addNodes(...args);
    node.attributes.set("fontname", this.font);
    return node;
  }

  override addEdges(...args: Parameters<GraphViz["addEdges"]>): EdgeModel {
    const edge = super.addEdges(...args);
    edge.attributes.set("fontname", this.font);
    return edge;
  }
}
constSet(StateMachines, "Graph", Graph);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Graph, null, "StateMachines::Graph"]]);
