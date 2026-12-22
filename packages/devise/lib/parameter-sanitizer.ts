import { Parameters } from "@blazetrails/actionpack";
import { isPresent, stripHeredoc } from "@blazetrails/activesupport";
import { keys, type Hash } from "@blazetrails/ruby-compat/hash";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { TopLevel, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { Devise } from "./namespaces.js";

type Block = (params: Parameters) => unknown;

interface ResourceClass {
  authenticationKeys: string[] | Record<string, unknown> | Hash<string, unknown>;
}

interface PermitOptions {
  keys?: string[] | null;
  except?: string[] | null;
}

export class ParameterSanitizer {
  static DEFAULT_PERMITTED_ATTRIBUTES: Record<string, string[]> = {
    signIn: ["password", "rememberMe"],
    signUp: ["password", "passwordConfirmation"],
    accountUpdate: ["password", "passwordConfirmation", "currentPassword"],
  };

  /** @internal */
  private _authKeys: string[];
  /** @internal */
  private _params: Parameters;
  /** @internal */
  private _resourceName: string;
  /** @internal */
  private _permitted: Record<string, string[] | Block>;

  /**
   * @inlinedFrom DeviseInvitable::ParameterSanitizer#initialize devise_invitable/v3.1.0/lib/devise_invitable/parameter_sanitizer.rb:31-35
   * @inventedArm if — PERMANENT
   */
  constructor(resourceClass: ResourceClass, resourceName: string, params: Parameters) {
    this._authKeys = this.extractAuthKeys(resourceClass);
    this._params = params;
    this._resourceName = resourceName;
    this._permitted = {};

    for (const [action, keys] of Object.entries(ParameterSanitizer.DEFAULT_PERMITTED_ATTRIBUTES)) {
      this.permit(action, { keys });
    }

    const { DeviseInvitable } = TopLevel;
    if (
      DeviseInvitable !== undefined &&
      isModuleIncluded(new.target, DeviseInvitable.ParameterSanitizer)
    ) {
      this.permit("invite", {
        keys: rbObjRespondTo(resourceClass, "inviteKeyFields")
          ? (resourceClass as unknown as { inviteKeyFields(): string[] }).inviteKeyFields()
          : [],
      });
      this.permit("acceptInvitation", {
        keys: ["password", "passwordConfirmation", "invitationToken"],
      });
    }
  }

  sanitize(action: string): unknown {
    const permissions = this._permitted[action];

    if (rbObjRespondTo(permissions, "call")) {
      return this.castToHash(rbProcCall(permissions, this.defaultParams()));
    } else if (isPresent(permissions)) {
      return this.castToHash(this.permitKeys(this.defaultParams(), permissions as string[]));
    } else {
      return this.unknownActionBang(action);
    }
  }

  permit(action: string, options: PermitOptions | Block = {}, block?: Block): void {
    if (typeof options === "function") [options, block] = [{}, options];
    const { keys = null, except = null } = options;
    if (block !== undefined) {
      this._permitted[action] = block;
    }

    if (isPresent(keys)) {
      this._permitted[action] ??= [...this._authKeys];
      (this._permitted[action] as string[]).push(...keys!);
    }

    if (isPresent(except)) {
      this._permitted[action] ??= [...this._authKeys];
      this._permitted[action] = (this._permitted[action] as string[]).filter(
        (key) => !except!.includes(key),
      );
    }
  }

  /** @internal */
  private castToHash(params: unknown): unknown {
    return params != null && params !== false ? (params as Parameters).toH() : params;
  }

  /** @internal */
  private defaultParams(): Parameters {
    if (this.isHashableResourceParams()) {
      return this._params.fetch(this._resourceName) as Parameters;
    } else {
      return this.emptyParams();
    }
  }

  /** @internal */
  private isHashableResourceParams(): boolean {
    return rbObjRespondTo(this._params.get(this._resourceName), "permit");
  }

  /** @internal */
  private emptyParams(): Parameters {
    return new Parameters({});
  }

  /** @internal */
  private permitKeys(parameters: Parameters, keys: string[]): Parameters {
    return parameters.permit(...keys);
  }

  /** @internal */
  private extractAuthKeys(klass: ResourceClass): string[] {
    const authKeys = klass.authenticationKeys;
    return Array.isArray(authKeys) ? authKeys : keys(authKeys);
  }

  /** @internal */
  private unknownActionBang(action: string): never {
    throw new NotImplementedError(
      stripHeredoc(`        "Devise doesn't know how to sanitize parameters for '${action}'".
        If you want to define a new set of parameters to be sanitized use the
        \`permit\` method first:

          devise_parameter_sanitizer.permit(:${action}, keys: [:param1, :param2, :param3])
`),
    );
  }
}

Devise.ParameterSanitizer = ParameterSanitizer;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    DeviseInvitable?: { ParameterSanitizer?: object };
  }
}
