import type { IntegrationTest } from "@blazetrails/actionpack/testing";
import { ActionController } from "@blazetrails/actionpack";
import { Logger } from "@blazetrails/activesupport";
import { env as ENV, envReplace } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Trails } from "@blazetrails/trailties";
import { afterEach, beforeEach } from "vitest";
import { InertiaRails, type Configuration, type ConfigurationOptions } from "../../lib/index.js";

export async function withForgeryProtection(block: () => unknown): Promise<void> {
  const orig = ActionController.Base.allowForgeryProtection;
  try {
    ActionController.Base.allowForgeryProtection = true;
    await block();
  } finally {
    ActionController.Base.allowForgeryProtection = orig;
  }
}

export function varyHeaderWithoutTrailsAdditions(t: IntegrationTest): string {
  return String(t.response.headers.get("Vary") ?? "")
    .split(/,\s*/)
    .filter((name) => !["Accept", "X-Requested-With", "Sec-Fetch-Site"].includes(name))
    .join(", ");
}

export async function captureLog(block: () => unknown): Promise<string> {
  const io = new StringIO();
  const original = [Trails.logger, ActionController.Base.logger] as const;
  try {
    Trails.logger = ActionController.Base.logger = new Logger(io, { level: Logger.DEBUG }) as never;
    await block();
    return io.string();
  } finally {
    [Trails.logger, ActionController.Base.logger] = original;
  }
}

export async function withEnv(env: Record<string, string>, block: () => unknown): Promise<void> {
  const orig = { ...ENV };
  try {
    envReplace(env);
    await block();
  } finally {
    envReplace(orig);
  }
}

export function withDevtoolsConfig(settings: Record<string, unknown>): void {
  let original: Record<string, unknown>;
  const config = InertiaRails.Devtools!.config() as unknown as Record<string, unknown>;
  beforeEach(() => {
    original = Object.fromEntries(Object.keys(settings).map((name) => [name, config[name]]));
    Object.assign(config, settings);
  });
  afterEach(() => {
    Object.assign(config, original);
  });
}

export function withInertiaConfig(props: ConfigurationOptions): void {
  let origOptions: Record<string, unknown>;
  const config = InertiaRails.configuration() as unknown as {
    _options: Record<string, unknown>;
  } & Configuration;
  beforeEach(() => {
    origOptions = { ...config._options };
    config.mergeBang(new InertiaRails.Configuration!(props));
  });
  afterEach(() => {
    config._options = origOptions;
  });
}
