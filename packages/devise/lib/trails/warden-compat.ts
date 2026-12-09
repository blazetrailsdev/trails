import { ActionDispatch } from "@blazetrails/actionpack";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Common, type CommonHost } from "@blazetrails/warden";

type Request = InstanceType<typeof ActionDispatch.Request>;
type CookieJar = ReturnType<Request["cookieJar"]>;

declare module "@blazetrails/warden" {
  interface CommonHost {
    cookies(): CookieJar;
  }
}

rbModDefineMethod(Common, "request", {
  get(this: CommonHost): Request {
    return ((this as { _request?: Request })._request ??= new ActionDispatch.Request(this.env));
  },
});

rbModDefineMethod(Common, "resetSessionBang", async function (this: CommonHost): Promise<unknown> {
  return await (this.request as unknown as Request).resetSession();
});

rbModDefineMethod(Common, "cookies", function (this: CommonHost): CookieJar {
  return (this.request as unknown as Request).cookieJar();
});
