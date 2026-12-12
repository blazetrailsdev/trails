import { beforeEach, describe, expect, it } from "vitest";
import {
  ActiveSupportJSON,
  parseJsonTimes,
  setParseJsonTimes,
  useZone,
} from "@blazetrails/activesupport";
import { availableLocales, setAvailableLocales, setLocale } from "@blazetrails/i18n";
import {
  assertEqual,
  assertKindOf,
  assertNil,
} from "@blazetrails/activesupport/testing/assertions";
import { freezeTime } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import "./helper.js";
import { GidJob } from "./jobs/gid-job.js";
import { UnknownJobClassError } from "../lib/core.js";
import { HelloJob } from "./jobs/hello-job.js";
import { Person } from "./models/person.js";
import { JobBuffer } from "./support/job-buffer.js";

describe("JobSerializationTest", () => {
  let person: Person;

  beforeEach(() => {
    JobBuffer.clear();
    person = Person.find(5);
  });

  it("serialize job with gid", async () => {
    await GidJob.performLater(person);
    assertEqual("Person with ID: 5", JobBuffer.lastValue());
  });

  it("serialize includes current locale", () => {
    assertEqual("en", new HelloJob().serialize()["locale"]);
  });

  it("a deserialized job keeps its locale even if I18n.locale changes", () => {
    const oldLocales = availableLocales();
    try {
      setAvailableLocales(["en", "es"]);
      setLocale("es");
      const payload = new HelloJob().serialize();
      assertEqual("es", payload["locale"]);

      setLocale("en");

      const newJob = new HelloJob();
      newJob.deserialize(payload);

      assertEqual("es", newJob.serialize()["locale"]);
    } finally {
      setAvailableLocales(oldLocales);
    }
  });

  it("keeps scheduled_at around after deserialization if data doesnt include it", () => {
    freezeTime();

    const currentTime = Time.now();

    const job = new HelloJob();
    const serializedJob = job.serialize();
    job.set({ waitUntil: currentTime });

    job.deserialize(serializedJob);

    assertEqual(currentTime, job.scheduledAt);
  });

  it("deserializes enqueued_at when ActiveSupport.parse_json_times is true", () => {
    freezeTime();

    useZone("US/Eastern", () => {
      withParseJsonTimes(true, () => {
        const currentTime = Time.now();

        const job = new HelloJob();
        const serializedJob = job.serialize();
        const payload = ActiveSupportJSON.decode(ActiveSupportJSON.encode(serializedJob));

        const newJob = new HelloJob();
        newJob.deserialize(payload as Record<string, unknown>);

        assertEqual(currentTime, newJob.enqueuedAt);
      });
    });
  });

  it("deserializes scheduled_at when ActiveSupport.parse_json_times is true", () => {
    freezeTime();

    useZone("US/Eastern", () => {
      withParseJsonTimes(true, () => {
        const currentTime = Time.now();

        const job = new HelloJob();
        job.scheduledAt = currentTime;
        const serializedJob = job.serialize();
        const payload = ActiveSupportJSON.decode(ActiveSupportJSON.encode(serializedJob));

        const newJob = new HelloJob();
        newJob.deserialize(payload as Record<string, unknown>);

        assertEqual(currentTime, newJob.scheduledAt);
      });
    });
  });

  it("serialize and deserialize are symmetric", () => {
    freezeTime();

    const h1 = new HelloJob("Rafael");
    const h2 = HelloJob.deserialize(h1.serialize());
    assertEqual(h1.serialize(), h2.serialize());

    const payload = JSON.stringify(h2.serialize());
    const h3 = HelloJob.deserialize(JSON.parse(payload));
    assertEqual(h2.serialize(), h3.serialize());
  });

  it("deserialize raises a specific exception on unknown `job_class`", () => {
    const payload = new HelloJob().serialize();

    payload["job_class"] = "IDontExist";
    expect(() => HelloJob.deserialize(payload)).toThrow(UnknownJobClassError);
  });

  it("deserialize sets locale", () => {
    const job = new HelloJob();
    job.deserialize({ locale: "es" });
    assertEqual("es", job.locale);
  });

  it("deserialize sets default locale", () => {
    const job = new HelloJob();
    job.deserialize({});
    assertEqual("en", job.locale);
  });

  it("serialize stores provider_job_id", () => {
    const job = new HelloJob();
    assertNil(job.serialize()["provider_job_id"]);

    job.providerJobId = "some value set by adapter";
    assertEqual(job.providerJobId, job.serialize()["provider_job_id"]);
  });

  it("serialize stores the current timezone", () => {
    useZone("Hawaii", () => {
      const job = new HelloJob();
      assertEqual("Hawaii", job.serialize()["timezone"]);
    });
  });

  it("serializes and deserializes enqueued_at with full precision", () => {
    freezeTime();

    const serialized = new HelloJob().serialize();
    assertKindOf(String, serialized["enqueued_at"]);

    const enqueuedAt = HelloJob.deserialize(serialized).enqueuedAt;
    assertKindOf(Time, enqueuedAt);
    assertEqual(Time.now().utc(), enqueuedAt);
  });

  it("serializes and deserializes scheduled_at as Time", () => {
    freezeTime();
    const currentTime = Time.now();

    const job = new HelloJob();
    job.scheduledAt = currentTime;
    const serializedJob = job.serialize();
    assertKindOf(String, serializedJob["enqueued_at"]);
    assertEqual(currentTime.utc().iso8601(9), serializedJob["enqueued_at"]);

    const deserializedJob = new HelloJob();
    deserializedJob.deserialize(serializedJob);
    assertEqual(currentTime, deserializedJob.scheduledAt);

    assertEqual(job.serialize(), deserializedJob.serialize());
  });
});

function withParseJsonTimes<T>(value: boolean, fn: () => T): T {
  const oldValue = parseJsonTimes;
  setParseJsonTimes(value);
  try {
    return fn();
  } finally {
    setParseJsonTimes(oldValue);
  }
}
