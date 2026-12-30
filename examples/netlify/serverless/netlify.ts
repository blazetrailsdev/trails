import {
  requestToRackEnvWithBody,
  rackResponseToFetchResponse,
} from "@blazetrails/vite-plugin-trails/runtime";
import { Trails } from "@blazetrails/trailties";

await (await import("../.trails/entry.generated.js")).default();

/**
 * `context.ip` is the address Netlify verified. It replaces the `Client-IP`, `X-Forwarded-For` and
 * `Forwarded` headers: `ActionDispatch::RemoteIp` would take a client's own value over it, or raise
 * where two of them disagree.
 */
export default async function handler(
  request: Request,
  context: { ip: string },
): Promise<Response> {
  const env = await requestToRackEnvWithBody(request);
  delete env.HTTP_CLIENT_IP;
  delete env.HTTP_X_FORWARDED_FOR;
  delete env.HTTP_FORWARDED;
  env.REMOTE_ADDR = context.ip;
  return rackResponseToFetchResponse(await Trails.application.call(env));
}
