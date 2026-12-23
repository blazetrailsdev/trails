import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
export const LogStash = {
  name: "LogStash",
  Inputs: { name: "LogStash::Inputs" },
  Outputs: { name: "LogStash::Outputs" },
  Filters: { name: "LogStash::Filters" },
  Search: { name: "LogStash::Search" },
  Config: { name: "LogStash::Config" },
  File: { name: "LogStash::File" },
  Web: { name: "LogStash::Web" },
  Util: { name: "LogStash::Util" },
  PluginMixins: { name: "LogStash::PluginMixins" },

  SHUTDOWN: "shutdown",
};

constSet(TopLevel, "LogStash", LogStash);
