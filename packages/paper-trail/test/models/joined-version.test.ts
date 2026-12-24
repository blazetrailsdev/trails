import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { minutes } from "@blazetrails/activesupport";
import { JoinedVersion, Widget } from "../dummy-app/app/models.js";
import { FFaker } from "../support/ffaker.js";
import { timeCurrent } from "../support/time.js";

describe("JoinedVersion", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  const widget = () => Widget.createBang({ name: FFaker.Name.name() });
  const version = async () => (await JoinedVersion.first())!;

  describe("default_scope", () => {
    it("expect(described_class.default_scopes).not_to be_empty", () => {
      expect(JoinedVersion.defaultScopes).not.toBeEmpty();
    });
  });

  describe("VersionConcern::ClassMethods", () => {
    beforeEach(async () => {
      await widget();
    });

    describe("#subsequent", () => {
      it("does not raise error when there is a default_scope that joins", async () => {
        await expect(
          (async () => JoinedVersion.subsequent(await version()).first())(),
        ).resolves.not.toThrow();
      });
    });

    describe("#preceding", () => {
      it("does not raise error when there is a default scope that joins", async () => {
        await expect(
          (async () => JoinedVersion.preceding(await version()).first())(),
        ).resolves.not.toThrow();
      });
    });

    describe("#between", () => {
      it("does not raise error when there is a default scope that joins", async () => {
        await expect(
          (async () => JoinedVersion.between(timeCurrent(), minutes(1).fromNow()).first())(),
        ).resolves.not.toThrow();
      });
    });
  });

  describe("#index", () => {
    it("is expected to respond_to(:index)", async () => {
      await JoinedVersion.loadSchema();
      expect(new JoinedVersion()).toRespondTo("index");
    });

    it("does not raise error when there is a default scope that joins", async () => {
      await widget();
      await expect((async () => (await version()).index())()).resolves.not.toThrow();
    });
  });
});
