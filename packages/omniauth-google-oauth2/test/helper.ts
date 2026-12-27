import { OAuth2 } from "@blazetrails/oauth2";
import { OmniAuth } from "@blazetrails/omniauth";
import { Logger } from "@blazetrails/ruby-compat/logger";
import "../lib/omniauth-google-oauth2.js";

OmniAuth.config().logger = new Logger(null);

type Client = InstanceType<typeof OAuth2.Client>;
type Builder = Parameters<NonNullable<Client["options"]["connectionBuild"]>>[0];

export type Reply = [status: number, headers: Record<string, string>, body: string];
export type Stubs = Record<string, (body: string) => Reply>;

export const json = (body: unknown): Reply => [
  200,
  { "content-type": "application/json" },
  typeof body === "string" ? body : JSON.stringify(body),
];

export function connectionBuild(stubs: Stubs): (builder: Builder) => void {
  return (builder) => {
    builder.request("urlEncoded");
    builder.adapter(async (url, init) => {
      const { pathname } = new URL(url);
      const body = String(init.body ?? "");
      const stub =
        stubs[`${init.method} ${pathname} ${body}`] ?? stubs[`${init.method} ${pathname}`];
      if (stub == null) throw new Error(`no stubbed request for ${init.method} ${url} ${body}`);
      const [status, headers, reply] = stub(body);
      return new Response(reply, { status, headers });
    });
  };
}

export const stubClient = (
  stubs: Stubs = {},
  id = "abc",
  secret = "def",
  options: ConstructorParameters<typeof OAuth2.Client>[2] = {},
): Client => new OAuth2.Client(id, secret, options, connectionBuild(stubs));
