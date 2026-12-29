import { XML, type Node } from "@blazetrails/nokogiri";
import { rtest } from "@blazetrails/ruby-compat/object";
import { rbRegMatchP } from "@blazetrails/ruby-compat/regexp";
import { Set } from "@blazetrails/ruby-compat/set";

export const TEXT_CONTENT_ELEMENTS: Set<string> = new Set(
  "iframe noembed noframes noscript plaintext script style textarea title xmp".split(" "),
).freeze();

export const UNSAFE_COMMENT_CONTENT = /^-?>|--!?>/;

export const CleanComment = (env: {
  config: { allowComments?: unknown };
  isAllowlisted?: boolean;
  node: Node;
}): void => {
  const node = env.node;

  if (!(node.type === XML.Node.COMMENT_NODE)) return;

  let parent = node.parent;

  while (parent?.isElement()) {
    if (TEXT_CONTENT_ELEMENTS.has(parent.name!.toLowerCase())) {
      node.unlink();
      return;
    }

    parent = parent.parent;
  }

  if (
    (rtest(env.config.allowComments) || env.isAllowlisted) &&
    !rbRegMatchP(UNSAFE_COMMENT_CONTENT, node.content)
  )
    return;

  if (node.parent === null) {
    node.content = "";
  } else {
    node.unlink();
  }
};
