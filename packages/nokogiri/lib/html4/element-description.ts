import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { stringValueCStr } from "@blazetrails/ruby-compat/string/support";

import { HTML4, Nokogiri } from "../namespaces.js";

export class ElementDescription {
  /** @internal */
  private readonly _description: number;

  /** @internal */
  private constructor(description: number) {
    this._description = description;
  }

  static get(tagName: string): ElementDescription | null {
    const description = Nokogiri.LibXml2!.htmlTagLookup(stringValueCStr(tagName));

    if (!description) return null;
    return new this(description);
  }

  get name(): string | null {
    const { HtmlElemDescStruct, UTF8ToString } = Nokogiri.LibXml2!;
    const name = HtmlElemDescStruct.name(this._description);

    if (!name) return null;
    return UTF8ToString(name);
  }

  isImpliedStartTag(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.startTag(this._description)) return true;
    return false;
  }

  isImpliedEndTag(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.endTag(this._description)) return true;
    return false;
  }

  isSaveEndTag(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.saveEndTag(this._description)) return true;
    return false;
  }

  isEmpty(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.empty(this._description)) return true;
    return false;
  }

  isDeprecated(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.depr(this._description)) return true;
    return false;
  }

  isInline(): boolean {
    if (Nokogiri.LibXml2!.HtmlElemDescStruct.isinline(this._description)) return true;
    return false;
  }

  get description(): string {
    const { HtmlElemDescStruct, UTF8ToString } = Nokogiri.LibXml2!;
    return UTF8ToString(HtmlElemDescStruct.desc(this._description));
  }

  get subElements(): string[] {
    const { HtmlElemDescStruct, UTF8ToString, getValue } = Nokogiri.LibXml2!;
    const list: string[] = [];
    const subelts = HtmlElemDescStruct.subelts(this._description);

    if (!subelts) return list;

    for (let i = 0; getValue(subelts + 4 * i, "*"); i++) {
      list.push(UTF8ToString(getValue(subelts + 4 * i, "*")));
    }

    return list;
  }

  get defaultSubElement(): string | null {
    const { HtmlElemDescStruct, UTF8ToString } = Nokogiri.LibXml2!;
    const defaultsubelt = HtmlElemDescStruct.defaultsubelt(this._description);

    if (defaultsubelt) return UTF8ToString(defaultsubelt);

    return null;
  }

  get optionalAttributes(): string[] {
    const { HtmlElemDescStruct, UTF8ToString, getValue } = Nokogiri.LibXml2!;
    const list: string[] = [];
    const attrsOpt = HtmlElemDescStruct.attrsOpt(this._description);

    if (!attrsOpt) return list;

    for (let i = 0; getValue(attrsOpt + 4 * i, "*"); i++) {
      list.push(UTF8ToString(getValue(attrsOpt + 4 * i, "*")));
    }

    return list;
  }

  get deprecatedAttributes(): string[] {
    const { HtmlElemDescStruct, UTF8ToString, getValue } = Nokogiri.LibXml2!;
    const list: string[] = [];
    const attrsDepr = HtmlElemDescStruct.attrsDepr(this._description);

    if (!attrsDepr) return list;

    for (let i = 0; getValue(attrsDepr + 4 * i, "*"); i++) {
      list.push(UTF8ToString(getValue(attrsDepr + 4 * i, "*")));
    }

    return list;
  }

  get requiredAttributes(): string[] {
    const { HtmlElemDescStruct, UTF8ToString, getValue } = Nokogiri.LibXml2!;
    const list: string[] = [];
    const attrsReq = HtmlElemDescStruct.attrsReq(this._description);
    const attrsDepr = HtmlElemDescStruct.attrsDepr(this._description);

    if (!attrsReq) return list;

    for (let i = 0; getValue(attrsDepr + 4 * i, "*"); i++) {
      list.push(UTF8ToString(getValue(attrsReq + 4 * i, "*")));
    }

    return list;
  }

  isBlock(): boolean {
    return !this.isInline();
  }

  toString(): string {
    return `${this.name}: ${this.description}`;
  }

  inspect(): string {
    return `#<${rbModName(rbObjClass(this))}: ${this.name} ${this.description}>`;
  }
}

HTML4.ElementDescription = ElementDescription;
