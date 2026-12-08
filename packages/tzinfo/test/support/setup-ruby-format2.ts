import { loadPath } from "../tzinfo-data2/load-path.js";
import { DataSource, TZInfo } from "../../lib/tzinfo.js";

Object.assign(TZInfo.loadPath, loadPath);
await TZInfo.DataSources.RubyDataSource.load();
DataSource.set("ruby");
