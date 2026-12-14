import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { cmp, type Comparable } from "@blazetrails/ruby-compat/comparable";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { binaryBytes, binaryString } from "@blazetrails/ruby-compat/io";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import {
  rbFSend,
  rbInspect,
  rbModName,
  rbObjAsString,
  rbObjId,
  rbObjInstanceVariables,
  rbObjIvarGet,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { byteslice } from "@blazetrails/ruby-compat/string/byte-methods";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { forceEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { rstrip, strip } from "@blazetrails/ruby-compat/string/method-table";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { constGet } from "@blazetrails/ruby-compat/variable";
import * as Constants from "./constants.js";
import type { CommonField } from "./fields/common-field.js";
import { Mail } from "./mail.js";
import { Utilities } from "./utilities.js";

type FieldClassName = Exclude<
  Extract<keyof typeof Mail, `${string}Field`>,
  | "OptionalField"
  | "UnstructuredField"
  | "NamedUnstructuredField"
  | "StructuredField"
  | "NamedStructuredField"
  | "CommonField"
  | "CommonAddressField"
  | "CommonDateField"
  | "CommonMessageIdField"
>;

type FieldClass = (typeof Mail)[FieldClassName];

const STRUCTURED_FIELDS =
  "bcc cc content-description content-disposition content-id content-location content-transfer-encoding content-type date from in-reply-to keywords message-id mime-version received references reply-to resent-bcc resent-cc resent-date resent-from resent-message-id resent-sender resent-to return-path sender to".split(
    " ",
  );

const FIELD_ORDER_LOOKUP: Record<string, number> = Object.assign(
  Object.create(null) as Record<string, number>,
  Object.fromEntries(
    "return-path received resent-date resent-from resent-sender resent-to resent-cc resent-bcc resent-message-id date from sender reply-to to cc bcc message-id in-reply-to references subject comments keywords mime-version content-type content-transfer-encoding content-location content-disposition content-description"
      .split(" ")
      .map((name, index) => [name, index]),
  ),
);

type FieldClassNames = {
  to: "ToField";
  cc: "CcField";
  bcc: "BccField";
  message_id: "MessageIdField";
  in_reply_to: "InReplyToField";
  references: "ReferencesField";
  subject: "SubjectField";
  date: "DateField";
  from: "FromField";
  sender: "SenderField";
  reply_to: "ReplyToField";
  resent_date: "ResentDateField";
  resent_from: "ResentFromField";
  resent_sender: "ResentSenderField";
  resent_to: "ResentToField";
  resent_cc: "ResentCcField";
  resent_bcc: "ResentBccField";
  resent_message_id: "ResentMessageIdField";
  return_path: "ReturnPathField";
  mime_version: "MimeVersionField";
  content_transfer_encoding: "ContentTransferEncodingField";
  content_type: "ContentTypeField";
  content_disposition: "ContentDispositionField";
  content_id: "ContentIdField";
  content_description: "ContentDescriptionField";
  content_location: "ContentLocationField";
};

/** @noRailsEquivalent PERMANENT */
export type FieldFor<N> = N extends keyof FieldClassNames
  ? (Field & InstanceType<(typeof Mail)[FieldClassNames[N]]>) | null
  : Field | Field[] | null;

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class Field implements Comparable {
  static readonly STRUCTURED_FIELDS = STRUCTURED_FIELDS;

  static readonly KNOWN_FIELDS = [...STRUCTURED_FIELDS, "comments", "subject"];

  static readonly FIELDS_MAP: Record<string, FieldClassName> = Object.assign(
    Object.create(null) as Record<string, FieldClassName>,
    {
      to: "ToField",
      cc: "CcField",
      bcc: "BccField",
      "message-id": "MessageIdField",
      "in-reply-to": "InReplyToField",
      references: "ReferencesField",
      subject: "SubjectField",
      comments: "CommentsField",
      keywords: "KeywordsField",
      date: "DateField",
      from: "FromField",
      sender: "SenderField",
      "reply-to": "ReplyToField",
      "resent-date": "ResentDateField",
      "resent-from": "ResentFromField",
      "resent-sender": "ResentSenderField",
      "resent-to": "ResentToField",
      "resent-cc": "ResentCcField",
      "resent-bcc": "ResentBccField",
      "resent-message-id": "ResentMessageIdField",
      "return-path": "ReturnPathField",
      received: "ReceivedField",
      "mime-version": "MimeVersionField",
      "content-transfer-encoding": "ContentTransferEncodingField",
      "content-description": "ContentDescriptionField",
      "content-disposition": "ContentDispositionField",
      "content-type": "ContentTypeField",
      "content-id": "ContentIdField",
      "content-location": "ContentLocationField",
    } as const,
  );

  static readonly FIELD_NAME_MAP: Record<string, string> = Object.assign(
    Object.create(null) as Record<string, string>,
    {
      to: "To",
      cc: "Cc",
      bcc: "Bcc",
      "message-id": "Message-ID",
      "in-reply-to": "In-Reply-To",
      references: "References",
      subject: "Subject",
      comments: "Comments",
      keywords: "Keywords",
      date: "Date",
      from: "From",
      sender: "Sender",
      "reply-to": "Reply-To",
      "resent-date": "Resent-Date",
      "resent-from": "Resent-From",
      "resent-sender": "Resent-Sender",
      "resent-to": "Resent-To",
      "resent-cc": "Resent-Cc",
      "resent-bcc": "Resent-Bcc",
      "resent-message-id": "Resent-Message-ID",
      "return-path": "Return-Path",
      received: "Received",
      "mime-version": "MIME-Version",
      "content-transfer-encoding": "Content-Transfer-Encoding",
      "content-description": "Content-Description",
      "content-disposition": "Content-Disposition",
      "content-type": "Content-Type",
      "content-id": "Content-ID",
      "content-location": "Content-Location",
    } as const,
  );

  static FieldError = class FieldError extends StandardError {};

  static ParseError = class ParseError extends Field.FieldError {
    element: unknown;
    value: unknown;
    reason: unknown;

    constructor(element: unknown, value: unknown, reason: unknown) {
      const value_ = new.target.prototype.toUtf8(value);
      const reason_ = new.target.prototype.toUtf8(reason);
      const [elementS, valueS, reasonS] = [element, value_, reason_].map((x) => {
        const str: unknown = rbObjAsString(x);
        return str instanceof Uint8Array ? new TextDecoder().decode(str) : str;
      });
      super(`${elementS} can not parse |${valueS}|: ${reasonS}`);
      this.element = element;
      this.value = value_;
      this.reason = reason_;
    }

    /** @internal */
    toUtf8(text: unknown): unknown {
      if (text instanceof Uint8Array || typeof text === "string") {
        return forceEncoding(rbObjDup(text), Encoding.UTF_8);
      } else {
        return text;
      }
    }
  };

  static NilParseError = class NilParseError extends Field.ParseError {
    constructor(element: unknown) {
      super(element, null, "nil is invalid");
    }
  };

  static IncompleteParseError = class IncompleteParseError extends Field.ParseError {
    constructor(element: unknown, originalText: Uint8Array, unparsedIndex: number) {
      const parsedText = forceEncoding(
        byteslice(originalText, new Range(0, unparsedIndex, true))!,
        Encoding.UTF_8,
      );
      super(element, originalText, `Only able to parse up to ${rbInspect(parsedText)}`);
    }
  };

  static SyntaxError = class SyntaxError extends Field.FieldError {};

  static parse(
    field: string | Uint8Array,
    charset: string | Encoding | null = "utf-8",
  ): Field | null {
    const split = Field.split(field);
    const [name, value] = Array.isArray(split) ? split : [split, null];
    if (name != null && value != null) {
      return new this(name, value, charset);
    }
    return null;
  }

  static split(
    rawField: string | Uint8Array,
  ): [string, string | Uint8Array] | string | Uint8Array | null {
    const binary = rawField instanceof Uint8Array;
    const scan = binary ? binaryString(rawField) : rawField;
    try {
      if (scan.includes(Constants.COLON)) {
        const [first, value] = stringSplit(scan, Constants.COLON, 2);
        const name = rstrip(first);
        if (new RegExp(`^${Constants.FIELD_NAME.source}$`).test(name)) {
          return [rstrip(name), binary ? binaryBytes(strip(value)) : strip(value)];
        } else {
          warn(
            `WARNING: Ignoring unparsable header ${rbInspect(rawField)}: invalid header name syntax: ${rbInspect(name)}`,
          );
          return null;
        }
      } else {
        return binary ? binaryBytes(strip(scan)) : strip(scan);
      }
    } catch (error) {
      const e = error as Error;
      warn(
        `WARNING: Ignoring unparsable header ${rbInspect(rawField)}: ${e.constructor.name}: ${e.message}`,
      );
      return null;
    }
  }

  static fieldClassFor(name: unknown): FieldClass | undefined {
    const className = Field.FIELDS_MAP[rbObjAsString(name).toLowerCase()];
    return className != null ? (constGet(Mail, className) as FieldClass) : undefined;
  }

  static readonly FIELD_ORDER_LOOKUP = FIELD_ORDER_LOOKUP;

  /** @internal */
  private _name: string;
  /** @internal */
  private _unparsedValue: unknown;
  /** @internal */
  private _charset: string | Encoding | null;
  /** @internal */
  private _field: CommonField | null = null;
  /** @internal */
  private _fieldOrderId: number | null = null;

  constructor(name: string, value: unknown = null, charset: string | Encoding | null = "utf-8") {
    if (name.includes(Constants.COLON)) {
      throw new ArgumentError(
        "Passing an unparsed header field to Mail::Field.new is not supported in Mail 2.8.0+. Use Mail::Field.parse instead.",
      );
    } else if (Utilities.isBlank(value)) {
      this._name = name;
      this._unparsedValue = null;
      this._charset = charset;
    } else {
      this._name = name;
      this._unparsedValue = value;
      this._charset = charset;
    }
    const klass = (this.constructor as typeof Field).fieldClassFor(this._name);
    this._name = klass != null ? klass.NAME : this._name;
  }

  get unparsedValue(): unknown {
    return this._unparsedValue;
  }

  get field(): CommonField {
    return (this._field ??= this.createField(this._name, this._unparsedValue, this._charset));
  }

  set field(field: CommonField) {
    this._field = field;
  }

  get name(): string {
    return this._name;
  }

  get value(): string | unknown[] {
    return this.field.value;
  }

  set value(val: unknown) {
    this._field = this.createField(this.name, val, this._charset);
  }

  toString(): string {
    return this.field.toString();
  }

  inspect(): string {
    const ivars = rbObjInstanceVariables(this)
      .filter((ivar) => rbObjIvarGet(this, ivar) != null || !/field/.test(ivar))
      .map((ivar) => `${ivar.replace("@_", "@")}=${rbInspect(rbObjIvarGet(this, ivar))}`);
    const id = (BigInt(rbObjId(this)) * 2n).toString(16);
    return `#<${rbModName(this.constructor)} 0x${id} ${ivars.join(" ")}>`;
  }

  same(other: unknown): boolean {
    return (
      other instanceof (this.constructor as typeof Field) &&
      Utilities.matchToS(other.name, this.name)
    );
  }

  equals(other: unknown): boolean {
    return this.same(other) && Utilities.matchToS((other as Field).value, this.value);
  }

  /** @missingRailsArgs casecmp — PERMANENT */
  isResponsibleFor(fieldName: unknown): boolean {
    return casecmp(rbObjAsString(this.name), rbObjAsString(fieldName)) === 0;
  }

  compareTo(other: unknown): number | null {
    return cmp(this.fieldOrderId(), (other as Field).fieldOrderId());
  }

  fieldOrderId(): number {
    return (this._fieldOrderId ??= fetch(
      FIELD_ORDER_LOOKUP,
      rbObjAsString(this.name).toLowerCase(),
      100,
    ));
  }

  methodMissing(name: string, ...args: unknown[]): unknown {
    return rbFSend(this.field, name, ...args);
  }

  respondToMissing(methodName: string, _includePrivate: boolean): boolean {
    return rbObjRespondTo(this.field, methodName);
  }

  /** @internal */
  private createField(
    name: string,
    value: unknown,
    charset: string | Encoding | null,
  ): CommonField {
    try {
      return this.parseField(name, value, charset);
    } catch (e) {
      if (!(e instanceof Field.ParseError)) throw e;
      const field = new Mail.UnstructuredField(name, value);
      field.errors.push([name, value, e]);
      return field;
    }
  }

  /** @internal */
  private parseField(name: string, value: unknown, charset: string | Encoding | null): CommonField {
    if (typeof value === "string") value = this.unfold(value);
    if (value instanceof Uint8Array) {
      value = forceEncoding(binaryBytes(this.unfold(binaryString(value))), rbObjEncoding(value));
    }

    const klass = (this.constructor as typeof Field).fieldClassFor(name);
    if (klass != null) {
      return klass.parse(value, charset);
    } else {
      return Mail.OptionalField.parse(name, value, charset);
    }
  }

  /** @internal */
  private unfold(string: string): string {
    return string.replace(Constants.UNFOLD_WS, "$1");
  }
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface Field {
  readonly errors: unknown[];
  readonly charset: unknown;
  isSingular(): boolean;
  encoded(): string;
  decoded(): unknown;
}

Object.setPrototypeOf(
  Field.prototype,
  new Proxy(Object.create(Object.prototype) as object, {
    get(target, name, receiver: Field) {
      if (
        typeof name !== "string" ||
        PROTOCOL_PROBES.has(name) ||
        !Object.hasOwn(receiver, "_field")
      ) {
        return Reflect.get(target, name, receiver);
      }
      if (name in target) return Reflect.get(target, name, receiver);
      if (!receiver.respondToMissing(name, false)) return undefined;
      const value = Reflect.get(receiver.field, name, receiver.field) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => receiver.methodMissing(name, ...args);
    },
    set(target, name, value, receiver: Field) {
      if (
        typeof name === "string" &&
        Object.hasOwn(receiver, "_field") &&
        receiver.respondToMissing(name, false)
      ) {
        return Reflect.set(receiver.field, name, value, receiver.field);
      }
      return Reflect.set(target, name, value, receiver);
    },
  }),
);
