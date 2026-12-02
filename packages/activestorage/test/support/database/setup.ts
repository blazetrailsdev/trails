import "./test-env.js";
import { Pathname } from "@blazetrails/ruby-compat";
import { afterAll } from "vitest";
import { Base as ActiveJobBase } from "@blazetrails/activejob";
import {
  runLoadHooks,
  setTrailsRoot,
  EnvironmentInquirer,
  NullLogger,
  TopLevel,
} from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { GlobalID } from "@blazetrails/globalid";
import { Configuration } from "@blazetrails/trailties/trailtie/configuration";
import { ActiveRecord, Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Application } from "@blazetrails/trailties";
import { Trailtie as ActiveSupportRailtie } from "@blazetrails/trailties/trailties/active-support";
import { Trailtie as ActiveRecordRailtie } from "@blazetrails/trailties/trailties/active-record";
import { Trailtie as GlobalIDRailtie } from "@blazetrails/trailties/trailties/global-id";
import { Trailtie as ActionViewRailtie } from "@blazetrails/trailties/trailties/action-view";
import { Trailtie as ActionControllerRailtie } from "@blazetrails/trailties/trailties/action-controller";
import { File, Dir } from "@blazetrails/ruby-compat";
import "../../../lib/constants.generated.js";
import { ImageMagick } from "../../../lib/analyzer/image-analyzer/image-magick.js";
import { Vips } from "../../../lib/analyzer/image-analyzer/vips.js";
import { VideoAnalyzer } from "../../../lib/analyzer/video-analyzer.js";
import { AudioAnalyzer } from "../../../lib/analyzer/audio-analyzer.js";
import { MuPDFPreviewer } from "../../../lib/previewer/mupdf-previewer.js";
import { PopplerPDFPreviewer } from "../../../lib/previewer/poppler-pdf-previewer.js";
import { VideoPreviewer } from "../../../lib/previewer/video-previewer.js";
import { Attachment } from "../../../lib/app/models/active-storage/attachment.js";
import { ActiveStorage } from "../../../lib/active-storage.js";
import { Engine } from "../../../lib/engine.js";
import { Current } from "../../../lib/app/models/active-storage/current.js";
import "../../../lib/service/configurator.js";
import { Service } from "../../../lib/service.js";
import {
  KEY_PREFIX,
  REAL_BACKEND_NAMES,
  SERVICE_CONFIGURATIONS,
} from "../service-configurations.js";
import { ActiveStorageCreateUsers } from "./create-users-migration.js";
import { ActiveStorageCreateGroups } from "./create-groups-migration.js";

ActiveStorage.logger = new NullLogger();
ActiveJobBase.queueAdapter = "test";
ActiveStorage.analyzers = [Vips, ImageMagick, VideoAnalyzer, AudioAnalyzer];
ActiveStorage.previewers = [PopplerPDFPreviewer, MuPDFPreviewer, VideoPreviewer];

const envName = String(ActiveRecord.ConnectionHandling.DEFAULT_ENV());

const configuration = new Configuration();
TopLevel.Trails = {
  ...TopLevel.Trails,
  env: TopLevel.Trails?.env ?? new EnvironmentInquirer(envName),
  root: () => new Pathname(File.expandPath("..", import.meta.dirname)),
  application: {
    routes: () => app.routes(),
    envConfig: () => ({}),
    credentials: () => app.credentials(),
    get executor() {
      return app.executor;
    },
  },
  configuration: {
    generators: configuration.appGenerators.bind(configuration),
    activeStorage: {
      service: "local",
      serviceConfigurations: {
        ...SERVICE_CONFIGURATIONS,
        local: { service: "Disk", root: File.join(Dir.tmpdir(), "active_storage_blobs") },
        local_public: {
          service: "Disk",
          root: File.join(Dir.tmpdir(), "active_storage_public_blobs"),
          public: true,
        },
        disk_mirror_1: { service: "Disk", root: Dir.mktmpdir("active_storage_tests_1") },
        disk_mirror_2: { service: "Disk", root: Dir.mktmpdir("active_storage_tests_2") },
        disk_mirror_3: { service: "Disk", root: Dir.mktmpdir("active_storage_tests_3") },
        mirror: {
          service: "Mirror",
          primary: "local",
          mirrors: ["disk_mirror_1", "disk_mirror_2", "disk_mirror_3"],
        },
      },
    },
  },
} as unknown as typeof TopLevel.Trails;

class Dummy extends Application {}
Application.register(Dummy, import.meta.dirname);
export const app = Dummy.instance();
app.config.setRoot(TopLevel.Trails!.root()!);
app.config.loadDefaults("8.0");
setTrailsRoot(TopLevel.Trails!.root()!.toString());
const configurations = Base.configurations();

for (const railtie of [
  ActiveSupportRailtie,
  ActiveRecordRailtie,
  GlobalIDRailtie,
  ActionViewRailtie,
  ActionControllerRailtie,
  Engine,
]) {
  for (const initializer of railtie.initializers) {
    await initializer.bind(railtie.instance()).run(app);
  }
}

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
await DatabaseTasks.purge(Base.configurations().configsFor({ envName, name: "primary" })!);

await import("../../../lib/app/models/active-storage/blob.js");
await import("../../../lib/app/models/active-storage/variant-record.js");
await import("../../../lib/config/routes.js");

await runLoadHooks("after_initialize", app);
ActiveStorage.logger = new NullLogger();
ActiveStorage.trackVariants = true;

GlobalID.setApp("ActiveStorageExampleApp");

await Base.connectsTo({
  database: { writing: ":primary", reading: ":replica" },
});
await Base.connectionPool().migrationContext.migrate();
await ActiveStorageCreateUsers.migrate("up");
await ActiveStorageCreateGroups.migrate("up");
await ActiveStorage.Blob!.loadSchema();
await Attachment.loadSchema();

TestCase.setup(function () {
  Current.urlOptions = { protocol: "https://", host: "example.com", port: null };
});

TestCase.teardown(function () {
  Current.reset();
});

if (KEY_PREFIX !== "") {
  const Blob = ActiveStorage.Blob!;
  const generateUniqueSecureToken = Blob.generateUniqueSecureToken;
  Blob.generateUniqueSecureToken = function (options) {
    return `${KEY_PREFIX}${generateUniqueSecureToken.call(this, options)}`;
  };
}

afterAll(async () => {
  for (const name of REAL_BACKEND_NAMES) {
    const service = Service.configure(name, SERVICE_CONFIGURATIONS);
    await service.deletePrefixed(KEY_PREFIX);
    await service.deletePrefixed(`variants/${KEY_PREFIX}`);
  }
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
