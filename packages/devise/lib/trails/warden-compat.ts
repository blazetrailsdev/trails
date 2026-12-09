import { ActionDispatch } from "@blazetrails/actionpack";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Common, type CommonHost } from "@blazetrails/warden";

type Request = InstanceType<typeof ActionDispatch.Request>;
export type CookieJar = ReturnType<Request["cookieJar"]>;
type Host = CommonHost & { request(): Request };

rbModDefineMethod(Common, "request", function (this: CommonHost): Request {
  return ((this as { _request?: Request })._request ??= new ActionDispatch.Request(this.env));
});

rbModDefineMethod(Common, "resetSessionBang", async function (this: Host): Promise<unknown> {
  return await this.request().resetSession();
});

rbModDefineMethod(Common, "cookies", function (this: Host): unknown {
  return this.request().cookieJar();
});
