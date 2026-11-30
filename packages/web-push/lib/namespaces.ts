import { TopLevel, constSet } from "@blazetrails/ruby-compat";

export const WebPush = { name: "WebPush" } as { name: string } & Record<string, unknown>;
constSet(TopLevel, "WebPush", WebPush);
