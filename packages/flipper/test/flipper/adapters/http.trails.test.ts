import { createServer, type IncomingMessage } from "node:http";
import { runtime, runtimeVersion } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { expect, it } from "vitest";
import { Http } from "../../../lib/adapters/http.js";
import { Flipper } from "../../../lib/flipper.js";

it("redacts credentials in debug_output, names its host and escapes a key by code point", async () => {
  const requests: IncomingMessage[] = [];
  const server = createServer((req, res) => {
    requests.push(req);
    res.end('{"gates":[{"key":"groups","value":["admins"]}]}');
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const debugOutput = new StringIO();
  const adapter = new Http({
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/`,
    headers: { "flipper-cloud-token": 'super"secret\\token' },
    basicAuthUsername: "user",
    basicAuthPassword: "pass",
    debugOutput,
  });
  const gates = await adapter.get(new Flipper.Feature("a/b 😀", adapter));
  await new Promise((resolve) => server.close(resolve));
  expect([...(gates.groups as Set<string>)]).toEqual(["admins"]);
  expect(requests[0].url).toBe("/api/features/a%2Fb%20%F0%9F%98%80");
  expect(requests[0].headers).toMatchObject({
    "flipper-cloud-token": 'super"secret\\token',
    authorization: `Basic ${btoa("user:pass")}`,
    "client-language": "typescript",
    "client-language-version": runtimeVersion(),
    "client-engine": runtime(),
  });
  const output = debugOutput.string();
  expect(output).toContain("Flipper-Cloud-Token: [REDACTED]\\r\\n");
  expect(output).toContain("Authorization: [REDACTED]\\r\\n");
  expect(output).not.toMatch(/secret|dXNlcjpwYXNz/);
});
