import {
  requestToRackEnvWithBody,
  rackResponseToFetchResponse,
} from "@blazetrails/vite-plugin-trails/runtime";
import { Trails } from "@blazetrails/trailties";

await (await import("../.trails/entry.generated.js")).default();

/**
 * `context.ip` is the address Netlify verified. It replaces the `Client-IP` and `X-Forwarded-For`
 * headers, which can disagree and then fail `ActionDispatch::RemoteIp`'s spoofing check.
 */
export default async function handler(
  request: Request,
  context: { ip: string },
): Promise<Response> {
  const env = await requestToRackEnvWithBody(request);
  delete env.HTTP_CLIENT_IP;
  delete env.HTTP_X_FORWARDED_FOR;
  env.REMOTE_ADDR = context.ip;
  return rackResponseToFetchResponse(await Trails.application.call(env));
}
