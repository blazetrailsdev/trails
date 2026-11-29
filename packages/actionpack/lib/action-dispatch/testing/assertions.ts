import { Concern } from "@blazetrails/activesupport";
import { XML, type Html5Document, type XmlDocument } from "@blazetrails/nokogiri";
import { Testing } from "@blazetrails/actionview/rails-dom-testing/testing";
import { Assertions as DomTestingAssertions } from "@blazetrails/actionview/rails-dom-testing/assertions";
import type * as DomAssertions from "@blazetrails/actionview/rails-dom-testing/assertions/dom-assertions";
import type * as SelectorAssertions from "@blazetrails/actionview/rails-dom-testing/assertions/selector-assertions";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { ActionDispatch } from "../../namespaces.js";
import { ResponseAssertions } from "./assertions/response.js";
import { RoutingAssertions } from "./assertions/routing.js";

export interface HtmlDocumentHost {
  /** @internal */
  _htmlDocument?: XmlDocument | Html5Document | null;
  response: { mediaType: string | undefined; body: string };
}

export function htmlDocument(this: HtmlDocumentHost): XmlDocument | Html5Document {
  return (this._htmlDocument ??= this.response.mediaType?.endsWith("xml")
    ? XML.Document.parse(this.response.body)
    : Testing.htmlDocument().parse(this.response.body));
}

export type Assertions = ResponseAssertions &
  RoutingAssertions & {
    assertDomEqual: OmitThisParameter<typeof DomAssertions.assertDomEqual>;
    assertDomNotEqual: OmitThisParameter<typeof DomAssertions.assertDomNotEqual>;
    refuteDomEqual: OmitThisParameter<typeof DomAssertions.refuteDomEqual>;
    cssSelect: OmitThisParameter<typeof SelectorAssertions.cssSelect>;
    assertDom: OmitThisParameter<typeof SelectorAssertions.assertDom>;
    assertSelect: OmitThisParameter<typeof SelectorAssertions.assertSelect>;
    assertNotDom: OmitThisParameter<typeof SelectorAssertions.assertNotDom>;
    refuteDom: OmitThisParameter<typeof SelectorAssertions.refuteDom>;
    assertNotSelect: OmitThisParameter<typeof SelectorAssertions.assertNotSelect>;
    refuteSelect: OmitThisParameter<typeof SelectorAssertions.refuteSelect>;
    assertDomEncoded: OmitThisParameter<typeof SelectorAssertions.assertDomEncoded>;
    assertSelectEncoded: OmitThisParameter<typeof SelectorAssertions.assertSelectEncoded>;
    assertDomEmail: OmitThisParameter<typeof SelectorAssertions.assertDomEmail>;
    assertSelectEmail: OmitThisParameter<typeof SelectorAssertions.assertSelectEmail>;
    /** @internal */
    _htmlDocument?: XmlDocument | Html5Document | null;
    readonly htmlDocument: XmlDocument | Html5Document;
  };

export const Assertions = {} as {
  ResponseAssertions: typeof ResponseAssertions;
  RoutingAssertions: typeof RoutingAssertions;
};
extend(Assertions, Concern);
include(Assertions, ResponseAssertions);
include(Assertions, RoutingAssertions);
include(Assertions, DomTestingAssertions);
Object.defineProperty(Assertions, "htmlDocument", {
  get: htmlDocument,
  enumerable: true,
  configurable: true,
});

ActionDispatch.Assertions = Assertions;
Assertions.ResponseAssertions = ResponseAssertions;
Assertions.RoutingAssertions = RoutingAssertions;
