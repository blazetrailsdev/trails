import { ActionController } from "../../namespaces.js";
import { Concern, extend } from "@blazetrails/activesupport";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbModSingletonP, toS } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { EncodingTemplate } from "../../action-dispatch/http/param-builder.js";

export interface ParameterEncodingHost {
  /** @internal */
  _parameterEncodings: Hash<string, EncodingTemplate>;
}

const parameterEncodings = Symbol("_parameterEncodings");
type Stored = ParameterEncodingHost & {
  [parameterEncodings]?: Hash<string, EncodingTemplate>;
  setupParamEncode(): void;
};

function inherited(this: ParameterEncodingHost, klass: { setupParamEncode(): void }): void {
  klass.setupParamEncode();
}

export const ClassMethods = {
  /** @internal */
  get _parameterEncodings(): Hash<string, EncodingTemplate> {
    const host = this as Stored;
    if (!Object.hasOwn(host, parameterEncodings) && !rbModSingletonP(host)) {
      inherited.call(Object.getPrototypeOf(host), host);
    }
    return host[parameterEncodings]!;
  },

  /** @internal */
  set _parameterEncodings(value: Hash<string, EncodingTemplate>) {
    (this as Stored)[parameterEncodings] = value;
  },

  /** @internal */
  setupParamEncode(this: ParameterEncodingHost): void {
    this._parameterEncodings = new Hash<string, EncodingTemplate>((h, k) => {
      const template: EncodingTemplate = new Hash();
      h.set(k, template);
      return template;
    });
  },

  /** @internal */
  actionEncodingTemplate(this: ParameterEncodingHost, action: unknown): EncodingTemplate | null {
    if (this._parameterEncodings.has(isSymbol(action) ? symbolToS(action) : toS(action))) {
      return this._parameterEncodings.get(isSymbol(action) ? symbolToS(action) : toS(action))!;
    }
    return null;
  },

  skipParameterEncoding(this: ParameterEncodingHost, action: unknown): void {
    this._parameterEncodings.set(
      isSymbol(action) ? symbolToS(action) : toS(action),
      new Hash(() => Encoding.ASCII_8BIT),
    );
  },

  paramEncoding(
    this: ParameterEncodingHost,
    action: unknown,
    param: unknown,
    encoding: Encoding | string,
  ): void {
    this._parameterEncodings
      .get(isSymbol(action) ? symbolToS(action) : toS(action))!
      .set(isSymbol(param) ? symbolToS(param) : toS(param), encoding);
  },
};

export const ParameterEncoding = { ClassMethods };
extend(ParameterEncoding, Concern);

ActionController.ParameterEncoding = ParameterEncoding;
