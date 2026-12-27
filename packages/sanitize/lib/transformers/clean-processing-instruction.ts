import { XML, type Node } from "@blazetrails/nokogiri";

export const CleanProcessingInstruction = (env: { node: Node }): void => {
  const node = env.node;
  if (!(node.type === XML.Node.PI_NODE)) return;

  if (node.parent === null) {
    node.content = "";
  } else {
    node.unlink();
  }
};
