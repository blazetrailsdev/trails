import { ActionDispatch } from "@blazetrails/actionpack";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Common, type CommonHost } from "@blazetrails/warden";

type Request = InstanceType<typeof ActionDispatch.Request>;
type CookieJar = ReturnType<Request["cookieJar"]>;
type Host = Omit<CommonHost, "request" | "_request"> & { request: Request; _request?: Request };

declare module "@blazetrails/warden" {
  interface CommonHost {
    cookies(): CookieJar;
  }
}

rbModDefineMethod(Common, "request", {
  get(this: Host): Request {
    return (this._request ??= new ActionDispatch.Request(this.env));
  },
});

rbModDefineMethod(Common, "resetSessionBang", async function (this: Host): Promise<unknown> {
  return await this.request.resetSession();
});

rbModDefineMethod(Common, "cookies", function (this: Host): CookieJar {
  return this.request.cookieJar();
});
