import { ActionController } from "../../namespaces.js";
import {
  Concern,
  ToJsonWithActiveSupportEncoder,
  classAttribute,
  extend,
  isPresent,
  removePossibleMethod,
  toXml as hashToXml,
  type ToJsonWithActiveSupportEncoderHost,
} from "@blazetrails/activesupport";
import { ARRAY_METHOD_TABLE } from "@blazetrails/ruby-compat/array";
import { include, rbCallSuper, reopenable } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Mime } from "../../action-dispatch/http/mime-type.js";

export function addRenderer<Host extends object>(key: string, block: RendererProc<Host>): void {
  Renderers.add(key, block);
}

export function removeRenderer(key: string): void {
  Renderers.remove(key);
}

export class MissingRenderer extends Error {
  constructor(format: string) {
    super(`No renderer defined for format: ${format}`);
    this.name = "MissingRenderer";
  }
}

export type RendererProc<Host extends object = RenderersHost> = (
  this: Host,
  value: unknown,
  options: Record<string, unknown>,
) => unknown;

export interface RenderersHost {
  contentType: string | null;
  readonly mediaType: string | undefined;
  readonly _renderers: ReadonlySet<string>;
  /** @internal */
  _processOptions(options: Record<string, unknown>): unknown;
  _renderToBodyWithRenderer(options: Record<string, unknown>): unknown;
}

export const RENDERERS = new Set<string>();

export function add<H extends object = RenderersHost>(key: string, block: RendererProc<H>): void {
  rbModDefineMethod(Renderers, _renderWithRendererMethodName(key), block);
  RENDERERS.add(key);
}

export function remove(key: string): void {
  RENDERERS.delete(key);
  const methodName = _renderWithRendererMethodName(key);
  removePossibleMethod.call(Renderers, methodName);
}

export function _renderWithRendererMethodName(key: string): string {
  return `_render_with_renderer_${key}`;
}

export function useRenderers(this: { _renderers: ReadonlySet<string> }, ...args: string[]): void {
  const renderers = new Set([...this._renderers, ...args]);
  this._renderers = Object.freeze(renderers);
}

export const ClassMethods = { useRenderers, useRenderer: useRenderers };

export function renderToBody(this: RenderersHost, options: Record<string, unknown>): unknown {
  const body = this._renderToBodyWithRenderer(options);
  return body != null && body !== false ? body : rbCallSuper(this, renderToBody, options);
}

export function _renderToBodyWithRenderer(
  this: RenderersHost,
  options: Record<string, unknown>,
): unknown {
  for (const name of this._renderers) {
    if (Object.hasOwn(options, name)) {
      this._processOptions(options);
      const methodName = Renderers._renderWithRendererMethodName(name);
      const value = options[name];
      delete options[name];
      return rbFSend(this, methodName, value, options);
    }
  }
  return null;
}

export const Renderers = { renderToBody, _renderToBodyWithRenderer } as {
  renderToBody: typeof renderToBody;
  _renderToBodyWithRenderer: typeof _renderToBodyWithRenderer;
  RENDERERS: Set<string>;
  All: object;
  ClassMethods: typeof ClassMethods;
  add: typeof add;
  remove: typeof remove;
  _renderWithRendererMethodName: typeof _renderWithRendererMethodName;
};
extend(Renderers, Concern);
Concern.included.call(Renderers, null, function (this: object) {
  classAttribute.call(this, "_renderers", { default: Object.freeze(new Set<string>()) });
});
Renderers.RENDERERS = RENDERERS;
Renderers.ClassMethods = ClassMethods;
Object.defineProperty(Renderers, reopenable, {
  /** @noRailsEquivalent PERMANENT */
  value: true,
});
Object.defineProperties(Renderers, {
  add: { value: add, writable: true, configurable: true, enumerable: false },
  remove: { value: remove, writable: true, configurable: true, enumerable: false },
  _renderWithRendererMethodName: {
    value: _renderWithRendererMethodName,
    writable: true,
    configurable: true,
    enumerable: false,
  },
});
ActionController.Renderers = Renderers;

export const All = {};
extend(All, Concern);
include(All, Renderers);
Concern.included.call(All, null, function (this: { _renderers: ReadonlySet<string> }) {
  this._renderers = RENDERERS;
});
Renderers.All = All;

Renderers.add("json", function (json, options) {
  const {
    callback: _callback,
    contentType: _contentType,
    status: _status,
    ...jsonOptions
  } = options;
  if (typeof json !== "string") {
    json = rbObjRespondTo(json, "toJSON")
      ? (json as { toJSON(options: Record<string, unknown>): unknown }).toJSON(jsonOptions)
      : ToJsonWithActiveSupportEncoder.toJSON.call(
          json as ToJsonWithActiveSupportEncoderHost,
          jsonOptions,
        );
  }

  if (isPresent(options.callback)) {
    if (this.mediaType == null || Mime.get("json")!.equals(this.mediaType)) {
      this.contentType = Mime.get("js")!.toString();
    }

    return `/**/${String(options.callback)}(${String(json)})`;
  } else {
    if (this.mediaType == null) this.contentType = Mime.get("json")!.toString();
    return json;
  }
});

Renderers.add("js", function (js, options) {
  if (this.mediaType == null) this.contentType = Mime.get("js")!.toString();
  return rbObjRespondTo(js, "toJs")
    ? (js as { toJs(options: Record<string, unknown>): unknown }).toJs(options)
    : js;
});

Renderers.add("xml", function (xml, options) {
  if (this.mediaType == null) this.contentType = Mime.get("xml")!.toString();
  if (!rbObjRespondTo(xml, "toXml")) return xml;
  const toXml = (xml as { toXml?: unknown }).toXml;
  return typeof toXml === "function"
    ? (toXml as (options: Record<string, unknown>) => unknown).call(xml, options)
    : Array.isArray(xml)
      ? ARRAY_METHOD_TABLE.toXml(xml, options as never)
      : hashToXml(xml as Record<string, unknown>, options);
});
