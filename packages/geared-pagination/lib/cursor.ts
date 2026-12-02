import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { ActiveSupportJSON, isPresent } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { fetch } from "@blazetrails/ruby-compat/hash";

type Values = Record<string, unknown>;

export class Cursor {
  static fromParam(key: string | null | undefined): Cursor {
    try {
      return isPresent(key) ? (this.decode(key!) ?? new this()) : new this();
    } catch (error) {
      if (error instanceof ArgumentError || error instanceof SyntaxError) return new this();
      throw error;
    }
  }

  static decode(key: string): Cursor | null {
    const attributes = ActiveSupportJSON.decode(Base64.urlsafeDecode64(key)) as Values | null;
    if (attributes) {
      const { page_number: pageNumber, values } = attributes as {
        page_number?: number;
        values?: Values;
      };
      return new this({ pageNumber, values });
    }
    return null;
  }

  static encode({
    pageNumber = 1,
    values = {},
  }: { pageNumber?: number; values?: Values } = {}): string {
    return Base64.urlsafeEncode64(ActiveSupportJSON.encode({ page_number: pageNumber, values }));
  }

  readonly values: Values;
  private _pageNumber: number;

  constructor({ pageNumber = 1, values = {} }: { pageNumber?: number; values?: Values } = {}) {
    this._pageNumber = pageNumber;
    this.values = values;
  }

  pageNumber(): number {
    return this._pageNumber > 0 ? this._pageNumber : 1;
  }

  fetch(attribute: string): unknown {
    return fetch(this.values, attribute);
  }

  isInclude(attribute: string): boolean {
    return Object.hasOwn(this.values, attribute);
  }
}

GearedPaginationSeat.Cursor = Cursor;
