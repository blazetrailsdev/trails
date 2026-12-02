import { Task } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { ViteAssets } from "@blazetrails/vite-assets";

await ViteAssets.installTasks();
if (
  await File.isExistAsync(
    File.join(Dir.pwd(), "node_modules", ViteAssets.FRAMEWORK_PACKAGES["trails"], "package.json"),
  )
)
  (await Task.get("vite:verify_install")).enhance(["environment"]);
