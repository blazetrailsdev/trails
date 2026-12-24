import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { IsolatedExecutionState, isPresent } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { WidgetsController } from "../dummy-app/app/controllers/widgets-controller.js";
import { Widget } from "../dummy-app/app/models.js";
import { teardown } from "../support/teardown.js";

class WidgetsControllerTest extends ControllerTestCase {
  static {
    this.tests(WidgetsController);
  }
}

interface ControllerVersion {
  whodunnit: string | null;
  ip: string | null;
  user_agent: string | null;
}

describe("WidgetsController", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  let tc: WidgetsControllerTest;

  beforeEach(async ({ task }) => {
    tc = new WidgetsControllerTest(task.name);
    await tc.beforeSetup();
    tc.request.env.REMOTE_ADDR = "127.0.0.1";
  });

  afterEach(async () => {
    IsolatedExecutionState.delete("paper_trail");
    await teardown(tc);
  });

  describe("#create", () => {
    describe("with PT enabled", () => {
      it("stores information like IP address in version", async () => {
        await tc.post("create", { params: { widget: { name: "Flugel" } } });
        const widget = tc.assigns("widget") as Widget;
        expect(await widget.versions.length()).toBe(1);
        expect(
          Number(((await widget.versions.last()) as unknown as ControllerVersion).whodunnit),
        ).toBe(153);
        expect(((await widget.versions.last()) as unknown as ControllerVersion).ip).toBe(
          "127.0.0.1",
        );
        expect(((await widget.versions.last()) as unknown as ControllerVersion).user_agent).toBe(
          "Trails Testing",
        );
      });

      it("controller metadata methods should get evaluated", async () => {
        tc.request.env.HTTP_USER_AGENT = "User-Agent";
        await tc.post("create", { params: { widget: { name: "Flugel" } } });
        expect(PaperTrail.request().isEnabled()).toBe(true);
        expect(PaperTrail.request().whodunnit).toBe(153);
        expect(isPresent(PaperTrail.request().controllerInfo)).toBe(true);
        expect(Object.hasOwn(PaperTrail.request().controllerInfo!, "ip")).toBe(true);
        expect(Object.hasOwn(PaperTrail.request().controllerInfo!, "user_agent")).toBe(true);
      });
    });

    describe("with PT disabled", () => {
      it("does not save a version, and metadata is not set", async () => {
        tc.request.env.HTTP_USER_AGENT = "Disable User-Agent";
        await tc.post("create", { params: { widget: { name: "Flugel" } } });
        expect(await (tc.assigns("widget") as Widget).versions.length()).toBe(0);
        expect(PaperTrail.request().isEnabled()).toBe(false);
        expect(PaperTrail.request().whodunnit).toBeNull();
        expect(PaperTrail.request().controllerInfo).toEqual({});
      });
    });
  });

  describe("#destroy", () => {
    it("can be disabled", async () => {
      tc.request.env.HTTP_USER_AGENT = "Disable User-Agent";
      await tc.post("create", { params: { widget: { name: "Flugel" } } });
      const w = tc.assigns("widget") as Widget;
      expect(await w.versions.length()).toBe(0);
      await tc.delete("destroy", { params: { id: w.id } });
      expect(await PaperTrail.Version.withItemKeys("Widget", w.id).size()).toBe(0);
    });

    it("stores information like IP address in version", async () => {
      const w = await Widget.create({ name: "Roundel" });
      expect(await w.versions.length()).toBe(1);
      await tc.delete("destroy", { params: { id: w.id } });
      const widget = tc.assigns("widget") as Widget;
      expect(await widget.versions.length()).toBe(2);
      expect(((await widget.versions.last()) as unknown as ControllerVersion).ip).toBe("127.0.0.1");
      expect(((await widget.versions.last()) as unknown as ControllerVersion).user_agent).toBe(
        "Trails Testing",
      );
      expect(
        Number(((await widget.versions.last()) as unknown as ControllerVersion).whodunnit),
      ).toBe(153);
    });
  });

  describe("#update", () => {
    it("stores information like IP address in version", async () => {
      const w = await Widget.create({ name: "Duvel" });
      expect(await w.versions.length()).toBe(1);
      await tc.put("update", { params: { id: w.id, widget: { name: "Bugle" } } });
      const widget = tc.assigns("widget") as Widget;
      expect(await widget.versions.length()).toBe(2);
      expect(
        Number(((await widget.versions.last()) as unknown as ControllerVersion).whodunnit),
      ).toBe(153);
      expect(((await widget.versions.last()) as unknown as ControllerVersion).ip).toBe("127.0.0.1");
      expect(((await widget.versions.last()) as unknown as ControllerVersion).user_agent).toBe(
        "Trails Testing",
      );
    });

    it("can be disabled", async () => {
      tc.request.env.HTTP_USER_AGENT = "Disable User-Agent";
      await tc.post("create", { params: { widget: { name: "Flugel" } } });
      const w = tc.assigns("widget") as Widget;
      expect(await w.versions.length()).toBe(0);
      await tc.put("update", { params: { id: w.id, widget: { name: "Bugle" } } });
      const widget = tc.assigns("widget") as Widget;
      expect(await widget.versions.length()).toBe(0);
    });
  });
});
