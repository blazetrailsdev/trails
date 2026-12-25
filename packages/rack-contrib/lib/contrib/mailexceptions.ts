import { Mail, type Message } from "@blazetrails/mail";
import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { excToS } from "@blazetrails/ruby-compat/exc-to-s";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  rbObjAsString,
  rbObjClassname,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { env as ENV, getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";

type SmtpSettings = Record<string, unknown>;
type Input = { read(): string | Uint8Array | null; rewind?(): unknown };

interface MailExceptionsConfig {
  to: string | string[] | null;
  from: string | string[];
  subject: string;
  smtp: SmtpSettings | null;
}

interface TemplateBinding {
  exception: Error;
  env: RackEnv;
  extractBody(env: RackEnv): string | null;
}

export class MailExceptions {
  static readonly TEMPLATE = ({ exception, env, extractBody }: TemplateBinding): string => {
    const body = extractBody(env);
    return `A ${rbObjClassname(exception)} occured: ${excToS(exception)}
${
  body == null
    ? ""
    : `

===================================================================
Request Body:
===================================================================

${body.replace(/(?<=^|\n)(?!(?<=\n)$)/g, "  ")}
`
}

===================================================================
Rack Environment:
===================================================================

  PID:                     ${getProcessAdapter().pid()}
  PWD:                     ${Dir.pwd()}

  ${Object.entries(env)
    .sort((a, b) => cmp(a[0], b[0])!)
    .map(([k, v]) => {
      if (k === "HTTP_AUTHORIZATION" && typeof v === "string" && /^Basic /m.test(v)) {
        v = "Basic *filtered*";
      }
      return format("%-25s%p", `${k}:`, v);
    })
    .join("\n  ")}

${
  excBacktrace(exception) == null
    ? ""
    : `
===================================================================
Backtrace:
===================================================================

  ${excBacktrace(exception)!.join("\n  ")}
`
}
`;
  };

  readonly config: MailExceptionsConfig;
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _template: (binding: TemplateBinding) => string;
  /** @internal */
  private _testMode: boolean;

  /** @missingRailsCall new — PERMANENT */
  constructor(app: RackApp, block?: (mail: MailExceptions) => void) {
    this._app = app;
    this.config = {
      to: null,
      from: ENV["USER"] ?? "rack@localhost",
      subject: "[exception] %s",
      smtp: {
        address: "localhost",
        domain: "localhost",
        port: 25,
        authentication: "login",
        userName: null,
        password: null,
      },
    };
    this._template = MailExceptions.TEMPLATE;
    this._testMode = false;
    if (block !== undefined) block(this);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    let response: RackResponse;
    try {
      response = (await rbProcCall(this._app, env)) as RackResponse;
    } catch (boom) {
      if (throwDataP(boom) || (boom instanceof Exception && !(boom instanceof StandardError)))
        throw boom;
      await this.sendNotification(boom as Error, env);
      throw boom;
    }
    const [status, headers, body] = response;
    if (rtest(env["mail.exception"])) {
      await this.sendNotification(env["mail.exception"] as Error, env);
    }
    return [status, headers, body];
  }

  to(value: string | string[] | null): string | string[] | null {
    return (this.config.to = value);
  }

  from(value: string | string[]): string | string[] {
    return (this.config.from = value);
  }

  subject(value: string): string {
    return (this.config.subject = value);
  }

  smtp(settings: SmtpSettings | false | null = {}): SmtpSettings | null {
    if (settings) {
      return Object.assign(this.config.smtp!, settings);
    } else {
      return (this.config.smtp = null);
    }
  }

  enableTestMode(): boolean {
    return (this._testMode = true);
  }

  disableTestMode(): boolean {
    return (this._testMode = false);
  }

  /** @internal */
  protected generateMail(exception: Error, env: RackEnv): Message {
    return Mail.new({
      from: this.config.from,
      to: this.config.to,
      subject: format(this.config.subject, excToS(exception)),
      body: this._template({ exception, env, extractBody: (env) => this.extractBody(env) }),
      charset: "UTF-8",
    });
  }

  /** @internal */
  protected async sendNotification(exception: Error, env: RackEnv): Promise<Message> {
    const mail = this.generateMail(exception, env);
    if (this._testMode) {
      mail.deliveryMethod("test");
    } else if (this.config.smtp) {
      const smtp = this.config.smtp;
      const address = smtp.server;
      delete smtp.server;
      if (rtest(address)) smtp.address = address;
      mail.deliveryMethod("smtp", smtp);
    } else {
      mail.deliveryMethod("sendmail");
    }
    await mail.deliverBang();
    env["mail.sent"] = true;
    return mail;
  }

  /** @internal */
  protected extractBody(env: RackEnv): string | null {
    const io = env["rack.input"] as Input | null | undefined;
    if (io == null) return null;
    if (rbObjRespondTo(io, "rewind")) io.rewind!();
    const body = io.read();
    if (body == null) return null;
    return body instanceof Uint8Array ? strNew(body) : rbObjAsString(body);
  }
}

Rack.MailExceptions = MailExceptions;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    MailExceptions?: typeof MailExceptions;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MailExceptions, null, "Rack::MailExceptions"]]);
