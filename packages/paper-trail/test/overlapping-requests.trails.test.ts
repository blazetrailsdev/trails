import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import "./spec-helper.js";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { PaperTrail, type VersionRecord } from "@blazetrails/paper-trail";
import type { RackApp } from "@blazetrails/rack";
import { Handler } from "@blazetrails/rackup";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { ApplicationController } from "./dummy-app/app/controllers/application-controller.js";
import { User, Widget } from "./dummy-app/app/models.js";

let arrivals = 0;
let expected = 1;
let openGate: () => void = () => {};
let gate: Promise<void> = Promise.resolve();

function gateOf(count: number): void {
  arrivals = 0;
  expected = count;
  gate = new Promise((resolve) => (openGate = resolve));
}

async function meet(): Promise<void> {
  arrivals += 1;
  if (arrivals === expected) openGate();
  await gate;
}

class OverlapController extends ApplicationController {
  private user: User | null = null;

  override currentUser(): Promise<unknown> {
    return Promise.resolve(this.user);
  }

  protected override async modifyCurrentUser(): Promise<void> {
    await User.loadSchema();
    const id = this.request.headers.get("X-User") as string | null;
    this.user = id == null ? null : new User({ id: Number(id) });
  }

  async create(): Promise<void> {
    const widget = await Widget.createBang({ name: this.params.get("name") });
    await this.render({ plain: String(widget.id) });
  }

  async update(): Promise<void> {
    const widget = await Widget.find(this.params.get("id"));
    await meet();
    await widget.updateBang({ name: this.params.get("name") });
    await this.head(":ok");
  }

  async destroy(): Promise<void> {
    const widget = await Widget.find(this.params.get("id"));
    await widget.destroyBang();
    await this.head(":ok");
  }

  async nested(): Promise<void> {
    const widgets = [
      await Widget.createBang({ name: "one" }),
      await Widget.createBang({ name: "two" }),
    ];
    gateOf(2);
    await Promise.all(
      ["Alice", "Bob"].map((whodunnit, i) =>
        PaperTrail.request({ whodunnit }, async () => {
          await meet();
          await widgets[i].updateBang({ name: `by ${whodunnit}` });
        }),
      ),
    );
    await widgets[0].updateBang({ name: "after" });
    await this.render({ plain: widgets.map((widget) => widget.id).join(",") });
  }
}
constSet(TopLevel, "OverlapController", OverlapController);

async function serving(body: (url: string) => Promise<void>): Promise<void> {
  const Node = (await Handler.get("node")) as typeof Handler.Node;
  const server = await Node.start(Trails.application as unknown as RackApp, {
    Port: 0,
    Host: "127.0.0.1",
  });
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  try {
    await body(`http://127.0.0.1:${port}`);
  } finally {
    await Node.shutdown();
  }
}

async function request(
  url: string,
  method: string,
  user: number | null,
  agent = `agent ${user}`,
): Promise<string> {
  const response = await fetch(url, {
    method,
    headers: { "User-Agent": agent, ...(user == null ? {} : { "X-User": String(user) }) },
  });
  const text = await response.text();
  expect([response.status, response.status === 200 ? "" : text]).toEqual([200, ""]);
  return text;
}

type ControllerVersion = VersionRecord & { user_agent: string | null };

const versionsOf = async (id: unknown) =>
  (await PaperTrail.Version.withItemKeys("Widget", id)
    .order("id")
    .toArray()) as ControllerVersion[];

describe("Overlapping requests", { meta: { versioning: true } }, () => {
  beforeAll(() => {
    const routes = Trails.application!.routes();
    routes.disableClearAndFinalize = true;
    routes.draw(function () {
      this.get("/overlap/nested", { to: "overlap#nested" });
      this.post("/overlap", { to: "overlap#create" });
      this.put("/overlap/:id", { to: "overlap#update" });
      this.delete("/overlap/:id", { to: "overlap#destroy" });
    });
    routes.disableClearAndFinalize = false;
  });

  beforeEach(() => {
    gateOf(1);
  });

  afterEach(async () => {
    await PaperTrail.Version.deleteAll();
    await Widget.deleteAll();
    IsolatedExecutionState.delete("paper_trail");
  });

  it("records each request's own user and controller info", async () => {
    await serving(async (url) => {
      const ids = [
        await request(`${url}/overlap?name=a`, "POST", 1),
        await request(`${url}/overlap?name=b`, "POST", 2),
      ];
      gateOf(2);
      await Promise.all([
        request(`${url}/overlap/${ids[0]}?name=a2`, "PUT", 11),
        request(`${url}/overlap/${ids[1]}?name=b2`, "PUT", 22),
      ]);
      const last = [(await versionsOf(ids[0])).at(-1)!, (await versionsOf(ids[1])).at(-1)!];
      expect(last.map((version) => version.event)).toEqual(["update", "update"]);
      expect(last.map((version) => version.whodunnit)).toEqual(["11", "22"]);
      expect(last.map((version) => version.user_agent)).toEqual(["agent 11", "agent 22"]);
    });
  });

  it("never records another request's user when there are more requests than threads", async () => {
    const users = [1, null, 3, 4, null, 6, 7, 8, null, 10, 11, 12];
    await serving(async (url) => {
      const create = async (user: number | null, i: number) => {
        const id = await request(`${url}/overlap?name=w${i}`, "POST", user, `create ${i}`);
        const [version] = await versionsOf(id);
        expect([version.whodunnit, version.user_agent]).toEqual([
          user == null ? null : String(user),
          `create ${i}`,
        ]);
      };
      for (const [i, user] of users.entries()) await create(user, i);
      await Promise.all(users.map((user, i) => create(user, i + users.length)));
    });
  });

  it("keeps two overlapping request blocks inside one request apart", async () => {
    await serving(async (url) => {
      const [one, two] = (await request(`${url}/overlap/nested`, "GET", 5)).split(",");
      expect((await versionsOf(one)).map((version) => version.whodunnit)).toEqual([
        "5",
        "Alice",
        "5",
      ]);
      expect((await versionsOf(two)).map((version) => version.whodunnit)).toEqual(["5", "Bob"]);
    });
  });

  it("records a create, an update and a destroy through a controller and reifies the last", async () => {
    await serving(async (url) => {
      const id = await request(`${url}/overlap?name=first`, "POST", 1);
      await request(`${url}/overlap/${id}?name=second`, "PUT", 2);
      await request(`${url}/overlap/${id}`, "DELETE", 3);

      const versions = await versionsOf(id);
      expect(versions.map((version) => [version.event, version.whodunnit])).toEqual([
        ["create", "1"],
        ["update", "2"],
        ["destroy", "3"],
      ]);
      const reified = (await versions.at(-1)!.reify()) as Widget;
      expect(reified.name).toBe("second");
      await reified.saveBang();
      expect((await Widget.find(id)).name).toBe("second");
    });
  });
});
