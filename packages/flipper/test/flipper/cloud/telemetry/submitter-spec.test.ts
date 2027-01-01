import { EOFError } from "@blazetrails/ruby-compat/eof-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { HTTPBadResponse, HTTPHeaderSyntaxError } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbObjAsString, rbObjId } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Process } from "@blazetrails/ruby-compat/process";
import { runtime, runtimeVersion } from "@blazetrails/ruby-compat/process-adapter";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { RUBY_PLATFORM } from "@blazetrails/ruby-compat/ruby-platform";
import { Socket, SocketError } from "@blazetrails/ruby-compat/socket";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { beforeEach, describe, expect, it } from "vitest";
import { Configuration } from "../../../../lib/cloud/configuration.js";
import type { BackoffPolicy } from "../../../../lib/cloud/telemetry/backoff-policy.js";
import { Metric } from "../../../../lib/cloud/telemetry/metric.js";
import { Submitter } from "../../../../lib/cloud/telemetry/submitter.js";
import { Flipper } from "../../../../lib/flipper.js";
import { FakeBackoffPolicy } from "../../../support/fake-backoff-policy.js";
import { stubRequest } from "../../../support/webmock.js";

const TELEMETRY = "https://www.flippercloud.io/adapter/telemetry";

describe("Flipper::Cloud::Telemetry::Submitter", () => {
  let cloudConfiguration: Configuration;
  let fakeBackoffPolicy: FakeBackoffPolicy;
  let subject: Submitter;

  beforeEach(() => {
    cloudConfiguration = new Configuration({ token: "asdf" });
    fakeBackoffPolicy = new FakeBackoffPolicy();
    subject = new Submitter(cloudConfiguration, { backoffPolicy: fakeBackoffPolicy });
  });

  describe("#initialize", () => {
    it("works with cloud_configuration", () => {
      const submitter = new Submitter(cloudConfiguration);
      expect(submitter.cloudConfiguration).toBe(cloudConfiguration);
    });
  });

  describe("#call", () => {
    const enabledMetrics = new Hash<Metric, number>();
    enabledMetrics.set(new Metric("search", true, 1696793160), 10);
    enabledMetrics.set(new Metric("search", false, 1696793161), 15);
    enabledMetrics.set(new Metric("plausible", true, 1696793162), 25);
    enabledMetrics.set(new Metric("administrator", true, 1696793164), 1);
    enabledMetrics.set(new Metric("administrator", false, 1696793164), 24);

    it("does not submit blank metrics", async () => {
      expect(await subject.call(new Hash())).toBeNull();
    });

    it("submits present metrics", async () => {
      const expectedBody = {
        request_id: subject.requestId,
        enabled_metrics: [
          { key: "search", time: 1696793160, result: true, value: 10 },
          { key: "search", time: 1696793160, result: false, value: 15 },
          { key: "plausible", time: 1696793160, result: true, value: 25 },
          { key: "administrator", time: 1696793160, result: true, value: 1 },
          { key: "administrator", time: 1696793160, result: false, value: 24 },
        ],
      };
      const expectedHeaders = {
        accept: "application/json",
        "client-engine": runtime(),
        "client-hostname": Socket.gethostname(),
        "client-language": "typescript",
        "client-language-version": runtimeVersion(),
        "client-pid": rbObjAsString(Process.pid),
        "client-platform": RUBY_PLATFORM(),
        "client-thread": rbObjAsString(rbObjId(Thread.current())),
        "content-encoding": "gzip",
        "content-type": "application/json",
        "flipper-cloud-token": "asdf",
        "schema-version": "V1",
        "user-agent": `Flipper HTTP Adapter v${Flipper.VERSION}`,
      };
      stubRequest("POST", TELEMETRY, {
        with: {
          headers: expectedHeaders,
          body: (requestBody) => {
            const gunzipped = Flipper.Typecast.fromGzip(requestBody as Uint8Array);
            const body = Flipper.Typecast.fromJson(gunzipped);
            return rbEqual(body, expectedBody);
          },
        },
        body: "{}",
      });
      await subject.call(enabledMetrics);
    });

    it("defaults backoff_policy", () => {
      stubRequest("POST", TELEMETRY, { status: 429, body: "{}" }, { body: "{}" });
      const instance = new Submitter(cloudConfiguration);
      const backoffPolicy = instance.backoffPolicy as BackoffPolicy;
      expect(backoffPolicy.minTimeoutMs).toEqual(30_000);
      expect(backoffPolicy.maxTimeoutMs).toEqual(120_000);
    });

    it("tries 10 times by default", async () => {
      stubRequest("POST", TELEMETRY, { status: 500, body: "{}" });
      await subject.call(enabledMetrics);
      expect(fakeBackoffPolicy.retries).toEqual(4);
    });

    for (const [name, errorClass] of [
      ["EOFError", EOFError],
      ["Errno::ECONNABORTED", Errno.ECONNABORTED],
      ["Errno::ECONNREFUSED", Errno.ECONNREFUSED],
      ["Errno::ECONNRESET", Errno.ECONNRESET],
      ["Errno::EHOSTUNREACH", Errno.EHOSTUNREACH],
      ["Errno::EINVAL", Errno.EINVAL],
      ["Errno::ENETUNREACH", Errno.ENETUNREACH],
      ["Errno::ENOTSOCK", Errno.ENOTSOCK],
      ["Errno::EPIPE", Errno.EPIPE],
      ["Errno::ETIMEDOUT", Errno.ETIMEDOUT],
      ["Net::HTTPBadResponse", HTTPBadResponse],
      ["Net::HTTPHeaderSyntaxError", HTTPHeaderSyntaxError],
      ["Net::ProtocolError", Net.ProtocolError],
      ["Net::ReadTimeout", Net.ReadTimeout],
      ["OpenSSL::SSL::SSLError", OpenSSL.SSL.SSLError],
      ["SocketError", SocketError],
      ["Timeout::Error", Timeout.Error],
    ] as [string, new () => Error][]) {
      it(`retries on ${name}`, async () => {
        stubRequest("POST", TELEMETRY, { raise: new errorClass() });
        await subject.call(enabledMetrics);
        expect(fakeBackoffPolicy.retries).toEqual(4);
      });
    }

    it("retries on 429", async () => {
      stubRequest(
        "POST",
        TELEMETRY,
        { status: 429, body: "{}" },
        { status: 429, body: "{}" },
        { body: "{}" },
      );
      await subject.call(enabledMetrics);
      expect(fakeBackoffPolicy.retries).toEqual(2);
    });

    it("retries on 500", async () => {
      stubRequest(
        "POST",
        TELEMETRY,
        { status: 500, body: "{}" },
        { status: 503, body: "{}" },
        { status: 502, body: "{}" },
        { body: "{}" },
      );
      await subject.call(enabledMetrics);
      expect(fakeBackoffPolicy.retries).toEqual(3);
    });
  });
});
