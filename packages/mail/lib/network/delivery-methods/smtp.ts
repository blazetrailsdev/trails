import { Mail } from "../../mail.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { block } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SMTP as NetSMTP } from "@blazetrails/net-smtp";
import { SMTPConnection } from "./smtp-connection.js";
import type { Message } from "../../message.js";

export class SMTP {
  settings: Record<string, unknown>;

  static readonly DEFAULTS: Record<string, unknown> = {
    address: "localhost",
    port: 25,
    domain: "localhost.localdomain",
    userName: null,
    password: null,
    authentication: null,
    enableStarttls: null,
    enableStarttlsAuto: null,
    opensslVerifyMode: null,
    ssl: null,
    tls: null,
    openTimeout: 5,
    readTimeout: 5,
  };

  constructor(values: Record<string, unknown>) {
    this.settings = { ...SMTP.DEFAULTS, ...values };
  }

  async deliverBang(mail: Message): Promise<unknown> {
    const response = await this.startSmtpSession(
      block((smtp: NetSMTP) =>
        new SMTPConnection({ connection: smtp, returnResponse: true }).deliverBang(mail),
      ),
    );

    return this.settings.returnResponse ? response : this;
  }

  /** @internal */
  private isSettingProvided(k: string): boolean {
    return this.settings[k] != null;
  }

  /** @internal */
  private smtpStarttls(): "auto" | "always" | false {
    if (this.isSmtpTls()) return false;

    if (this.isSettingProvided("enableStarttls") && this.settings.enableStarttls !== false) {
      switch (this.settings.enableStarttls) {
        case "auto":
          return "auto";
        case "always":
          return "always";
        default:
          return "always";
      }
    } else {
      if (this.isSettingProvided("enableStarttlsAuto")) {
        return this.settings.enableStarttlsAuto !== false ? "auto" : false;
      } else {
        return this.isSettingProvided("enableStarttls") ? false : "auto";
      }
    }
  }

  /** @internal */
  private isSmtpTls(): boolean {
    return (
      (this.isSettingProvided("tls") && this.settings.tls !== false) ||
      (this.isSettingProvided("ssl") && this.settings.ssl !== false)
    );
  }

  /** @internal */
  private startSmtpSession(block: (smtp: NetSMTP) => unknown): Promise<unknown> {
    return this.buildSmtpSession().start(
      this.settings.domain,
      this.settings.userName,
      this.settings.password,
      this.settings.authentication,
      block,
    );
  }

  /** @internal */
  private buildSmtpSession(): NetSMTP {
    const { enableStarttls, enableStarttlsAuto } = this.settings;
    if (
      this.isSmtpTls() &&
      ((enableStarttls != null && enableStarttls !== false) ||
        (enableStarttlsAuto != null && enableStarttlsAuto !== false))
    ) {
      throw new ArgumentError(
        ":enable_starttls and :tls are mutually exclusive. Set :tls if you're on an SMTPS connection. Set :enable_starttls if you're on an SMTP connection and using STARTTLS for secure TLS upgrade.",
      );
    }

    const smtp = new NetSMTP(this.settings.address as string, this.settings.port as number);
    if (this.isSmtpTls()) {
      smtp.disableStarttls();
      smtp.enableTls(this.sslContext());
    } else {
      smtp.disableTls();

      switch (this.smtpStarttls()) {
        case "always":
          smtp.enableStarttls(this.sslContext());
          break;
        case "auto":
          smtp.enableStarttlsAuto(this.sslContext());
          break;
        default:
          smtp.disableStarttls();
      }
    }

    if (this.settings.openTimeout != null && this.settings.openTimeout !== false)
      smtp.openTimeout = this.settings.openTimeout as number;
    if (this.settings.readTimeout != null && this.settings.readTimeout !== false)
      smtp.readTimeout = this.settings.readTimeout as number;
    return smtp;
  }

  /** @internal */
  private sslContext(): ReturnType<typeof NetSMTP.defaultSslContext> {
    let opensslVerifyMode = this.settings.opensslVerifyMode;

    if (typeof opensslVerifyMode === "string") {
      opensslVerifyMode = (OpenSSL.SSL as Record<string, unknown>)[
        `VERIFY_${opensslVerifyMode.toUpperCase()}`
      ];
    }

    const context = NetSMTP.defaultSslContext();
    if (opensslVerifyMode != null && opensslVerifyMode !== false)
      context.verifyMode = opensslVerifyMode as number;
    if (this.settings.caPath != null && this.settings.caPath !== false)
      context.caPath = this.settings.caPath as string;
    if (this.settings.caFile != null && this.settings.caFile !== false)
      context.caFile = this.settings.caFile as string;
    return context;
  }
}

Mail.SMTP = SMTP;
