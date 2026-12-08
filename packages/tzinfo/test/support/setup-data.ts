import { loadPath } from "@blazetrails/tzinfo/data";
import { TZInfo } from "../../lib/tzinfo.js";

Object.assign(TZInfo.loadPath, loadPath);
await TZInfo.DataSources.RubyDataSource.load();
