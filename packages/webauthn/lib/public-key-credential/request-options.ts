import { Options, type OptionsArguments, type PublicKeyDescriptor } from "./options.js";

export interface RequestOptionsArguments extends OptionsArguments {
  rpId?: string | null;
  allowCredentials?: PublicKeyDescriptor[] | null;
  allow?: string | readonly string[] | null;
  userVerification?: string | null;
}

export class RequestOptions extends Options {
  rpId: string | null;
  allow: string | readonly string[] | null;
  userVerification: string | null;
  private readonly _allowCredentials: PublicKeyDescriptor[] | null;

  constructor({
    rpId = null,
    allowCredentials = null,
    allow = null,
    userVerification = null,
    ...keywordArguments
  }: RequestOptionsArguments = {}) {
    super(keywordArguments);

    this.rpId = rpId ?? this.relyingParty.id;
    this._allowCredentials = allowCredentials;
    this.allow = allow;
    this.userVerification = userVerification;
  }

  allowCredentials(): PublicKeyDescriptor[] {
    return this._allowCredentials ?? this.allowCredentialsFromAllow() ?? [];
  }

  /** @internal */
  protected override attributes(): string[] {
    return super.attributes().concat(["allowCredentials", "rpId", "userVerification"]);
  }

  /** @internal */
  protected override defaultExtensions(): Record<string, unknown> {
    const extensions = super.defaultExtensions() ?? {};

    if (this.relyingParty.legacyU2fAppid != null) {
      Object.assign(extensions, { appid: this.relyingParty.legacyU2fAppid });
    }

    return extensions;
  }

  /** @internal */
  private allowCredentialsFromAllow(): PublicKeyDescriptor[] | null {
    if (this.allow != null) {
      return this.asPublicKeyDescriptors(this.allow);
    }
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RequestOptions, null, "WebAuthn::PublicKeyCredential::RequestOptions"]]);
