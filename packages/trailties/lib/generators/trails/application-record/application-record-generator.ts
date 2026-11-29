import "../../../constants.trails-application-record-application-record-generator.generated.js";
import { Base } from "../../base.js";

export class ApplicationRecordGenerator extends Base {
  declare static ormGenerator: () => Promise<typeof Base | null>;

  static override async desc(description: string | null = null): Promise<string | null> {
    return (await this.ormGenerator())!.desc(description);
  }
}

Object.defineProperty(ApplicationRecordGenerator, "name", {
  value: "Trails::Generators::ApplicationRecordGenerator",
});
ApplicationRecordGenerator.hookFor("orm", { required: true, desc: "ORM to be invoked" });
