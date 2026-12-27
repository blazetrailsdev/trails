import { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat/file";
import { Kernel, rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { sprintf } from "@blazetrails/ruby-compat/kernel-format";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { rbObjAsString, rbObjId, TopLevel } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { rbStrToI } from "@blazetrails/ruby-compat/string/convert";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { rbAutoloadStr } from "@blazetrails/ruby-compat/variable";
import { Configuration } from "./configuration.js";
import type { Message } from "./message.js";
import type { Part } from "./part.js";
import type { Retriever, RetrieverOptions } from "./network/retriever-methods/base.js";

type RetrieverArgs = [options?: RetrieverOptions | null, block?: (email: Message) => unknown];

type RetrieverMethod = Retriever & {
  find(...args: RetrieverArgs): unknown;
  deleteAll(...args: unknown[]): unknown;
  connection(block?: (...args: unknown[]) => unknown): unknown;
};

export interface MailConstants {
  Message: typeof Message;
  Part: typeof Part;
  SMTP: typeof import("./network/delivery-methods/smtp.js").SMTP;
  Sendmail: typeof import("./network/delivery-methods/sendmail.js").Sendmail;
  Exim: typeof import("./network/delivery-methods/exim.js").Exim;
  FileDelivery: typeof import("./network/delivery-methods/file-delivery.js").FileDelivery;
  SMTPConnection: typeof import("./network/delivery-methods/smtp-connection.js").SMTPConnection;
  TestMailer: typeof import("./network/delivery-methods/test-mailer.js").TestMailer;
  LoggerDelivery: typeof import("./network/delivery-methods/logger-delivery.js").LoggerDelivery;
  Retriever: typeof import("./network/retriever-methods/base.js").Retriever;
  TestRetriever: typeof import("./network/retriever-methods/test-retriever.js").TestRetriever;
  POP3: typeof import("./network/retriever-methods/pop3.js").POP3;
  IMAP: typeof import("./network/retriever-methods/imap.js").IMAP;
  Parsers?: typeof import("./parsers.js");
  YAML: typeof import("./yaml.js").YAML;
  VERSION: typeof import("./version.js").VERSION;
  Matchers?: typeof import("./matchers/attachment-matchers.js").Matchers;
  BccField: typeof import("./fields/bcc-field.js").BccField;
  CcField: typeof import("./fields/cc-field.js").CcField;
  CommentsField: typeof import("./fields/comments-field.js").CommentsField;
  ContentDescriptionField: typeof import("./fields/content-description-field.js").ContentDescriptionField;
  ContentDispositionField: typeof import("./fields/content-disposition-field.js").ContentDispositionField;
  ContentIdField: typeof import("./fields/content-id-field.js").ContentIdField;
  ContentLocationField: typeof import("./fields/content-location-field.js").ContentLocationField;
  ContentTransferEncodingField: typeof import("./fields/content-transfer-encoding-field.js").ContentTransferEncodingField;
  ContentTypeField: typeof import("./fields/content-type-field.js").ContentTypeField;
  DateField: typeof import("./fields/date-field.js").DateField;
  FromField: typeof import("./fields/from-field.js").FromField;
  InReplyToField: typeof import("./fields/in-reply-to-field.js").InReplyToField;
  KeywordsField: typeof import("./fields/keywords-field.js").KeywordsField;
  MessageIdField: typeof import("./fields/message-id-field.js").MessageIdField;
  MimeVersionField: typeof import("./fields/mime-version-field.js").MimeVersionField;
  OptionalField: typeof import("./fields/optional-field.js").OptionalField;
  ReceivedField: typeof import("./fields/received-field.js").ReceivedField;
  ReferencesField: typeof import("./fields/references-field.js").ReferencesField;
  ReplyToField: typeof import("./fields/reply-to-field.js").ReplyToField;
  ResentBccField: typeof import("./fields/resent-bcc-field.js").ResentBccField;
  ResentCcField: typeof import("./fields/resent-cc-field.js").ResentCcField;
  ResentDateField: typeof import("./fields/resent-date-field.js").ResentDateField;
  ResentFromField: typeof import("./fields/resent-from-field.js").ResentFromField;
  ResentMessageIdField: typeof import("./fields/resent-message-id-field.js").ResentMessageIdField;
  ResentSenderField: typeof import("./fields/resent-sender-field.js").ResentSenderField;
  ResentToField: typeof import("./fields/resent-to-field.js").ResentToField;
  ReturnPathField: typeof import("./fields/return-path-field.js").ReturnPathField;
  SenderField: typeof import("./fields/sender-field.js").SenderField;
  SubjectField: typeof import("./fields/subject-field.js").SubjectField;
  ToField: typeof import("./fields/to-field.js").ToField;
  CommonField: typeof import("./fields/common-field.js").CommonField;
  CommonAddressField: typeof import("./fields/common-address-field.js").CommonAddressField;
  CommonMessageIdField: typeof import("./fields/common-message-id-field.js").CommonMessageIdField;
  CommonDateField: typeof import("./fields/common-date-field.js").CommonDateField;
  NamedUnstructuredField: typeof import("./fields/named-unstructured-field.js").NamedUnstructuredField;
  StructuredField: typeof import("./fields/structured-field.js").StructuredField;
  NamedStructuredField: typeof import("./fields/named-structured-field.js").NamedStructuredField;
  Envelope: typeof import("./envelope.js").Envelope;
  ParameterHash: typeof import("./fields/parameter-hash.js").ParameterHash;
  UnstructuredField: typeof import("./fields/unstructured-field.js").UnstructuredField;
  "new"(...args: unknown[]): Message;
  read(filename: string): Promise<Message>;
  readFromString(mailAsString: string): Message;
  deliver(...args: unknown[]): Promise<Message>;
  defaults(block: (this: Configuration) => unknown): unknown;
  deliveryMethod(): unknown;
  retrieverMethod(): RetrieverMethod;
  find(...args: RetrieverArgs): unknown;
  findAndDelete(...args: RetrieverArgs): unknown;
  first(...args: RetrieverArgs): unknown;
  last(...args: RetrieverArgs): unknown;
  all(...args: RetrieverArgs): unknown;
  deleteAll(...args: unknown[]): unknown;
  connection(block?: (...args: unknown[]) => unknown): unknown;
  RANDOM_TAG: string;
  randomTag(): string;
  somethingRandom(): number | bigint;
  uniq(): number | bigint;
  registerObserver(observer: DeliveryObserver): void;
  unregisterObserver(observer: DeliveryObserver): void;
  registerInterceptor(interceptor: DeliveryInterceptor): void;
  unregisterInterceptor(interceptor: DeliveryInterceptor): void;
  informObservers(mail: Message): void;
  informInterceptors(mail: Message): void;
  deliveryInterceptors(): DeliveryInterceptor[];
  /** @internal */
  _deliveryNotificationObservers: DeliveryObserver[];
  /** @internal */
  _deliveryInterceptors: DeliveryInterceptor[];
  /** @noRailsEquivalent PERMANENT */
  loadPath: Record<string, () => Promise<unknown>>;
  registerAutoload(name: string, path: string): void;
  eagerAutoloadBang(): Promise<void>;
}

export interface DeliveryObserver {
  deliveredEmail(mail: Message): unknown;
}

export interface DeliveryInterceptor {
  deliveringEmail(mail: Message): unknown;
}

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

const autoloads: Record<string, string> = {};

export const Mail: MailConstants = {
  loadPath: {
    "mail/multibyte/unicode_tables": () => import("./multibyte/unicode-tables.js"),
  },

  registerAutoload(name: string, path: string) {
    autoloads[name] = path;
    rbAutoloadStr(Mail, name, path);
  },

  async eagerAutoloadBang() {
    for (const path of Object.values(autoloads)) await Kernel.require(path);
  },

  RANDOM_TAG: "%x%x_%x%x%d%x",

  _deliveryNotificationObservers: [],
  _deliveryInterceptors: [],

  new(...args: unknown[]) {
    const block = typeof args.at(-1) === "function" ? args.pop() : undefined;
    return rbClassNewInstance(Mail.Message, args, block);
  },

  defaults(block: (this: Configuration) => unknown) {
    return block.call(Configuration.instance());
  },

  deliveryMethod() {
    return Configuration.instance().deliveryMethod();
  },

  retrieverMethod() {
    return Configuration.instance().retrieverMethod() as RetrieverMethod;
  },

  find(...args: RetrieverArgs) {
    return Mail.retrieverMethod().find(...args);
  },

  findAndDelete(...args: RetrieverArgs) {
    return Mail.retrieverMethod().findAndDelete(...args);
  },

  first(...args: RetrieverArgs) {
    return Mail.retrieverMethod().first(...args);
  },

  last(...args: RetrieverArgs) {
    return Mail.retrieverMethod().last(...args);
  },

  all(...args: RetrieverArgs) {
    return Mail.retrieverMethod().all(...args);
  },

  async read(filename: string): Promise<Message> {
    return Mail.new(await File.openAsync(filename, "rb", (f) => f.readAsync()));
  },

  async deliver(...args: unknown[]) {
    const block = typeof args.at(-1) === "function" ? args.pop() : undefined;
    const mail = block === undefined ? Mail.new(args) : Mail.new(args, block);
    await mail.deliver();
    return mail;
  },

  deleteAll(...args: unknown[]) {
    return Mail.retrieverMethod().deleteAll(...args);
  },

  readFromString(mailAsString: string): Message {
    return Mail.new(mailAsString);
  },

  connection(block?: (...args: unknown[]) => unknown) {
    return Mail.retrieverMethod().connection(block);
  },

  registerObserver(observer: DeliveryObserver) {
    if (!Mail._deliveryNotificationObservers.includes(observer)) {
      Mail._deliveryNotificationObservers.push(observer);
    }
  },

  unregisterObserver(observer: DeliveryObserver) {
    for (let i = Mail._deliveryNotificationObservers.indexOf(observer); i !== -1;) {
      Mail._deliveryNotificationObservers.splice(i, 1);
      i = Mail._deliveryNotificationObservers.indexOf(observer);
    }
  },

  registerInterceptor(interceptor: DeliveryInterceptor) {
    if (!Mail._deliveryInterceptors.includes(interceptor)) {
      Mail._deliveryInterceptors.push(interceptor);
    }
  },

  unregisterInterceptor(interceptor: DeliveryInterceptor) {
    for (let i = Mail._deliveryInterceptors.indexOf(interceptor); i !== -1;) {
      Mail._deliveryInterceptors.splice(i, 1);
      i = Mail._deliveryInterceptors.indexOf(interceptor);
    }
  },

  informObservers(mail: Message) {
    for (const observer of Mail._deliveryNotificationObservers) observer.deliveredEmail(mail);
  },

  informInterceptors(mail: Message) {
    for (const interceptor of Mail._deliveryInterceptors) interceptor.deliveringEmail(mail);
  },

  deliveryInterceptors() {
    return Mail._deliveryInterceptors;
  },

  /** @internal */
  randomTag(): string {
    const t = Time.now();
    return sprintf(
      Mail.RANDOM_TAG,
      t.toI(),
      t.tvUsec,
      Process.pid,
      Math.abs(Number(rbObjId(Thread.current))),
      Mail.uniq(),
      kernelRand(255),
    );
  },

  /** @internal */
  somethingRandom(): number | bigint {
    const random = (Number(rbObjId(Thread.current)) * Number(kernelRand(255))) / Time.now().toF();
    return rbStrToI(rbObjAsString(random).slice(-3));
  },

  /** @internal */
  uniq(): number | bigint {
    return (_uniq = BigInt(_uniq) + 1n);
  },
} as unknown as MailConstants;

TopLevel.Mail = Mail;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Mail?: typeof Mail;
  }
}

let _uniq: number | bigint = Mail.somethingRandom();
