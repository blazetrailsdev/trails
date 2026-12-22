import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Form } from "@blazetrails/omniauth/form.js";
import { Strategy, type Options, type StrategyHost } from "@blazetrails/omniauth/strategy.js";
import type {
  ClassMethods,
  ClassMethodsHost,
} from "@blazetrails/omniauth/strategy/class-methods.js";
import { Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbInspect,
  rbModToS,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import {
  FetchResponse,
  Memory,
  OpenID as RackOpenID,
  SRegResponse,
  type Response,
  type Store,
  type SuccessResponse,
} from "../../rack/openid.js";

type OpenIDClass = ClassMethodsHost & typeof ClassMethods;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface OpenID extends StrategyHost {}

export class OpenID {
  static readonly AX = {
    email: "http://axschema.org/contact/email",
    name: "http://axschema.org/namePerson",
    nickname: "http://axschema.org/namePerson/friendly",
    firstName: "http://axschema.org/namePerson/first",
    lastName: "http://axschema.org/namePerson/last",
    city: "http://axschema.org/contact/city/home",
    state: "http://axschema.org/contact/state/home",
    website: "http://axschema.org/contact/web/default",
    image: "http://axschema.org/media/image/aspect11",
  };

  /** @internal */
  _openidResponse: Response | null = null;

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as OpenIDClass;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
  }

  dummyApp(): RackApp {
    return async (env: RackEnv): Promise<RackResponse> => {
      const req = new Request(env);
      const rootUri = `${req.scheme}://${req.hostWithPort()}/`;
      let trustRoot: unknown;
      if (rtest(this.options.trustRoot)) {
        if (rbObjRespondTo(this.options.trustRoot, "call")) {
          trustRoot = await rbProcCall(this.options.trustRoot, rootUri);
        } else {
          trustRoot = this.options.trustRoot;
        }
      } else {
        trustRoot = /^(https?:\/\/[^/]+)/m.exec(this.callbackUrl())?.[1] ?? null;
      }

      return [
        401,
        {
          "WWW-Authenticate": RackOpenID.buildHeader({
            identifier: this.identifier(),
            return_to: this.callbackUrl(),
            trust_root: trustRoot,
            required: this.options.required,
            optional: this.options.optional,
            method: "post",
            immediate: this.options.immediate,
          }),
        },
        [],
      ];
    };
  }

  identifier(): unknown {
    let i: unknown = rtest(this.options.identifier)
      ? this.options.identifier
      : this.request().params[String(this.options.identifierParam)];
    if (i === "") i = null;
    return i ?? null;
  }

  async requestPhase(): Promise<unknown> {
    return rtest(this.identifier()) ? await this.start() : this.getIdentifier();
  }

  async start(): Promise<unknown> {
    const openid = new RackOpenID(this.dummyApp(), this.options.get("store") as Store | null);
    const response = await openid.call(this.env);
    const openidResponse = this.env["rack.openid.response"];
    if (
      openidResponse instanceof RackOpenID.MissingResponse ||
      openidResponse instanceof RackOpenID.TimeoutResponse
    ) {
      return await this.failBang("connection-failed");
    } else {
      return response;
    }
  }

  getIdentifier(): unknown {
    const f = new Form({ title: "OpenID Authentication" });
    f.labelField("OpenID Identifier", this.options.identifierParam as string);
    f.inputField("url", this.options.identifierParam as string);
    return f.toResponse();
  }

  async callbackPhase(): Promise<unknown> {
    const openidResponse = await this.openidResponse();
    if (!(openidResponse != null && openidResponse.status === "success"))
      return await this.failBang("invalid-credentials");
    return await rbCallSuper(this, OpenID.prototype.callbackPhase);
  }

  async openidResponse(): Promise<Response | null> {
    if (this._openidResponse == null) {
      const openid = new RackOpenID(
        async (_env) => [200, {}, []],
        this.options.get("store") as Store | null,
      );
      await openid.call(this.env);
      this._openidResponse = hashDelete(this.env, "rack.openid.response") as Response | null;
    }
    return this._openidResponse;
  }

  async sregUserInfo(): Promise<Record<string, unknown>> {
    const sreg = SRegResponse.fromSuccessResponse((await this.openidResponse()) as SuccessResponse);
    if (sreg == null) return {};
    return Object.fromEntries(
      Object.entries({
        email: sreg.get("email"),
        name: sreg.get("fullname"),
        location: sreg.get("postcode"),
        nickname: sreg.get("nickname"),
      }).filter(([_k, v]) => !(v == null || v === "")),
    );
  }

  async axUserInfo(): Promise<Record<string, unknown>> {
    const ax = FetchResponse.fromSuccessResponse((await this.openidResponse()) as SuccessResponse);
    if (ax == null) return {};
    return Object.fromEntries(
      Object.entries({
        email: ax.getSingle(AX.email),
        firstName: ax.getSingle(AX.firstName),
        lastName: ax.getSingle(AX.lastName),
        name: strip(
          ax.getSingle(AX.name) ??
            [ax.getSingle(AX.firstName), ax.getSingle(AX.lastName)].join(" "),
        ),
        location:
          rbFArray(ax.getSingle(AX.city)).length > 0 && rbFArray(ax.getSingle(AX.state)).length > 0
            ? `${ax.getSingle(AX.city)}, ${ax.getSingle(AX.state)}`
            : null,
        nickname: ax.getSingle(AX.nickname),
        urls:
          rbFArray(ax.getSingle(AX.website)).length > 0
            ? { Website: rbFArray(ax.getSingle(AX.website))[0] }
            : null,
      })
        .map(([k, v]): [string, unknown] => [k, rbFArray(v)[0] ?? null])
        .filter(([_k, v]) => !(v == null || v === "")),
    );
  }
}

const { AX } = OpenID;

include(OpenID, Strategy);
const klass = OpenID as unknown as OpenIDClass;

klass.option("name", "open-id");
klass.option("required", [AX.email, AX.name, AX.firstName, AX.lastName, "email", "fullname"]);
klass.option("optional", [
  AX.nickname,
  AX.city,
  AX.state,
  AX.website,
  AX.image,
  "postcode",
  "nickname",
]);
klass.option("immediate", false);
klass.option("trustRoot", (_rootUri: string) => null);
klass.option("store", new Memory());
klass.option("identifier", null);
klass.option("identifierParam", "openid_url");
klass.option("trustRoot", null);

klass.uid(async function (this: object) {
  return (await (this as OpenID).openidResponse())!.displayIdentifier;
});

klass.info(async function (this: object) {
  const self = this as OpenID;
  return { ...(await self.sregUserInfo()), ...(await self.axUserInfo()) };
});

klass.extra(async function (this: object) {
  return { response: await (this as OpenID).openidResponse() };
});

type OpenIDStrategy = typeof OpenID;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let OpenID: OpenIDStrategy;
  }
}

Strategies.OpenID = OpenID;

OmniAuth.config().addCamelization("openid", "OpenID");
OmniAuth.config().addCamelization("open_id", "OpenID");
OmniAuth.config().addCamelization("open-id", "OpenID");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => OpenID, null, "OmniAuth::Strategies::OpenID"]]);
