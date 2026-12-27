import { XML, type Node } from "@blazetrails/nokogiri";
import { strip } from "@blazetrails/ruby-compat/string/method-table";

import { CSS } from "../css.js";
import { CleanElement as TransformersCleanElement } from "./clean-element.js";

export class CleanAttribute {
  private readonly _scss: CSS;

  constructor(sanitizerOrConfig: object) {
    if (sanitizerOrConfig instanceof CSS) {
      this._scss = sanitizerOrConfig;
    } else {
      this._scss = new CSS(sanitizerOrConfig);
    }
  }

  call(env: { node: Node; isAllowlisted?: boolean }): void {
    const node = env.node;

    if (!(node.type === XML.Node.ELEMENT_NODE && node.isKey("style") && !env.isAllowlisted)) return;

    const attr = node.attribute("style")!;
    const css = this._scss.properties(attr.value);

    if (strip(css) === "") {
      attr.unlink();
    } else {
      attr.value = css;
    }
  }
}

export class CleanElement {
  private readonly _scss: CSS;

  constructor(sanitizerOrConfig: object) {
    if (sanitizerOrConfig instanceof CSS) {
      this._scss = sanitizerOrConfig;
    } else {
      this._scss = new CSS(sanitizerOrConfig);
    }
  }

  call(env: { node: Node; nodeName: string }): void {
    const node = env.node;

    if (!(node.type === XML.Node.ELEMENT_NODE && env.nodeName === "style")) return;

    if (
      !Object.hasOwn(TransformersCleanElement.FOREIGN_NAMESPACE_ROOTS, node.namespace?.href ?? "")
    ) {
      if (node.namespace !== null) node.namespace = null;
      if (node.name !== "style") node.name = "style";
    }

    let css = this._scss.stylesheet(node.content);

    node.children.unlink();

    if (strip(css) === "") {
      node.unlink();
    } else {
      css = css.replace(/<\/(?=style)/giu, "<\\/");
      node.append(new XML.Text(css, node.document));
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => CleanAttribute, null, "Sanitize::Transformers::CSS::CleanAttribute"],
  [() => CleanElement, null, "Sanitize::Transformers::CSS::CleanElement"],
]);
