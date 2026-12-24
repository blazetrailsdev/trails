import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./attribute-serializers/attribute-serializer-factory.js";
import * as m1 from "./attribute-serializers/cast-attribute-serializer.js";
import * as m2 from "./attribute-serializers/object-attribute.js";
import * as m3 from "./attribute-serializers/object-changes-attribute.js";
import * as m4 from "./cleaner.js";
import * as m5 from "./compatibility.js";
import * as m6 from "./config.js";
import * as m7 from "./errors.js";
import * as m8 from "./events/base.js";
import * as m9 from "./events/create.js";
import * as m10 from "./events/destroy.js";
import * as m11 from "./events/update.js";
import * as m12 from "./frameworks/active-record/models/paper-trail/version.js";
import * as m13 from "./has-paper-trail.js";
import * as m14 from "./model-config.js";
import * as m15 from "./queries/versions/where-attribute-changes.js";
import * as m16 from "./queries/versions/where-object-changes-from.js";
import * as m17 from "./queries/versions/where-object-changes-to.js";
import * as m18 from "./queries/versions/where-object-changes.js";
import * as m19 from "./queries/versions/where-object.js";
import * as m20 from "./record-history.js";
import * as m21 from "./record-trail.js";
import * as m22 from "./reifier.js";
import * as m23 from "./request.js";
import * as m24 from "./serializers/json.js";
import * as m25 from "./serializers/yaml.js";
import * as m26 from "./type-serializers/postgres-array-serializer.js";
import * as m27 from "./version-concern.js";
import * as m28 from "./version-number.js";

defineConstants([
  [
    () => m0,
    "AttributeSerializerFactory",
    "PaperTrail::AttributeSerializers::AttributeSerializerFactory",
  ],
  [
    () => m1,
    "CastAttributeSerializer",
    "PaperTrail::AttributeSerializers::CastAttributeSerializer",
  ],
  [() => m2, "ObjectAttribute", "PaperTrail::AttributeSerializers::ObjectAttribute"],
  [() => m3, "ObjectChangesAttribute", "PaperTrail::AttributeSerializers::ObjectChangesAttribute"],
  [() => m4, "Cleaner", "PaperTrail::Cleaner"],
  [() => m5, "Compatibility", "PaperTrail::Compatibility"],
  [() => m6, "Config", "PaperTrail::Config"],
  [() => m7, "Error", "PaperTrail::Error"],
  [() => m8, "Base", "PaperTrail::Events::Base"],
  [() => m9, "Create", "PaperTrail::Events::Create"],
  [() => m10, "Destroy", "PaperTrail::Events::Destroy"],
  [() => m11, "Update", "PaperTrail::Events::Update"],
  [() => m7, "InvalidOption", "PaperTrail::InvalidOption"],
  [() => m13, "Model", "PaperTrail::Model"],
  [() => m13, "ClassMethods", "PaperTrail::Model::ClassMethods"],
  [() => m13, "InstanceMethods", "PaperTrail::Model::InstanceMethods"],
  [() => m14, "ModelConfig", "PaperTrail::ModelConfig"],
  [() => m15, "WhereAttributeChanges", "PaperTrail::Queries::Versions::WhereAttributeChanges"],
  [() => m19, "WhereObject", "PaperTrail::Queries::Versions::WhereObject"],
  [() => m18, "WhereObjectChanges", "PaperTrail::Queries::Versions::WhereObjectChanges"],
  [() => m16, "WhereObjectChangesFrom", "PaperTrail::Queries::Versions::WhereObjectChangesFrom"],
  [() => m17, "WhereObjectChangesTo", "PaperTrail::Queries::Versions::WhereObjectChangesTo"],
  [() => m20, "RecordHistory", "PaperTrail::RecordHistory"],
  [() => m21, "RecordTrail", "PaperTrail::RecordTrail"],
  [() => m22, "Reifier", "PaperTrail::Reifier"],
  [() => m23, "Request", "PaperTrail::Request"],
  [() => m24, "JSON", "PaperTrail::Serializers::JSON"],
  [() => m25, "YAML", "PaperTrail::Serializers::YAML"],
  [() => m26, "PostgresArraySerializer", "PaperTrail::TypeSerializers::PostgresArraySerializer"],
  [() => m7, "UnsupportedColumnType", "PaperTrail::UnsupportedColumnType"],
  [() => m7, "UnsupportedSchema", "PaperTrail::UnsupportedSchema"],
  [() => m12, "Version", "PaperTrail::Version"],
  [() => m28, "VERSION", "PaperTrail::VERSION"],
  [() => m27, "VersionConcern", "PaperTrail::VersionConcern"],
  [() => m27, "ClassMethods", "PaperTrail::VersionConcern::ClassMethods"],
]);
