import { MockRequest, Utils } from "@blazetrails/rack";

export function envWithParams(
  path = "/",
  params: Record<string, unknown> = {},
  env: Record<string, unknown> = {},
): Record<string, unknown> {
  const method = params.method ?? "GET";
  delete params.method;
  env = { HTTP_VERSION: "1.1", REQUEST_METHOD: `${method}`, ...env };
  return MockRequest.envFor(`${path}?${Utils.buildQuery(params as Record<string, string>)}`, env);
}
