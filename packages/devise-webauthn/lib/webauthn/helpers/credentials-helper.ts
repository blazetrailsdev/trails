import type { Base, FormBuilder, OutputBuffer } from "@blazetrails/actionview";
import type { tagBuilder } from "@blazetrails/actionview/helpers/tag-helper.js";
import type { SafeBuffer } from "@blazetrails/activesupport";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { Devise } from "../../namespaces.js";

type View = Base & { outputBuffer: OutputBuffer };
type Options = Record<string, unknown>;
type FormBlock = (form: FormBuilder) => unknown;
type WebauthnTagBuilder = Record<
  "webauthnCreate" | "webauthnGet",
  (options: { data: { optionsUrl: string } }, block: () => unknown) => Promise<SafeBuffer>
>;

export class CredentialsHelper {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @inventedArm if — PERMANENT */
  async passkeyCreationFormFor(
    this: View,
    resourceOrResourceName: unknown,
    options: Options | FormBlock = {},
    block?: FormBlock,
  ): Promise<SafeBuffer> {
    if (typeof options === "function") [options, block] = [{}, options];
    return await this.formWith(
      { ...options, url: this.passkeysPath(resourceOrResourceName), method: "post" },
      async (f) =>
        await (this.tag() as ReturnType<typeof tagBuilder> & WebauthnTagBuilder).webauthnCreate(
          { data: { optionsUrl: this.passkeyRegistrationOptionsPath(resourceOrResourceName) } },
          async () => {
            this.concat(
              f.hiddenField("publicKeyCredential", { data: { webauthnTarget: "response" } }),
            );
            this.concat(await this.capture(block!, f));
          },
        ),
    );
  }

  /** @inventedArm if — PERMANENT */
  async loginWithPasskeyFormFor(
    this: View,
    resourceOrResourceName: unknown,
    options: Options | FormBlock = {},
    block?: FormBlock,
  ): Promise<SafeBuffer> {
    if (typeof options === "function") [options, block] = [{}, options];
    const scope = Devise.Mapping!.findScopeBang(resourceOrResourceName);

    return await this.formWith(
      { ...options, scope, url: this.sessionPath(resourceOrResourceName), method: "post" },
      async (f) =>
        await (this.tag() as ReturnType<typeof tagBuilder> & WebauthnTagBuilder).webauthnGet(
          { data: { optionsUrl: this.passkeyAuthenticationOptionsPath(resourceOrResourceName) } },
          async () => {
            this.concat(
              this.hiddenFieldTag("publicKeyCredential", null, {
                data: { webauthnTarget: "response" },
              }),
            );
            this.concat(await this.capture(block!, f));
          },
        ),
    );
  }

  /** @inventedArm if — PERMANENT */
  async securityKeyCreationFormFor(
    this: View,
    resourceOrResourceName: unknown,
    options: Options | FormBlock = {},
    block?: FormBlock,
  ): Promise<SafeBuffer> {
    if (typeof options === "function") [options, block] = [{}, options];
    return await this.formWith(
      {
        ...options,
        url: this.secondFactorWebauthnCredentialsPath(resourceOrResourceName),
        method: "post",
      },
      async (f) =>
        await (this.tag() as ReturnType<typeof tagBuilder> & WebauthnTagBuilder).webauthnCreate(
          { data: { optionsUrl: this.securityKeyRegistrationOptionsPath(resourceOrResourceName) } },
          async () => {
            this.concat(
              f.hiddenField("publicKeyCredential", { data: { webauthnTarget: "response" } }),
            );
            this.concat(await this.capture(block!, f));
          },
        ),
    );
  }

  /** @inventedArm if — PERMANENT */
  async loginWithSecurityKeyFormFor(
    this: View,
    resourceOrResourceName: unknown,
    options: Options | FormBlock = {},
    block?: FormBlock,
  ): Promise<SafeBuffer> {
    if (typeof options === "function") [options, block] = [{}, options];
    return await this.formWith(
      {
        ...options,
        url: this.twoFactorAuthenticationPath(resourceOrResourceName),
        method: "post",
      },
      async (f) =>
        await (this.tag() as ReturnType<typeof tagBuilder> & WebauthnTagBuilder).webauthnGet(
          {
            data: { optionsUrl: this.securityKeyAuthenticationOptionsPath(resourceOrResourceName) },
          },
          async () => {
            this.concat(
              f.hiddenField("publicKeyCredential", { data: { webauthnTarget: "response" } }),
            );
            this.concat(await this.capture(block!, f));
          },
        ),
    );
  }
}

constSet(Devise.Webauthn, "CredentialsHelper", CredentialsHelper);

type HelperMethods = {
  [Name in keyof CredentialsHelper]: (
    resourceOrResourceName: unknown,
    ...args: [options: Options, block: FormBlock] | [block: FormBlock]
  ) => Promise<SafeBuffer>;
};

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Base extends HelperMethods {}
}
