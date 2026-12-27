import { Errno } from "@blazetrails/ruby-compat/errno";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  Digraph,
  toDot,
  type EdgeAttributesObject,
  type EdgeModel,
  type NodeAttributesObject,
  type NodeModel,
} from "ts-graphviz";

/** @noRailsEquivalent PERMANENT */
export class GraphViz extends Digraph {
  /** @noRailsEquivalent PERMANENT */
  addNodes(nodeName: string, options: NodeAttributesObject = {}): NodeModel {
    return this.node(nodeName, options);
  }

  /** @noRailsEquivalent PERMANENT */
  addEdges(
    nodeOne: string | NodeModel,
    nodeTwo: string | NodeModel,
    options: EdgeAttributesObject = {},
  ): EdgeModel {
    const target = (node: string | NodeModel) =>
      typeof node === "string" ? (this.getNode(node) ?? { id: node }) : node;
    return this.edge([target(nodeOne), target(nodeTwo)], options);
  }

  /** @noRailsEquivalent PERMANENT */
  async output(options: Record<string, string>): Promise<void> {
    for (const [format, path] of Object.entries(options)) {
      const [, stderr, status] = await Open3.capture3("dot", `-T${format}`, "-o", path, {
        stdinData: toDot(this),
      }).catch((error: unknown) => {
        if (!(error instanceof Errno.ENOENT)) throw error;
        throw new RuntimeError(
          "Graphviz is not installed, or its `dot` program is not on the PATH. " +
            "Install Graphviz to draw state machines: https://graphviz.org/download/",
        );
      });
      if (!status.isSuccess()) {
        throw new RuntimeError(`\`dot\` could not write ${path}: ${stderr.trim()}`);
      }
    }
  }
}
