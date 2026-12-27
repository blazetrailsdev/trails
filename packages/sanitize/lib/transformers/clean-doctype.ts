import { XML, type Document, type Node } from "@blazetrails/nokogiri";
import { rtest } from "@blazetrails/ruby-compat/object";

export const CleanDoctype = (env: {
  config: { allowDoctype?: unknown };
  isAllowlisted?: boolean;
  node: Node;
}): void => {
  if (env.isAllowlisted) return;

  const node = env.node;

  if (node.type === XML.Node.DTD_NODE) {
    if (rtest(env.config.allowDoctype)) {
      if (node.name !== "html") {
        const document = node.document as Document;
        node.unlink();
        document.createInternalSubset("html", null, null);
      }
    } else {
      node.unlink();
    }
  }
};
