import { XML, type Node } from "@blazetrails/nokogiri";

export const CleanCDATA = (env: { node: Node }): void => {
  const node = env.node;

  if (node.type === XML.Node.CDATA_SECTION_NODE) {
    node.replace(new XML.Text(node.text()!, node.document));
  }
};
