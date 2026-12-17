import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./aggregations.js";
import * as m1 from "./association-relation.js";
import * as m2 from "./associations.js";
import * as m3 from "./associations/alias-tracker.js";
import * as m4 from "./associations/association-scope.js";
import * as m5 from "./associations/association.js";
import * as m6 from "./associations/belongs-to-association.js";
import * as m7 from "./associations/belongs-to-polymorphic-association.js";
import * as m8 from "./associations/builder/association.js";
import * as m9 from "./associations/builder/belongs-to.js";
import * as m10 from "./associations/builder/collection-association.js";
import * as m11 from "./associations/builder/has-and-belongs-to-many.js";
import * as m12 from "./associations/builder/has-many.js";
import * as m13 from "./associations/builder/has-one.js";
import * as m14 from "./associations/builder/singular-association.js";
import * as m15 from "./associations/collection-association.js";
import * as m16 from "./associations/collection-proxy.js";
import * as m17 from "./associations/deprecation.js";
import * as m18 from "./associations/disable-joins-association-scope.js";
import * as m19 from "./associations/errors.js";
import * as m20 from "./associations/foreign-association.js";
import * as m21 from "./associations/has-many-association.js";
import * as m22 from "./associations/has-many-through-association.js";
import * as m23 from "./associations/has-one-association.js";
import * as m24 from "./associations/has-one-through-association.js";
import * as m25 from "./associations/join-dependency.js";
import * as m26 from "./associations/join-dependency/join-association.js";
import * as m27 from "./associations/join-dependency/join-base.js";
import * as m28 from "./associations/join-dependency/join-part.js";
import * as m29 from "./associations/nested-error.js";
import * as m30 from "./associations/preloader.js";
import * as m31 from "./associations/preloader/association.js";
import * as m32 from "./associations/preloader/batch.js";
import * as m33 from "./associations/preloader/branch.js";
import * as m34 from "./associations/preloader/through-association.js";
import * as m35 from "./associations/singular-association.js";
import * as m36 from "./associations/through-association.js";
import * as m37 from "./asynchronous-queries-tracker.js";
import * as m38 from "./attribute-assignment.js";
import * as m39 from "./attribute-methods.js";
import * as m40 from "./attribute-methods/before-type-cast.js";
import * as m41 from "./attribute-methods/composite-primary-key.js";
import * as m42 from "./attribute-methods/dirty.js";
import * as m43 from "./attribute-methods/primary-key.js";
import * as m44 from "./attribute-methods/query.js";
import * as m45 from "./attribute-methods/read.js";
import * as m46 from "./attribute-methods/serialization.js";
import * as m47 from "./attribute-methods/time-zone-conversion.js";
import * as m48 from "./attribute-methods/write.js";
import * as m49 from "./attributes.js";
import * as m50 from "./autosave-association.js";
import * as m51 from "./base.js";
import * as m52 from "./callbacks.js";
import * as m53 from "./coders/column-serializer.js";
import * as m54 from "./coders/json.js";
import * as m55 from "./coders/yaml-column.js";
import * as m56 from "./connection-adapters.js";
import * as m57 from "./connection-adapters/abstract-adapter.js";
import * as m58 from "./connection-adapters/abstract/connection-handler.js";
import * as m59 from "./connection-adapters/abstract/connection-pool.js";
import * as m60 from "./connection-adapters/abstract/connection-pool/queue.js";
import * as m61 from "./connection-adapters/abstract/connection-pool/reaper.js";
import * as m62 from "./connection-adapters/abstract/database-statements.js";
import * as m63 from "./connection-adapters/abstract/query-cache.js";
import * as m64 from "./connection-adapters/abstract/quoting.js";
import * as m65 from "./connection-adapters/abstract/savepoints.js";
import * as m66 from "./connection-adapters/abstract/schema-creation.js";
import * as m67 from "./connection-adapters/abstract/schema-definitions.js";
import * as m68 from "./connection-adapters/abstract/schema-dumper.js";
import * as m69 from "./connection-adapters/abstract/schema-statements.js";
import * as m70 from "./connection-adapters/abstract/transaction.js";
import * as m71 from "./connection-adapters/column.js";
import * as m72 from "./connection-adapters/deduplicable.js";
import * as m73 from "./connection-adapters/pool-config.js";
import * as m74 from "./connection-adapters/pool-manager.js";
import * as m75 from "./connection-adapters/postgresql/oid/range.js";
import * as m76 from "./connection-adapters/schema-cache.js";
import * as m77 from "./connection-adapters/sql-type-metadata.js";
import * as m78 from "./connection-adapters/statement-pool.js";
import * as m79 from "./connection-handling.js";
import * as m80 from "./core.js";
import * as m81 from "./counter-cache.js";
import * as m82 from "./database-configurations.js";
import * as m83 from "./database-configurations/connection-url-resolver.js";
import * as m84 from "./database-configurations/database-config.js";
import * as m85 from "./database-configurations/hash-config.js";
import * as m86 from "./database-configurations/url-config.js";
import * as m87 from "./disable-joins-association-relation.js";
import * as m88 from "./dynamic-matchers.js";
import * as m89 from "./encryption.js";
import * as m90 from "./encryption/auto-filtered-parameters.js";
import * as m91 from "./encryption/cipher.js";
import * as m92 from "./encryption/cipher/aes256-gcm.js";
import * as m93 from "./encryption/config.js";
import * as m94 from "./encryption/configurable.js";
import * as m95 from "./encryption/context.js";
import * as m96 from "./encryption/contexts.js";
import * as m97 from "./encryption/derived-secret-key-provider.js";
import * as m98 from "./encryption/deterministic-key-provider.js";
import * as m99 from "./encryption/encryptable-record.js";
import * as m100 from "./encryption/encrypted-attribute-type.js";
import * as m101 from "./encryption/encrypting-only-encryptor.js";
import * as m102 from "./encryption/encryptor.js";
import * as m103 from "./encryption/errors.js";
import * as m104 from "./encryption/extended-deterministic-uniqueness-validator.js";
import * as m105 from "./encryption/key-generator.js";
import * as m106 from "./encryption/key-provider.js";
import * as m107 from "./encryption/key.js";
import * as m108 from "./encryption/message-serializer.js";
import * as m109 from "./encryption/message.js";
import * as m110 from "./encryption/null-encryptor.js";
import * as m111 from "./encryption/properties.js";
import * as m112 from "./encryption/scheme.js";
import * as m113 from "./enum.js";
import * as m114 from "./errors.js";
import * as m115 from "./explain-registry.js";
import * as m116 from "./explain.js";
import * as m117 from "./filter-attribute-handler.js";
import * as m118 from "./future-result.js";
import * as m119 from "./gem-version.js";
import * as m120 from "./inheritance.js";
import * as m121 from "./insert-all.js";
import * as m122 from "./integration.js";
import * as m123 from "./internal-metadata.js";
import * as m124 from "./legacy-yaml-adapter.js";
import * as m125 from "./locking/optimistic.js";
import * as m126 from "./locking/pessimistic.js";
import * as m127 from "./log-subscriber.js";
import * as m128 from "./marshalling.js";
import * as m129 from "./middleware/database-selector.js";
import * as m130 from "./middleware/database-selector/resolver.js";
import * as m131 from "./middleware/database-selector/resolver/session.js";
import * as m132 from "./middleware/shard-selector.js";
import * as m133 from "./migration.js";
import * as m134 from "./migration/command-recorder.js";
import * as m135 from "./migration/compatibility.js";
import * as m136 from "./migration/default-schema-versions-formatter.js";
import * as m137 from "./migration/default-strategy.js";
import * as m138 from "./migration/execution-strategy.js";
import * as m139 from "./migration/pending-migration-connection.js";
import * as m140 from "./model-schema.js";
import * as m141 from "./namespaces.js";
import * as m142 from "./nested-attributes.js";
import * as m143 from "./no-touching.js";
import * as m144 from "./persistence.js";
import * as m145 from "./query-cache.js";
import * as m146 from "./query-logs-formatter.js";
import * as m147 from "./query-logs.js";
import * as m148 from "./querying.js";
import * as m149 from "./readonly-attributes.js";
import * as m150 from "./reflection.js";
import * as m151 from "./relation.js";
import * as m152 from "./relation/batches.js";
import * as m153 from "./relation/batches/batch-enumerator.js";
import * as m154 from "./relation/calculations.js";
import * as m155 from "./relation/delegation.js";
import * as m156 from "./relation/finder-methods.js";
import * as m157 from "./relation/from-clause.js";
import * as m158 from "./relation/merger.js";
import * as m159 from "./relation/predicate-builder.js";
import * as m160 from "./relation/predicate-builder/array-handler.js";
import * as m161 from "./relation/predicate-builder/association-query-value.js";
import * as m162 from "./relation/predicate-builder/basic-object-handler.js";
import * as m163 from "./relation/predicate-builder/polymorphic-array-value.js";
import * as m164 from "./relation/predicate-builder/range-handler.js";
import * as m165 from "./relation/predicate-builder/relation-handler.js";
import * as m166 from "./relation/query-attribute.js";
import * as m167 from "./relation/query-methods.js";
import * as m168 from "./relation/spawn-methods.js";
import * as m169 from "./relation/where-clause.js";
import * as m170 from "./result.js";
import * as m171 from "./runtime-registry.js";
import * as m172 from "./sanitization.js";
import * as m173 from "./schema-dumper.js";
import * as m174 from "./schema-migration.js";
import * as m175 from "./schema.js";
import * as m176 from "./scoping.js";
import * as m177 from "./scoping/default.js";
import * as m178 from "./scoping/named.js";
import * as m179 from "./secure-password.js";
import * as m180 from "./secure-token.js";
import * as m181 from "./serialization.js";
import * as m182 from "./signed-id.js";
import * as m183 from "./statement-cache.js";
import * as m184 from "./store.js";
import * as m185 from "./structured-event-subscriber.js";
import * as m186 from "./suppressor.js";
import * as m187 from "./table-metadata.js";
import * as m188 from "./timestamp.js";
import * as m189 from "./token-for.js";
import * as m190 from "./touch-later.js";
import * as m191 from "./trailties/controller-runtime.js";
import * as m192 from "./transaction.js";
import * as m193 from "./transactions.js";
import * as m194 from "./translation.js";
import * as m195 from "./type-caster/connection.js";
import * as m196 from "./type-caster/map.js";
import * as m197 from "./type.js";
import * as m198 from "./type/adapter-specific-registry.js";
import * as m199 from "./type/date-time.js";
import * as m200 from "./type/date.js";
import * as m201 from "./type/decimal-without-scale.js";
import * as m202 from "./type/hash-lookup-type-map.js";
import * as m203 from "./type/internal/timezone.js";
import * as m204 from "./type/json.js";
import * as m205 from "./type/serialized.js";
import * as m206 from "./type/text.js";
import * as m207 from "./type/time.js";
import * as m208 from "./type/type-map.js";
import * as m209 from "./type/unsigned-integer.js";
import * as m210 from "./validations.js";
import * as m211 from "./validations/absence.js";
import * as m212 from "./validations/associated.js";
import * as m213 from "./validations/length.js";
import * as m214 from "./validations/numericality.js";
import * as m215 from "./validations/presence.js";
import * as m216 from "./validations/uniqueness.js";

defineConstants([
  [() => m114, "ActiveRecordError", "ActiveRecord::ActiveRecordError"],
  [() => m114, "AdapterError", "ActiveRecord::AdapterError"],
  [() => m114, "AdapterNotFound", "ActiveRecord::AdapterNotFound"],
  [() => m114, "AdapterNotSpecified", "ActiveRecord::AdapterNotSpecified"],
  [() => m114, "AdapterTimeout", "ActiveRecord::AdapterTimeout"],
  [() => m0, "Aggregations", "ActiveRecord::Aggregations"],
  [() => m0, "ClassMethods", "ActiveRecord::Aggregations::ClassMethods"],
  [
    () => m19,
    "AmbiguousSourceReflectionForThroughAssociation",
    "ActiveRecord::AmbiguousSourceReflectionForThroughAssociation",
  ],
  [() => m19, "AssociationNotFoundError", "ActiveRecord::AssociationNotFoundError"],
  [() => m1, "AssociationRelation", "ActiveRecord::AssociationRelation"],
  [() => m2, "Associations", "ActiveRecord::Associations"],
  [() => m3, "AliasTracker", "ActiveRecord::Associations::AliasTracker"],
  [() => m5, "Association", "ActiveRecord::Associations::Association"],
  [() => m4, "AssociationScope", "ActiveRecord::Associations::AssociationScope"],
  [() => m4, "ReflectionProxy", "ActiveRecord::Associations::AssociationScope::ReflectionProxy"],
  [() => m6, "BelongsToAssociation", "ActiveRecord::Associations::BelongsToAssociation"],
  [
    () => m7,
    "BelongsToPolymorphicAssociation",
    "ActiveRecord::Associations::BelongsToPolymorphicAssociation",
  ],
  [() => m8, "Association", "ActiveRecord::Associations::Builder::Association"],
  [() => m9, "BelongsTo", "ActiveRecord::Associations::Builder::BelongsTo"],
  [
    () => m10,
    "CollectionAssociation",
    "ActiveRecord::Associations::Builder::CollectionAssociation",
  ],
  [() => m11, "HasAndBelongsToMany", "ActiveRecord::Associations::Builder::HasAndBelongsToMany"],
  [() => m12, "HasMany", "ActiveRecord::Associations::Builder::HasMany"],
  [() => m13, "HasOne", "ActiveRecord::Associations::Builder::HasOne"],
  [() => m14, "SingularAssociation", "ActiveRecord::Associations::Builder::SingularAssociation"],
  [() => m15, "CollectionAssociation", "ActiveRecord::Associations::CollectionAssociation"],
  [() => m16, "CollectionProxy", "ActiveRecord::Associations::CollectionProxy"],
  [() => m17, "Deprecation", "ActiveRecord::Associations::Deprecation"],
  [
    () => m18,
    "DisableJoinsAssociationScope",
    "ActiveRecord::Associations::DisableJoinsAssociationScope",
  ],
  [() => m20, "ForeignAssociation", "ActiveRecord::Associations::ForeignAssociation"],
  [() => m21, "HasManyAssociation", "ActiveRecord::Associations::HasManyAssociation"],
  [() => m22, "HasManyThroughAssociation", "ActiveRecord::Associations::HasManyThroughAssociation"],
  [() => m23, "HasOneAssociation", "ActiveRecord::Associations::HasOneAssociation"],
  [() => m24, "HasOneThroughAssociation", "ActiveRecord::Associations::HasOneThroughAssociation"],
  [() => m25, "JoinDependency", "ActiveRecord::Associations::JoinDependency"],
  [() => m25, "Aliases", "ActiveRecord::Associations::JoinDependency::Aliases"],
  [() => m25, "Aliases.Column", "ActiveRecord::Associations::JoinDependency::Aliases::Column"],
  [() => m25, "Aliases.Table", "ActiveRecord::Associations::JoinDependency::Aliases::Table"],
  [() => m26, "JoinAssociation", "ActiveRecord::Associations::JoinDependency::JoinAssociation"],
  [() => m27, "JoinBase", "ActiveRecord::Associations::JoinDependency::JoinBase"],
  [() => m28, "JoinPart", "ActiveRecord::Associations::JoinDependency::JoinPart"],
  [() => m29, "NestedError", "ActiveRecord::Associations::NestedError"],
  [() => m30, "Preloader", "ActiveRecord::Associations::Preloader"],
  [() => m31, "Association", "ActiveRecord::Associations::Preloader::Association"],
  [() => m31, "LoaderQuery", "ActiveRecord::Associations::Preloader::Association::LoaderQuery"],
  [() => m31, "LoaderRecords", "ActiveRecord::Associations::Preloader::Association::LoaderRecords"],
  [() => m32, "Batch", "ActiveRecord::Associations::Preloader::Batch"],
  [() => m33, "Branch", "ActiveRecord::Associations::Preloader::Branch"],
  [() => m34, "ThroughAssociation", "ActiveRecord::Associations::Preloader::ThroughAssociation"],
  [() => m35, "SingularAssociation", "ActiveRecord::Associations::SingularAssociation"],
  [() => m36, "ThroughAssociation", "ActiveRecord::Associations::ThroughAssociation"],
  [() => m114, "AssociationTypeMismatch", "ActiveRecord::AssociationTypeMismatch"],
  [() => m37, "AsynchronousQueriesTracker", "ActiveRecord::AsynchronousQueriesTracker"],
  [() => m37, "Session", "ActiveRecord::AsynchronousQueriesTracker::Session"],
  [
    () => m114,
    "AsynchronousQueryInsideTransactionError",
    "ActiveRecord::AsynchronousQueryInsideTransactionError",
  ],
  [() => m38, "AttributeAssignment", "ActiveRecord::AttributeAssignment"],
  [() => m114, "AttributeAssignmentError", "ActiveRecord::AttributeAssignmentError"],
  [() => m39, "AttributeMethods", "ActiveRecord::AttributeMethods"],
  [() => m40, "BeforeTypeCast", "ActiveRecord::AttributeMethods::BeforeTypeCast"],
  [() => m39, "ClassMethods", "ActiveRecord::AttributeMethods::ClassMethods"],
  [() => m41, "CompositePrimaryKey", "ActiveRecord::AttributeMethods::CompositePrimaryKey"],
  [() => m42, "Dirty", "ActiveRecord::AttributeMethods::Dirty"],
  [
    () => m39,
    "GeneratedAttributeMethods",
    "ActiveRecord::AttributeMethods::GeneratedAttributeMethods",
  ],
  [() => m43, "PrimaryKey", "ActiveRecord::AttributeMethods::PrimaryKey"],
  [() => m44, "Query", "ActiveRecord::AttributeMethods::Query"],
  [() => m45, "Read", "ActiveRecord::AttributeMethods::Read"],
  [() => m46, "Serialization", "ActiveRecord::AttributeMethods::Serialization"],
  [() => m46, "ClassMethods", "ActiveRecord::AttributeMethods::Serialization::ClassMethods"],
  [
    () => m46,
    "ColumnNotSerializableError",
    "ActiveRecord::AttributeMethods::Serialization::ColumnNotSerializableError",
  ],
  [() => m47, "TimeZoneConversion", "ActiveRecord::AttributeMethods::TimeZoneConversion"],
  [
    () => m47,
    "TimeZoneConverter",
    "ActiveRecord::AttributeMethods::TimeZoneConversion::TimeZoneConverter",
  ],
  [() => m48, "Write", "ActiveRecord::AttributeMethods::Write"],
  [() => m49, "Attributes", "ActiveRecord::Attributes"],
  [() => m50, "AutosaveAssociation", "ActiveRecord::AutosaveAssociation"],
  [
    () => m50,
    "AssociationBuilderExtension",
    "ActiveRecord::AutosaveAssociation::AssociationBuilderExtension",
  ],
  [() => m51, "Base", "ActiveRecord::Base"],
  [() => m152, "Batches", "ActiveRecord::Batches"],
  [() => m153, "BatchEnumerator", "ActiveRecord::Batches::BatchEnumerator"],
  [() => m154, "Calculations", "ActiveRecord::Calculations"],
  [() => m154, "ColumnAliasTracker", "ActiveRecord::Calculations::ColumnAliasTracker"],
  [() => m52, "Callbacks", "ActiveRecord::Callbacks"],
  [() => m52, "ClassMethods", "ActiveRecord::Callbacks::ClassMethods"],
  [() => m114, "CheckViolation", "ActiveRecord::CheckViolation"],
  [() => m53, "ColumnSerializer", "ActiveRecord::Coders::ColumnSerializer"],
  [() => m54, "JSON", "ActiveRecord::Coders::JSON"],
  [() => m55, "YAMLColumn", "ActiveRecord::Coders::YAMLColumn"],
  [() => m19, "CompositePrimaryKeyMismatchError", "ActiveRecord::CompositePrimaryKeyMismatchError"],
  [() => m133, "ConcurrentMigrationError", "ActiveRecord::ConcurrentMigrationError"],
  [() => m114, "ConfigurationError", "ActiveRecord::ConfigurationError"],
  [() => m56, "ConnectionAdapters", "ActiveRecord::ConnectionAdapters"],
  [() => m57, "AbstractAdapter", "ActiveRecord::ConnectionAdapters::AbstractAdapter"],
  [() => m57, "Version", "ActiveRecord::ConnectionAdapters::AbstractAdapter::Version"],
  [() => m67, "AddColumnDefinition", "ActiveRecord::ConnectionAdapters::AddColumnDefinition"],
  [() => m67, "AlterTable", "ActiveRecord::ConnectionAdapters::AlterTable"],
  [() => m76, "BoundSchemaReflection", "ActiveRecord::ConnectionAdapters::BoundSchemaReflection"],
  [() => m76, "FakePool", "ActiveRecord::ConnectionAdapters::BoundSchemaReflection::FakePool"],
  [
    () => m67,
    "ChangeColumnDefaultDefinition",
    "ActiveRecord::ConnectionAdapters::ChangeColumnDefaultDefinition",
  ],
  [() => m67, "ChangeColumnDefinition", "ActiveRecord::ConnectionAdapters::ChangeColumnDefinition"],
  [
    () => m67,
    "CheckConstraintDefinition",
    "ActiveRecord::ConnectionAdapters::CheckConstraintDefinition",
  ],
  [() => m71, "Column", "ActiveRecord::ConnectionAdapters::Column"],
  [() => m67, "ColumnDefinition", "ActiveRecord::ConnectionAdapters::ColumnDefinition"],
  [() => m67, "ColumnMethods", "ActiveRecord::ConnectionAdapters::ColumnMethods"],
  [() => m58, "ConnectionHandler", "ActiveRecord::ConnectionAdapters::ConnectionHandler"],
  [
    () => m58,
    "ConnectionDescriptor",
    "ActiveRecord::ConnectionAdapters::ConnectionHandler::ConnectionDescriptor",
  ],
  [() => m59, "ConnectionPool", "ActiveRecord::ConnectionAdapters::ConnectionPool"],
  [() => m60, "BiasableQueue", "ActiveRecord::ConnectionAdapters::ConnectionPool::BiasableQueue"],
  [
    () => m60,
    "BiasedConditionVariable",
    "ActiveRecord::ConnectionAdapters::ConnectionPool::BiasableQueue::BiasedConditionVariable",
  ],
  [
    () => m60,
    "ConnectionLeasingQueue",
    "ActiveRecord::ConnectionAdapters::ConnectionPool::ConnectionLeasingQueue",
  ],
  [() => m59, "ExecutorHooks", "ActiveRecord::ConnectionAdapters::ConnectionPool::ExecutorHooks"],
  [() => m59, "Lease", "ActiveRecord::ConnectionAdapters::ConnectionPool::Lease"],
  [() => m59, "LeaseRegistry", "ActiveRecord::ConnectionAdapters::ConnectionPool::LeaseRegistry"],
  [() => m60, "Queue", "ActiveRecord::ConnectionAdapters::ConnectionPool::Queue"],
  [() => m61, "Reaper", "ActiveRecord::ConnectionAdapters::ConnectionPool::Reaper"],
  [
    () => m59,
    "WeakThreadKeyMap",
    "ActiveRecord::ConnectionAdapters::ConnectionPool::WeakThreadKeyMap",
  ],
  [() => m67, "CreateIndexDefinition", "ActiveRecord::ConnectionAdapters::CreateIndexDefinition"],
  [() => m62, "DatabaseStatements", "ActiveRecord::ConnectionAdapters::DatabaseStatements"],
  [() => m72, "Deduplicable", "ActiveRecord::ConnectionAdapters::Deduplicable"],
  [() => m72, "ClassMethods", "ActiveRecord::ConnectionAdapters::Deduplicable::ClassMethods"],
  [() => m67, "ForeignKeyDefinition", "ActiveRecord::ConnectionAdapters::ForeignKeyDefinition"],
  [() => m67, "IndexDefinition", "ActiveRecord::ConnectionAdapters::IndexDefinition"],
  [() => m71, "NullColumn", "ActiveRecord::ConnectionAdapters::NullColumn"],
  [() => m59, "NullPool", "ActiveRecord::ConnectionAdapters::NullPool"],
  [() => m59, "NullConfig", "ActiveRecord::ConnectionAdapters::NullPool::NullConfig"],
  [() => m70, "NullTransaction", "ActiveRecord::ConnectionAdapters::NullTransaction"],
  [() => m73, "PoolConfig", "ActiveRecord::ConnectionAdapters::PoolConfig"],
  [() => m74, "PoolManager", "ActiveRecord::ConnectionAdapters::PoolManager"],
  [() => m75, "RangeType", "ActiveRecord::ConnectionAdapters::PostgreSQL::OID::Range"],
  [() => m67, "PrimaryKeyDefinition", "ActiveRecord::ConnectionAdapters::PrimaryKeyDefinition"],
  [() => m63, "QueryCache", "ActiveRecord::ConnectionAdapters::QueryCache"],
  [
    () => m63,
    "ConnectionPoolConfiguration",
    "ActiveRecord::ConnectionAdapters::QueryCache::ConnectionPoolConfiguration",
  ],
  [
    () => m63,
    "QueryCacheRegistry",
    "ActiveRecord::ConnectionAdapters::QueryCache::QueryCacheRegistry",
  ],
  [() => m63, "Store", "ActiveRecord::ConnectionAdapters::QueryCache::Store"],
  [() => m64, "Quoting", "ActiveRecord::ConnectionAdapters::Quoting"],
  [() => m64, "ClassMethods", "ActiveRecord::ConnectionAdapters::Quoting::ClassMethods"],
  [() => m70, "RealTransaction", "ActiveRecord::ConnectionAdapters::RealTransaction"],
  [() => m67, "ReferenceDefinition", "ActiveRecord::ConnectionAdapters::ReferenceDefinition"],
  [
    () => m70,
    "RestartParentTransaction",
    "ActiveRecord::ConnectionAdapters::RestartParentTransaction",
  ],
  [() => m65, "Savepoints", "ActiveRecord::ConnectionAdapters::Savepoints"],
  [() => m70, "SavepointTransaction", "ActiveRecord::ConnectionAdapters::SavepointTransaction"],
  [() => m76, "SchemaCache", "ActiveRecord::ConnectionAdapters::SchemaCache"],
  [() => m66, "SchemaCreation", "ActiveRecord::ConnectionAdapters::SchemaCreation"],
  [() => m68, "SchemaDumper", "ActiveRecord::ConnectionAdapters::SchemaDumper"],
  [() => m76, "SchemaReflection", "ActiveRecord::ConnectionAdapters::SchemaReflection"],
  [() => m69, "SchemaStatements", "ActiveRecord::ConnectionAdapters::SchemaStatements"],
  [() => m77, "SqlTypeMetadata", "ActiveRecord::ConnectionAdapters::SqlTypeMetadata"],
  [() => m78, "StatementPool", "ActiveRecord::ConnectionAdapters::StatementPool"],
  [() => m67, "Table", "ActiveRecord::ConnectionAdapters::Table"],
  [() => m67, "TableDefinition", "ActiveRecord::ConnectionAdapters::TableDefinition"],
  [() => m70, "Transaction", "ActiveRecord::ConnectionAdapters::Transaction"],
  [() => m70, "Callback", "ActiveRecord::ConnectionAdapters::Transaction::Callback"],
  [
    () => m70,
    "TransactionInstrumenter",
    "ActiveRecord::ConnectionAdapters::TransactionInstrumenter",
  ],
  [
    () => m70,
    "InstrumentationAlreadyStartedError",
    "ActiveRecord::ConnectionAdapters::TransactionInstrumenter::InstrumentationAlreadyStartedError",
  ],
  [
    () => m70,
    "InstrumentationNotStartedError",
    "ActiveRecord::ConnectionAdapters::TransactionInstrumenter::InstrumentationNotStartedError",
  ],
  [() => m70, "TransactionManager", "ActiveRecord::ConnectionAdapters::TransactionManager"],
  [() => m70, "TransactionState", "ActiveRecord::ConnectionAdapters::TransactionState"],
  [() => m114, "ConnectionFailed", "ActiveRecord::ConnectionFailed"],
  [() => m79, "ConnectionHandling", "ActiveRecord::ConnectionHandling"],
  [() => m114, "ConnectionNotDefined", "ActiveRecord::ConnectionNotDefined"],
  [() => m114, "ConnectionNotEstablished", "ActiveRecord::ConnectionNotEstablished"],
  [() => m114, "ConnectionTimeoutError", "ActiveRecord::ConnectionTimeoutError"],
  [() => m80, "Core", "ActiveRecord::Core"],
  [() => m80, "ClassMethods", "ActiveRecord::Core::ClassMethods"],
  [() => m80, "InspectionMask", "ActiveRecord::Core::InspectionMask"],
  [() => m81, "CounterCache", "ActiveRecord::CounterCache"],
  [() => m81, "ClassMethods", "ActiveRecord::CounterCache::ClassMethods"],
  [() => m114, "DangerousAttributeError", "ActiveRecord::DangerousAttributeError"],
  [() => m114, "DatabaseAlreadyExists", "ActiveRecord::DatabaseAlreadyExists"],
  [() => m82, "DatabaseConfigurations", "ActiveRecord::DatabaseConfigurations"],
  [
    () => m83,
    "ConnectionUrlResolver",
    "ActiveRecord::DatabaseConfigurations::ConnectionUrlResolver",
  ],
  [() => m84, "DatabaseConfig", "ActiveRecord::DatabaseConfigurations::DatabaseConfig"],
  [() => m85, "HashConfig", "ActiveRecord::DatabaseConfigurations::HashConfig"],
  [
    () => m82,
    "InvalidConfigurationError",
    "ActiveRecord::DatabaseConfigurations::InvalidConfigurationError",
  ],
  [() => m86, "UrlConfig", "ActiveRecord::DatabaseConfigurations::UrlConfig"],
  [() => m114, "DatabaseConnectionError", "ActiveRecord::DatabaseConnectionError"],
  [() => m114, "DatabaseVersionError", "ActiveRecord::DatabaseVersionError"],
  [() => m114, "Deadlocked", "ActiveRecord::Deadlocked"],
  [() => m155, "Delegation", "ActiveRecord::Delegation"],
  [() => m155, "ClassSpecificRelation", "ActiveRecord::Delegation::ClassSpecificRelation"],
  [() => m155, "DelegateCache", "ActiveRecord::Delegation::DelegateCache"],
  [() => m155, "GeneratedRelationMethods", "ActiveRecord::Delegation::GeneratedRelationMethods"],
  [() => m19, "DeleteRestrictionError", "ActiveRecord::DeleteRestrictionError"],
  [() => m19, "DeprecatedAssociationError", "ActiveRecord::DeprecatedAssociationError"],
  [() => m87, "DisableJoinsAssociationRelation", "ActiveRecord::DisableJoinsAssociationRelation"],
  [() => m133, "DuplicateMigrationNameError", "ActiveRecord::DuplicateMigrationNameError"],
  [() => m133, "DuplicateMigrationVersionError", "ActiveRecord::DuplicateMigrationVersionError"],
  [() => m88, "DynamicMatchers", "ActiveRecord::DynamicMatchers"],
  [() => m88, "FindBy", "ActiveRecord::DynamicMatchers::FindBy"],
  [() => m88, "FindByBang", "ActiveRecord::DynamicMatchers::FindByBang"],
  [() => m88, "Method", "ActiveRecord::DynamicMatchers::Method"],
  [() => m19, "EagerLoadPolymorphicError", "ActiveRecord::EagerLoadPolymorphicError"],
  [() => m89, "Encryption", "ActiveRecord::Encryption"],
  [() => m90, "AutoFilteredParameters", "ActiveRecord::Encryption::AutoFilteredParameters"],
  [() => m91, "Cipher", "ActiveRecord::Encryption::Cipher"],
  [() => m92, "Aes256Gcm", "ActiveRecord::Encryption::Cipher::Aes256Gcm"],
  [() => m93, "Config", "ActiveRecord::Encryption::Config"],
  [() => m94, "Configurable", "ActiveRecord::Encryption::Configurable"],
  [() => m95, "Context", "ActiveRecord::Encryption::Context"],
  [() => m96, "Contexts", "ActiveRecord::Encryption::Contexts"],
  [() => m97, "DerivedSecretKeyProvider", "ActiveRecord::Encryption::DerivedSecretKeyProvider"],
  [() => m98, "DeterministicKeyProvider", "ActiveRecord::Encryption::DeterministicKeyProvider"],
  [() => m99, "EncryptableRecord", "ActiveRecord::Encryption::EncryptableRecord"],
  [() => m100, "EncryptedAttributeType", "ActiveRecord::Encryption::EncryptedAttributeType"],
  [() => m101, "EncryptingOnlyEncryptor", "ActiveRecord::Encryption::EncryptingOnlyEncryptor"],
  [() => m102, "Encryptor", "ActiveRecord::Encryption::Encryptor"],
  [() => m103, null, "ActiveRecord::Encryption::Errors"],
  [() => m103, "Base", "ActiveRecord::Encryption::Errors::Base"],
  [() => m103, "Configuration", "ActiveRecord::Encryption::Errors::Configuration"],
  [() => m103, "Decryption", "ActiveRecord::Encryption::Errors::Decryption"],
  [() => m103, "Encoding", "ActiveRecord::Encryption::Errors::Encoding"],
  [
    () => m103,
    "EncryptedContentIntegrity",
    "ActiveRecord::Encryption::Errors::EncryptedContentIntegrity",
  ],
  [() => m103, "Encryption", "ActiveRecord::Encryption::Errors::Encryption"],
  [() => m103, "ForbiddenClass", "ActiveRecord::Encryption::Errors::ForbiddenClass"],
  [
    () => m104,
    "ExtendedDeterministicUniquenessValidator",
    "ActiveRecord::Encryption::ExtendedDeterministicUniquenessValidator",
  ],
  [
    () => m104,
    "EncryptedUniquenessValidator",
    "ActiveRecord::Encryption::ExtendedDeterministicUniquenessValidator::EncryptedUniquenessValidator",
  ],
  [() => m107, "Key", "ActiveRecord::Encryption::Key"],
  [() => m105, "KeyGenerator", "ActiveRecord::Encryption::KeyGenerator"],
  [() => m106, "KeyProvider", "ActiveRecord::Encryption::KeyProvider"],
  [() => m109, "Message", "ActiveRecord::Encryption::Message"],
  [() => m108, "MessageSerializer", "ActiveRecord::Encryption::MessageSerializer"],
  [() => m110, "NullEncryptor", "ActiveRecord::Encryption::NullEncryptor"],
  [() => m111, "Properties", "ActiveRecord::Encryption::Properties"],
  [() => m112, "Scheme", "ActiveRecord::Encryption::Scheme"],
  [() => m113, "Enum", "ActiveRecord::Enum"],
  [() => m113, "EnumMethods", "ActiveRecord::Enum::EnumMethods"],
  [() => m113, "EnumType", "ActiveRecord::Enum::EnumType"],
  [() => m133, "EnvironmentMismatchError", "ActiveRecord::EnvironmentMismatchError"],
  [() => m133, "EnvironmentStorageError", "ActiveRecord::EnvironmentStorageError"],
  [() => m114, "ExclusionViolation", "ActiveRecord::ExclusionViolation"],
  [() => m114, "ExclusiveConnectionTimeoutError", "ActiveRecord::ExclusiveConnectionTimeoutError"],
  [() => m116, "Explain", "ActiveRecord::Explain"],
  [() => m115, "ExplainRegistry", "ActiveRecord::ExplainRegistry"],
  [() => m117, "FilterAttributeHandler", "ActiveRecord::FilterAttributeHandler"],
  [() => m156, "FinderMethods", "ActiveRecord::FinderMethods"],
  [() => m118, "FutureResult", "ActiveRecord::FutureResult"],
  [() => m118, "Canceled", "ActiveRecord::FutureResult::Canceled"],
  [() => m118, "Complete", "ActiveRecord::FutureResult::Complete"],
  [() => m118, "EventBuffer", "ActiveRecord::FutureResult::EventBuffer"],
  [() => m118, "SelectAll", "ActiveRecord::FutureResult::SelectAll"],
  [
    () => m19,
    "HasManyThroughAssociationNotFoundError",
    "ActiveRecord::HasManyThroughAssociationNotFoundError",
  ],
  [
    () => m19,
    "HasManyThroughAssociationPointlessSourceTypeError",
    "ActiveRecord::HasManyThroughAssociationPointlessSourceTypeError",
  ],
  [
    () => m19,
    "HasManyThroughAssociationPolymorphicSourceError",
    "ActiveRecord::HasManyThroughAssociationPolymorphicSourceError",
  ],
  [
    () => m19,
    "HasManyThroughAssociationPolymorphicThroughError",
    "ActiveRecord::HasManyThroughAssociationPolymorphicThroughError",
  ],
  [
    () => m19,
    "HasManyThroughCantAssociateThroughHasOneOrManyReflection",
    "ActiveRecord::HasManyThroughCantAssociateThroughHasOneOrManyReflection",
  ],
  [
    () => m19,
    "HasManyThroughNestedAssociationsAreReadonly",
    "ActiveRecord::HasManyThroughNestedAssociationsAreReadonly",
  ],
  [() => m19, "HasManyThroughOrderError", "ActiveRecord::HasManyThroughOrderError"],
  [
    () => m19,
    "HasManyThroughSourceAssociationNotFoundError",
    "ActiveRecord::HasManyThroughSourceAssociationNotFoundError",
  ],
  [
    () => m19,
    "HasOneAssociationPolymorphicThroughError",
    "ActiveRecord::HasOneAssociationPolymorphicThroughError",
  ],
  [
    () => m19,
    "HasOneThroughCantAssociateThroughCollection",
    "ActiveRecord::HasOneThroughCantAssociateThroughCollection",
  ],
  [
    () => m19,
    "HasOneThroughCantAssociateThroughHasOneOrManyReflection",
    "ActiveRecord::HasOneThroughCantAssociateThroughHasOneOrManyReflection",
  ],
  [
    () => m19,
    "HasOneThroughNestedAssociationsAreReadonly",
    "ActiveRecord::HasOneThroughNestedAssociationsAreReadonly",
  ],
  [() => m133, "IllegalMigrationNameError", "ActiveRecord::IllegalMigrationNameError"],
  [() => m120, "Inheritance", "ActiveRecord::Inheritance"],
  [() => m120, "ClassMethods", "ActiveRecord::Inheritance::ClassMethods"],
  [() => m121, "InsertAll", "ActiveRecord::InsertAll"],
  [() => m121, "Builder", "ActiveRecord::InsertAll::Builder"],
  [() => m122, "Integration", "ActiveRecord::Integration"],
  [() => m122, "ClassMethods", "ActiveRecord::Integration::ClassMethods"],
  [() => m123, "InternalMetadata", "ActiveRecord::InternalMetadata"],
  [() => m123, "NullInternalMetadata", "ActiveRecord::InternalMetadata::NullInternalMetadata"],
  [() => m114, "InvalidForeignKey", "ActiveRecord::InvalidForeignKey"],
  [() => m133, "InvalidMigrationTimestampError", "ActiveRecord::InvalidMigrationTimestampError"],
  [
    () => m19,
    "InverseOfAssociationNotFoundError",
    "ActiveRecord::InverseOfAssociationNotFoundError",
  ],
  [
    () => m19,
    "InverseOfAssociationRecursiveError",
    "ActiveRecord::InverseOfAssociationRecursiveError",
  ],
  [() => m133, "IrreversibleMigration", "ActiveRecord::IrreversibleMigration"],
  [() => m114, "IrreversibleOrderError", "ActiveRecord::IrreversibleOrderError"],
  [() => m124, "LegacyYamlAdapter", "ActiveRecord::LegacyYamlAdapter"],
  [() => m141, "Locking", "ActiveRecord::Locking"],
  [() => m125, "LockingType", "ActiveRecord::Locking::LockingType"],
  [() => m125, "Optimistic", "ActiveRecord::Locking::Optimistic"],
  [() => m125, "ClassMethods", "ActiveRecord::Locking::Optimistic::ClassMethods"],
  [() => m126, "Pessimistic", "ActiveRecord::Locking::Pessimistic"],
  [() => m114, "LockWaitTimeout", "ActiveRecord::LockWaitTimeout"],
  [() => m127, "LogSubscriber", "ActiveRecord::LogSubscriber"],
  [() => m128, null, "ActiveRecord::Marshalling"],
  [() => m128, "Methods", "ActiveRecord::Marshalling::Methods"],
  [() => m141, "Middleware", "ActiveRecord::Middleware"],
  [() => m129, "DatabaseSelector", "ActiveRecord::Middleware::DatabaseSelector"],
  [() => m130, "Resolver", "ActiveRecord::Middleware::DatabaseSelector::Resolver"],
  [() => m131, "Session", "ActiveRecord::Middleware::DatabaseSelector::Resolver::Session"],
  [() => m132, "ShardSelector", "ActiveRecord::Middleware::ShardSelector"],
  [() => m133, "Migration", "ActiveRecord::Migration"],
  [() => m133, "CheckPending", "ActiveRecord::Migration::CheckPending"],
  [() => m134, "CommandRecorder", "ActiveRecord::Migration::CommandRecorder"],
  [() => m135, null, "ActiveRecord::Migration::Compatibility"],
  [() => m135, "V4_2", "ActiveRecord::Migration::Compatibility::V4_2"],
  [() => m135, "V5_0", "ActiveRecord::Migration::Compatibility::V5_0"],
  [() => m135, "V5_1", "ActiveRecord::Migration::Compatibility::V5_1"],
  [() => m135, "V5_2", "ActiveRecord::Migration::Compatibility::V5_2"],
  [
    () => m135,
    "V5_2.CommandRecorder",
    "ActiveRecord::Migration::Compatibility::V5_2::CommandRecorder",
  ],
  [() => m135, "V6_0", "ActiveRecord::Migration::Compatibility::V6_0"],
  [
    () => m135,
    "V6_0.ReferenceDefinition",
    "ActiveRecord::Migration::Compatibility::V6_0::ReferenceDefinition",
  ],
  [() => m135, "V6_1", "ActiveRecord::Migration::Compatibility::V6_1"],
  [
    () => m135,
    "V6_1.PostgreSQLCompat",
    "ActiveRecord::Migration::Compatibility::V6_1::PostgreSQLCompat",
  ],
  [() => m135, "V7_0", "ActiveRecord::Migration::Compatibility::V7_0"],
  [
    () => m135,
    "V7_0.LegacyIndexName",
    "ActiveRecord::Migration::Compatibility::V7_0::LegacyIndexName",
  ],
  [() => m135, "V7_1", "ActiveRecord::Migration::Compatibility::V7_1"],
  [() => m135, "V7_2", "ActiveRecord::Migration::Compatibility::V7_2"],
  [() => m135, "V8_0", "ActiveRecord::Migration::Compatibility::V8_0"],
  [
    () => m135,
    "V8_0.RemoveForeignKeyColumnMatch",
    "ActiveRecord::Migration::Compatibility::V8_0::RemoveForeignKeyColumnMatch",
  ],
  [() => m133, "Current", "ActiveRecord::Migration::Current"],
  [
    () => m136,
    "DefaultSchemaVersionsFormatter",
    "ActiveRecord::Migration::DefaultSchemaVersionsFormatter",
  ],
  [() => m137, "DefaultStrategy", "ActiveRecord::Migration::DefaultStrategy"],
  [() => m138, "ExecutionStrategy", "ActiveRecord::Migration::ExecutionStrategy"],
  [() => m133, "ReversibleBlockHelper", "ActiveRecord::Migration::ReversibleBlockHelper"],
  [() => m133, "MigrationContext", "ActiveRecord::MigrationContext"],
  [() => m133, "MigrationError", "ActiveRecord::MigrationError"],
  [() => m133, "MigrationProxy", "ActiveRecord::MigrationProxy"],
  [() => m133, "Migrator", "ActiveRecord::Migrator"],
  [() => m114, "MismatchedForeignKey", "ActiveRecord::MismatchedForeignKey"],
  [() => m114, "MissingRequiredOrderError", "ActiveRecord::MissingRequiredOrderError"],
  [() => m140, "ModelSchema", "ActiveRecord::ModelSchema"],
  [() => m140, "ClassMethods", "ActiveRecord::ModelSchema::ClassMethods"],
  [() => m114, "MultiparameterAssignmentErrors", "ActiveRecord::MultiparameterAssignmentErrors"],
  [() => m142, "NestedAttributes", "ActiveRecord::NestedAttributes"],
  [() => m142, "TooManyRecords", "ActiveRecord::NestedAttributes::TooManyRecords"],
  [() => m114, "NoDatabaseError", "ActiveRecord::NoDatabaseError"],
  [() => m133, "NoEnvironmentInSchemaError", "ActiveRecord::NoEnvironmentInSchemaError"],
  [() => m114, "NotNullViolation", "ActiveRecord::NotNullViolation"],
  [() => m143, "NoTouching", "ActiveRecord::NoTouching"],
  [() => m139, "PendingMigrationConnection", "ActiveRecord::PendingMigrationConnection"],
  [() => m133, "PendingMigrationError", "ActiveRecord::PendingMigrationError"],
  [() => m144, "Persistence", "ActiveRecord::Persistence"],
  [() => m144, "ClassMethods", "ActiveRecord::Persistence::ClassMethods"],
  [() => m159, "PredicateBuilder", "ActiveRecord::PredicateBuilder"],
  [() => m160, "ArrayHandler", "ActiveRecord::PredicateBuilder::ArrayHandler"],
  [() => m160, "NullPredicate", "ActiveRecord::PredicateBuilder::ArrayHandler::NullPredicate"],
  [() => m161, "AssociationQueryValue", "ActiveRecord::PredicateBuilder::AssociationQueryValue"],
  [() => m162, "BasicObjectHandler", "ActiveRecord::PredicateBuilder::BasicObjectHandler"],
  [() => m163, "PolymorphicArrayValue", "ActiveRecord::PredicateBuilder::PolymorphicArrayValue"],
  [() => m164, "RangeHandler", "ActiveRecord::PredicateBuilder::RangeHandler"],
  [() => m164, "RangeWithBinds", "ActiveRecord::PredicateBuilder::RangeHandler::RangeWithBinds"],
  [() => m165, "RelationHandler", "ActiveRecord::PredicateBuilder::RelationHandler"],
  [() => m114, "PreparedStatementCacheExpired", "ActiveRecord::PreparedStatementCacheExpired"],
  [() => m114, "PreparedStatementInvalid", "ActiveRecord::PreparedStatementInvalid"],
  [() => m133, "ProtectedEnvironmentError", "ActiveRecord::ProtectedEnvironmentError"],
  [() => m114, "QueryAborted", "ActiveRecord::QueryAborted"],
  [() => m145, "QueryCache", "ActiveRecord::QueryCache"],
  [() => m145, "ClassMethods", "ActiveRecord::QueryCache::ClassMethods"],
  [() => m145, "ExecutorHooks", "ActiveRecord::QueryCache::ExecutorHooks"],
  [() => m114, "QueryCanceled", "ActiveRecord::QueryCanceled"],
  [() => m148, null, "ActiveRecord::Querying"],
  [() => m147, "QueryLogs", "ActiveRecord::QueryLogs"],
  [() => m147, "GetKeyHandler", "ActiveRecord::QueryLogs::GetKeyHandler"],
  [() => m147, "IdentityHandler", "ActiveRecord::QueryLogs::IdentityHandler"],
  [() => m146, "LegacyFormatter", "ActiveRecord::QueryLogs::LegacyFormatter"],
  [() => m146, "SQLCommenter", "ActiveRecord::QueryLogs::SQLCommenter"],
  [() => m147, "ZeroArityHandler", "ActiveRecord::QueryLogs::ZeroArityHandler"],
  [() => m167, "QueryMethods", "ActiveRecord::QueryMethods"],
  [() => m167, "CTEJoin", "ActiveRecord::QueryMethods::CTEJoin"],
  [() => m167, "WhereChain", "ActiveRecord::QueryMethods::WhereChain"],
  [() => m114, "RangeError", "ActiveRecord::RangeError"],
  [() => m149, "ReadonlyAttributeError", "ActiveRecord::ReadonlyAttributeError"],
  [() => m149, "ReadonlyAttributes", "ActiveRecord::ReadonlyAttributes"],
  [() => m149, "ClassMethods", "ActiveRecord::ReadonlyAttributes::ClassMethods"],
  [() => m149, "HasReadonlyAttributes", "ActiveRecord::ReadonlyAttributes::HasReadonlyAttributes"],
  [() => m114, "ReadOnlyError", "ActiveRecord::ReadOnlyError"],
  [() => m114, "ReadOnlyRecord", "ActiveRecord::ReadOnlyRecord"],
  [() => m210, "RecordInvalid", "ActiveRecord::RecordInvalid"],
  [() => m114, "RecordNotDestroyed", "ActiveRecord::RecordNotDestroyed"],
  [() => m114, "RecordNotFound", "ActiveRecord::RecordNotFound"],
  [() => m114, "RecordNotSaved", "ActiveRecord::RecordNotSaved"],
  [() => m114, "RecordNotUnique", "ActiveRecord::RecordNotUnique"],
  [() => m150, "Reflection", "ActiveRecord::Reflection"],
  [() => m150, "AbstractReflection", "ActiveRecord::Reflection::AbstractReflection"],
  [() => m150, "AggregateReflection", "ActiveRecord::Reflection::AggregateReflection"],
  [() => m150, "AssociationReflection", "ActiveRecord::Reflection::AssociationReflection"],
  [() => m150, "BelongsToReflection", "ActiveRecord::Reflection::BelongsToReflection"],
  [() => m150, "ClassMethods", "ActiveRecord::Reflection::ClassMethods"],
  [
    () => m150,
    "HasAndBelongsToManyReflection",
    "ActiveRecord::Reflection::HasAndBelongsToManyReflection",
  ],
  [() => m150, "HasManyReflection", "ActiveRecord::Reflection::HasManyReflection"],
  [() => m150, "HasOneReflection", "ActiveRecord::Reflection::HasOneReflection"],
  [() => m150, "MacroReflection", "ActiveRecord::Reflection::MacroReflection"],
  [() => m150, "PolymorphicReflection", "ActiveRecord::Reflection::PolymorphicReflection"],
  [() => m150, "RuntimeReflection", "ActiveRecord::Reflection::RuntimeReflection"],
  [() => m150, "ThroughReflection", "ActiveRecord::Reflection::ThroughReflection"],
  [() => m151, "Relation", "ActiveRecord::Relation"],
  [() => m151, "ExplainProxy", "ActiveRecord::Relation::ExplainProxy"],
  [() => m157, "FromClause", "ActiveRecord::Relation::FromClause"],
  [() => m158, "HashMerger", "ActiveRecord::Relation::HashMerger"],
  [() => m158, "Merger", "ActiveRecord::Relation::Merger"],
  [() => m166, "QueryAttribute", "ActiveRecord::Relation::QueryAttribute"],
  [() => m151, "Relation.StrictLoadingScope", "ActiveRecord::Relation::StrictLoadingScope"],
  [() => m169, "WhereClause", "ActiveRecord::Relation::WhereClause"],
  [() => m170, "Result", "ActiveRecord::Result"],
  [() => m170, "IndexedRow", "ActiveRecord::Result::IndexedRow"],
  [() => m114, "Rollback", "ActiveRecord::Rollback"],
  [() => m171, null, "ActiveRecord::RuntimeRegistry"],
  [() => m171, "Stats", "ActiveRecord::RuntimeRegistry::Stats"],
  [() => m172, null, "ActiveRecord::Sanitization"],
  [() => m172, "ClassMethods", "ActiveRecord::Sanitization::ClassMethods"],
  [() => m175, "Schema", "ActiveRecord::Schema"],
  [() => m175, "Definition", "ActiveRecord::Schema::Definition"],
  [() => m173, "SchemaDumper", "ActiveRecord::SchemaDumper"],
  [() => m174, "SchemaMigration", "ActiveRecord::SchemaMigration"],
  [() => m174, "NullSchemaMigration", "ActiveRecord::SchemaMigration::NullSchemaMigration"],
  [() => m177, "Default", "ActiveRecord::Scoping::Default"],
  [() => m177, "DefaultScope", "ActiveRecord::Scoping::DefaultScope"],
  [() => m178, null, "ActiveRecord::Scoping::Named"],
  [() => m178, "ClassMethods", "ActiveRecord::Scoping::Named::ClassMethods"],
  [() => m176, "ScopeRegistry", "ActiveRecord::Scoping::ScopeRegistry"],
  [() => m179, null, "ActiveRecord::SecurePassword"],
  [() => m180, null, "ActiveRecord::SecureToken"],
  [() => m180, "MinimumLengthError", "ActiveRecord::SecureToken::MinimumLengthError"],
  [() => m181, "Serialization", "ActiveRecord::Serialization"],
  [() => m114, "SerializationFailure", "ActiveRecord::SerializationFailure"],
  [() => m114, "SerializationTypeMismatch", "ActiveRecord::SerializationTypeMismatch"],
  [() => m182, "SignedId", "ActiveRecord::SignedId"],
  [() => m182, "ClassMethods", "ActiveRecord::SignedId::ClassMethods"],
  [
    () => m182,
    "DeprecateSignedIdVerifierSecret",
    "ActiveRecord::SignedId::DeprecateSignedIdVerifierSecret",
  ],
  [() => m182, "RelationMethods", "ActiveRecord::SignedId::RelationMethods"],
  [() => m114, "SoleRecordExceeded", "ActiveRecord::SoleRecordExceeded"],
  [() => m168, "SpawnMethods", "ActiveRecord::SpawnMethods"],
  [() => m114, "SQLWarning", "ActiveRecord::SQLWarning"],
  [() => m114, "StaleObjectError", "ActiveRecord::StaleObjectError"],
  [() => m183, "StatementCache", "ActiveRecord::StatementCache"],
  [() => m183, "BindMap", "ActiveRecord::StatementCache::BindMap"],
  [() => m183, "Params", "ActiveRecord::StatementCache::Params"],
  [() => m183, "PartialQuery", "ActiveRecord::StatementCache::PartialQuery"],
  [() => m183, "PartialQueryCollector", "ActiveRecord::StatementCache::PartialQueryCollector"],
  [() => m183, "Query", "ActiveRecord::StatementCache::Query"],
  [() => m183, "Substitute", "ActiveRecord::StatementCache::Substitute"],
  [() => m114, "StatementInvalid", "ActiveRecord::StatementInvalid"],
  [() => m114, "StatementTimeout", "ActiveRecord::StatementTimeout"],
  [() => m184, "Store", "ActiveRecord::Store"],
  [() => m184, "ClassMethods", "ActiveRecord::Store::ClassMethods"],
  [() => m184, "HashAccessor", "ActiveRecord::Store::HashAccessor"],
  [() => m184, "IndifferentCoder", "ActiveRecord::Store::IndifferentCoder"],
  [() => m184, "IndifferentHashAccessor", "ActiveRecord::Store::IndifferentHashAccessor"],
  [() => m184, "StringKeyedHashAccessor", "ActiveRecord::Store::StringKeyedHashAccessor"],
  [() => m114, "StrictLoadingViolationError", "ActiveRecord::StrictLoadingViolationError"],
  [() => m185, "StructuredEventSubscriber", "ActiveRecord::StructuredEventSubscriber"],
  [() => m114, "SubclassNotFound", "ActiveRecord::SubclassNotFound"],
  [() => m186, null, "ActiveRecord::Suppressor"],
  [() => m187, "TableMetadata", "ActiveRecord::TableMetadata"],
  [() => m114, "TableNotSpecified", "ActiveRecord::TableNotSpecified"],
  [() => m141, "Tasks", "ActiveRecord::Tasks"],
  [
    () => m19,
    "ThroughCantAssociateThroughHasOneOrManyReflection",
    "ActiveRecord::ThroughCantAssociateThroughHasOneOrManyReflection",
  ],
  [
    () => m19,
    "ThroughNestedAssociationsAreReadonly",
    "ActiveRecord::ThroughNestedAssociationsAreReadonly",
  ],
  [() => m188, "Timestamp", "ActiveRecord::Timestamp"],
  [() => m189, "TokenFor", "ActiveRecord::TokenFor"],
  [() => m189, "RelationMethods", "ActiveRecord::TokenFor::RelationMethods"],
  [() => m189, "TokenDefinition", "ActiveRecord::TokenFor::TokenDefinition"],
  [() => m190, "TouchLater", "ActiveRecord::TouchLater"],
  [() => m191, "ControllerRuntime", "ActiveRecord::Trailties::ControllerRuntime"],
  [() => m191, "ClassMethods", "ActiveRecord::Trailties::ControllerRuntime::ClassMethods"],
  [() => m192, "Transaction", "ActiveRecord::Transaction"],
  [() => m114, "TransactionIsolationError", "ActiveRecord::TransactionIsolationError"],
  [() => m114, "TransactionRollbackError", "ActiveRecord::TransactionRollbackError"],
  [() => m193, "Transactions", "ActiveRecord::Transactions"],
  [() => m194, "Translation", "ActiveRecord::Translation"],
  [() => m197, null, "ActiveRecord::Type"],
  [() => m198, "AdapterSpecificRegistry", "ActiveRecord::Type::AdapterSpecificRegistry"],
  [() => m200, "Date", "ActiveRecord::Type::Date"],
  [() => m199, "DateTime", "ActiveRecord::Type::DateTime"],
  [() => m201, "DecimalWithoutScale", "ActiveRecord::Type::DecimalWithoutScale"],
  [() => m198, "DecorationRegistration", "ActiveRecord::Type::DecorationRegistration"],
  [() => m202, "HashLookupTypeMap", "ActiveRecord::Type::HashLookupTypeMap"],
  [() => m203, "Timezone", "ActiveRecord::Type::Internal::Timezone"],
  [() => m204, "Json", "ActiveRecord::Type::Json"],
  [() => m198, "Registration", "ActiveRecord::Type::Registration"],
  [() => m205, "Serialized", "ActiveRecord::Type::Serialized"],
  [() => m206, "Text", "ActiveRecord::Type::Text"],
  [() => m207, "Time", "ActiveRecord::Type::Time"],
  [() => m207, "Value", "ActiveRecord::Type::Time::Value"],
  [() => m208, "TypeMap", "ActiveRecord::Type::TypeMap"],
  [() => m209, "UnsignedInteger", "ActiveRecord::Type::UnsignedInteger"],
  [() => m195, "Connection", "ActiveRecord::TypeCaster::Connection"],
  [() => m196, "Map", "ActiveRecord::TypeCaster::Map"],
  [() => m198, "TypeConflictError", "ActiveRecord::TypeConflictError"],
  [() => m114, "UnknownAttributeReference", "ActiveRecord::UnknownAttributeReference"],
  [() => m133, "UnknownMigrationVersionError", "ActiveRecord::UnknownMigrationVersionError"],
  [() => m114, "UnknownPrimaryKey", "ActiveRecord::UnknownPrimaryKey"],
  [() => m114, "UnmodifiableRelation", "ActiveRecord::UnmodifiableRelation"],
  [() => m210, "Validations", "ActiveRecord::Validations"],
  [() => m211, "AbsenceValidator", "ActiveRecord::Validations::AbsenceValidator"],
  [() => m212, "AssociatedValidator", "ActiveRecord::Validations::AssociatedValidator"],
  [() => m211, "ClassMethods", "ActiveRecord::Validations::ClassMethods"],
  [() => m213, "LengthValidator", "ActiveRecord::Validations::LengthValidator"],
  [() => m214, "NumericalityValidator", "ActiveRecord::Validations::NumericalityValidator"],
  [() => m215, "PresenceValidator", "ActiveRecord::Validations::PresenceValidator"],
  [() => m216, "UniquenessValidator", "ActiveRecord::Validations::UniquenessValidator"],
  [() => m114, "ValueTooLong", "ActiveRecord::ValueTooLong"],
  [() => m119, "VERSION", "ActiveRecord::VERSION"],
  [() => m114, "WrappedDatabaseException", "ActiveRecord::WrappedDatabaseException"],
]);
