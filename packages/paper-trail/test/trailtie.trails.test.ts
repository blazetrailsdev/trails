import { afterEach, describe, expect, it } from "vitest";
import "./spec-helper.js";
import { ActiveJob } from "@blazetrails/activejob";
import { Base } from "@blazetrails/activerecord";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { rbModAncestors, constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Trails } from "@blazetrails/trailties";
import { Widget } from "./dummy-app/app/models.js";

type Snapshot = [unknown, unknown, boolean, boolean];

const seen: Snapshot[] = [];

function snapshot(): void {
  const request = PaperTrail.request();
  seen.push([
    request.whodunnit,
    request.controllerInfo,
    request.isEnabled(),
    request.isEnabledForModel(Widget),
  ]);
}

function soil(): void {
  const request = PaperTrail.request();
  request.whodunnit = "Alice";
  request.controllerInfo = { ip: "1" };
  request.disableModel(Widget);
  request.enabled = false;
}

class SoilingJob extends ActiveJob.Base {
  static {
    constSet(TopLevel, "SoilingJob", this);
  }

  override perform(raise = false): void {
    snapshot();
    soil();
    if (raise) throw new Error("boom");
  }
}

const execute = (job: InstanceType<typeof ActiveJob.Base>) =>
  ActiveJob.Base.execute(job.serialize());

const CLEAN: Snapshot = [null, null, true, true];

describe("PaperTrail::Trailtie", () => {
  afterEach(() => {
    seen.length = 0;
    IsolatedExecutionState.delete("paper_trail");
  });

  it("registers the deprecator", () => {
    expect(Trails.application!.deprecators.get("paper_trail")).toBe(PaperTrail.deprecator());
  });

  it("includes the model module in Base once", () => {
    const included = rbModAncestors(Base).filter((mod) => mod === (PaperTrail.Model as never));
    expect(included).toHaveLength(1);
  });

  it("clears the store for the next request on a reused thread, also after a raise", async () => {
    await new Thread(async () => {
      const { executor } = Trails.application!;
      await executor.wrap(async () => {
        snapshot();
        soil();
      });
      await expect(
        executor.wrap(async () => {
          snapshot();
          soil();
          throw new Error("boom");
        }) as Promise<unknown>,
      ).rejects.toThrow("boom");
      await executor.wrap(async () => snapshot());
    }).value();
    expect(seen).toEqual([CLEAN, CLEAN, CLEAN]);
  });

  it("clears the store for the next job on a reused thread, also after a raise", async () => {
    await new Thread(async () => {
      await execute(new SoilingJob());
      await expect(execute(new SoilingJob(true))).rejects.toThrow("boom");
      await execute(new SoilingJob());
    }).value();
    expect(seen).toEqual([CLEAN, CLEAN, CLEAN]);
  });

  it("keeps the request's whodunnit when a job is performed inline inside it", async () => {
    class InlineJob extends ActiveJob.Base {
      static {
        constSet(TopLevel, "InlineJob", this);
      }

      override perform(): void {
        snapshot();
      }
    }
    await new Thread(async () => {
      await Trails.application!.executor.wrap(async () => {
        PaperTrail.request().whodunnit = "Alice";
        await execute(new InlineJob());
        snapshot();
      });
    }).value();
    expect(seen.map(([whodunnit]) => whodunnit)).toEqual(["Alice", "Alice"]);
  });
});
