import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Model } from "@blazetrails/activemodel";
import { Base } from "@blazetrails/activerecord";
import { Task } from "@blazetrails/rake";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Application, Trails } from "@blazetrails/trailties";
import { Kredis, LogSubscriber } from "../lib/kredis.js";

describe("Kredis::Trailtie", () => {
  const connector = () => {
    throw new Error("not connected");
  };

  const root = mkdtempSync(path.join(tmpdir(), "kredis-trailtie-"));

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  beforeAll(async () => {
    class App extends Application {}
    Application.register(App, root);
    const config = Trails.application!.config;
    config.eagerLoad = false;
    config.secretKeyBase = "secret";
    (config as unknown as { kredis: { connector: unknown } }).kredis.connector = connector;
    await Trails.initializeBang();
  });

  it("configures kredis from the application at boot", () => {
    expect(Kredis.configurator).toBe(Trails.application);
    expect(Kredis.connector).toBe(connector);
    expect(LogSubscriber.logger).toBe(Trails.logger);
  });

  it("adds the kredis macros to Active Model and Active Record classes", () => {
    expect(rbObjRespondTo(Model, "kredisList")).toBe(true);
    expect(rbObjRespondTo(Base, "kredisList")).toBe(true);
  });

  it("loads its rake tasks", async () => {
    await Trails.application!.loadTasks();

    expect(Task.isTaskDefined("kredis:install")).toBe(true);
  });

  it("raises for a config that has no file", async () => {
    await expect(Kredis.configuredFor("missing")).rejects.toThrow(
      "No configuration found for missing",
    );
  });
});
