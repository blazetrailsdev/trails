import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./active-storage.js";
import * as m1 from "./analyzer.js";
import * as m2 from "./analyzer/audio-analyzer.js";
import * as m3 from "./analyzer/image-analyzer.js";
import * as m4 from "./analyzer/image-analyzer/image-magick.js";
import * as m5 from "./analyzer/image-analyzer/vips.js";
import * as m6 from "./analyzer/null-analyzer.js";
import * as m7 from "./analyzer/video-analyzer.js";
import * as m8 from "./app/controllers/active-storage/base-controller.js";
import * as m9 from "./app/controllers/active-storage/blobs/proxy-controller.js";
import * as m10 from "./app/controllers/active-storage/blobs/redirect-controller.js";
import * as m11 from "./app/controllers/active-storage/direct-uploads-controller.js";
import * as m12 from "./app/controllers/active-storage/disk-controller.js";
import * as m13 from "./app/controllers/active-storage/representations/base-controller.js";
import * as m14 from "./app/controllers/active-storage/representations/proxy-controller.js";
import * as m15 from "./app/controllers/active-storage/representations/redirect-controller.js";
import * as m16 from "./app/controllers/concerns/active-storage/disable-session.js";
import * as m17 from "./app/controllers/concerns/active-storage/file-server.js";
import * as m18 from "./app/controllers/concerns/active-storage/set-blob.js";
import * as m19 from "./app/controllers/concerns/active-storage/set-current.js";
import * as m20 from "./app/controllers/concerns/active-storage/streaming.js";
import * as m21 from "./app/jobs/active-storage/analyze-job.js";
import * as m22 from "./app/jobs/active-storage/base-job.js";
import * as m23 from "./app/jobs/active-storage/mirror-job.js";
import * as m24 from "./app/jobs/active-storage/preview-image-job.js";
import * as m25 from "./app/jobs/active-storage/purge-job.js";
import * as m26 from "./app/jobs/active-storage/transform-job.js";
import * as m27 from "./app/models/active-storage/attachment.js";
import * as m28 from "./app/models/active-storage/blob/servable.js";
import * as m29 from "./app/models/active-storage/current.js";
import * as m30 from "./app/models/active-storage/filename.js";
import * as m31 from "./app/models/active-storage/named-variant.js";
import * as m32 from "./app/models/active-storage/preview.js";
import * as m33 from "./app/models/active-storage/record.js";
import * as m34 from "./app/models/active-storage/variant-with-record.js";
import * as m35 from "./app/models/active-storage/variant.js";
import * as m36 from "./app/models/active-storage/variation.js";
import * as m37 from "./attached.js";
import * as m38 from "./attached/changes.js";
import * as m39 from "./attached/changes/create-many.js";
import * as m40 from "./attached/changes/create-one-of-many.js";
import * as m41 from "./attached/changes/create-one.js";
import * as m42 from "./attached/changes/delete-many.js";
import * as m43 from "./attached/changes/delete-one.js";
import * as m44 from "./attached/changes/detach-many.js";
import * as m45 from "./attached/changes/detach-one.js";
import * as m46 from "./attached/changes/purge-many.js";
import * as m47 from "./attached/changes/purge-one.js";
import * as m48 from "./attached/many.js";
import * as m49 from "./attached/model.js";
import * as m50 from "./attached/one.js";
import * as m51 from "./downloader.js";
import * as m52 from "./errors.js";
import * as m53 from "./gem-version.js";
import * as m54 from "./log-subscriber.js";
import * as m55 from "./previewer.js";
import * as m56 from "./previewer/mupdf-previewer.js";
import * as m57 from "./previewer/poppler-pdf-previewer.js";
import * as m58 from "./previewer/video-previewer.js";
import * as m59 from "./reflection.js";
import * as m60 from "./service.js";
import * as m61 from "./service/configurator.js";
import * as m62 from "./service/disk-service.js";
import * as m63 from "./service/mirror-service.js";
import * as m64 from "./service/registry.js";
import * as m65 from "./structured-event-subscriber.js";

defineConstants([
  [() => m21, "AnalyzeJob", "ActiveStorage::AnalyzeJob"],
  [() => m1, "Analyzer", "ActiveStorage::Analyzer"],
  [() => m2, "AudioAnalyzer", "ActiveStorage::Analyzer::AudioAnalyzer"],
  [() => m3, "ImageAnalyzer", "ActiveStorage::Analyzer::ImageAnalyzer"],
  [() => m4, "ImageMagick", "ActiveStorage::Analyzer::ImageAnalyzer::ImageMagick"],
  [() => m5, "Vips", "ActiveStorage::Analyzer::ImageAnalyzer::Vips"],
  [() => m6, "NullAnalyzer", "ActiveStorage::Analyzer::NullAnalyzer"],
  [() => m7, "VideoAnalyzer", "ActiveStorage::Analyzer::VideoAnalyzer"],
  [() => m37, "Attached", "ActiveStorage::Attached"],
  [() => m38, "Changes", "ActiveStorage::Attached::Changes"],
  [() => m39, "CreateMany", "ActiveStorage::Attached::Changes::CreateMany"],
  [() => m41, "CreateOne", "ActiveStorage::Attached::Changes::CreateOne"],
  [() => m40, "CreateOneOfMany", "ActiveStorage::Attached::Changes::CreateOneOfMany"],
  [() => m42, "DeleteMany", "ActiveStorage::Attached::Changes::DeleteMany"],
  [() => m43, "DeleteOne", "ActiveStorage::Attached::Changes::DeleteOne"],
  [() => m44, "DetachMany", "ActiveStorage::Attached::Changes::DetachMany"],
  [() => m45, "DetachOne", "ActiveStorage::Attached::Changes::DetachOne"],
  [() => m46, "PurgeMany", "ActiveStorage::Attached::Changes::PurgeMany"],
  [() => m47, "PurgeOne", "ActiveStorage::Attached::Changes::PurgeOne"],
  [() => m48, "Many", "ActiveStorage::Attached::Many"],
  [() => m49, "Model", "ActiveStorage::Attached::Model"],
  [() => m49, "ClassMethods", "ActiveStorage::Attached::Model::ClassMethods"],
  [() => m50, "One", "ActiveStorage::Attached::One"],
  [() => m27, "Attachment", "ActiveStorage::Attachment"],
  [() => m8, "BaseController", "ActiveStorage::BaseController"],
  [() => m22, "BaseJob", "ActiveStorage::BaseJob"],
  [() => m28, "Servable", "ActiveStorage::Blob::Servable"],
  [() => m9, "ProxyController", "ActiveStorage::Blobs::ProxyController"],
  [() => m10, "RedirectController", "ActiveStorage::Blobs::RedirectController"],
  [() => m29, "Current", "ActiveStorage::Current"],
  [() => m11, "DirectUploadsController", "ActiveStorage::DirectUploadsController"],
  [() => m16, "DisableSession", "ActiveStorage::DisableSession"],
  [() => m12, "DiskController", "ActiveStorage::DiskController"],
  [() => m51, "Downloader", "ActiveStorage::Downloader"],
  [() => m52, "Error", "ActiveStorage::Error"],
  [() => m30, "Filename", "ActiveStorage::Filename"],
  [() => m52, "FileNotFoundError", "ActiveStorage::FileNotFoundError"],
  [() => m17, "FileServer", "ActiveStorage::FileServer"],
  [() => m52, "IntegrityError", "ActiveStorage::IntegrityError"],
  [() => m52, "InvalidKeyError", "ActiveStorage::InvalidKeyError"],
  [() => m52, "InvariableError", "ActiveStorage::InvariableError"],
  [() => m54, "LogSubscriber", "ActiveStorage::LogSubscriber"],
  [() => m23, "MirrorJob", "ActiveStorage::MirrorJob"],
  [() => m31, "NamedVariant", "ActiveStorage::NamedVariant"],
  [() => m32, "Preview", "ActiveStorage::Preview"],
  [() => m55, "Previewer", "ActiveStorage::Previewer"],
  [() => m56, "MuPDFPreviewer", "ActiveStorage::Previewer::MuPDFPreviewer"],
  [() => m57, "PopplerPDFPreviewer", "ActiveStorage::Previewer::PopplerPDFPreviewer"],
  [() => m58, "VideoPreviewer", "ActiveStorage::Previewer::VideoPreviewer"],
  [() => m52, "PreviewError", "ActiveStorage::PreviewError"],
  [() => m24, "PreviewImageJob", "ActiveStorage::PreviewImageJob"],
  [() => m25, "PurgeJob", "ActiveStorage::PurgeJob"],
  [() => m33, "Record", "ActiveStorage::Record"],
  [() => m59, "ActiveRecordExtensions", "ActiveStorage::Reflection::ActiveRecordExtensions"],
  [() => m59, "ClassMethods", "ActiveStorage::Reflection::ActiveRecordExtensions::ClassMethods"],
  [() => m59, "HasAttachedReflection", "ActiveStorage::Reflection::HasAttachedReflection"],
  [() => m59, "HasManyAttachedReflection", "ActiveStorage::Reflection::HasManyAttachedReflection"],
  [() => m59, "HasOneAttachedReflection", "ActiveStorage::Reflection::HasOneAttachedReflection"],
  [() => m59, "ReflectionExtension", "ActiveStorage::Reflection::ReflectionExtension"],
  [() => m13, "BaseController", "ActiveStorage::Representations::BaseController"],
  [() => m14, "ProxyController", "ActiveStorage::Representations::ProxyController"],
  [() => m15, "RedirectController", "ActiveStorage::Representations::RedirectController"],
  [() => m60, "Service", "ActiveStorage::Service"],
  [() => m61, "Configurator", "ActiveStorage::Service::Configurator"],
  [() => m62, "DiskService", "ActiveStorage::Service::DiskService"],
  [() => m63, "MirrorService", "ActiveStorage::Service::MirrorService"],
  [() => m64, "Registry", "ActiveStorage::Service::Registry"],
  [() => m18, "SetBlob", "ActiveStorage::SetBlob"],
  [() => m19, "SetCurrent", "ActiveStorage::SetCurrent"],
  [() => m20, "Streaming", "ActiveStorage::Streaming"],
  [() => m65, "StructuredEventSubscriber", "ActiveStorage::StructuredEventSubscriber"],
  [() => m0, "Transformers", "ActiveStorage::Transformers"],
  [() => m26, "TransformJob", "ActiveStorage::TransformJob"],
  [() => m52, "UnpreviewableError", "ActiveStorage::UnpreviewableError"],
  [() => m52, "UnrepresentableError", "ActiveStorage::UnrepresentableError"],
  [() => m35, "Variant", "ActiveStorage::Variant"],
  [() => m34, "VariantWithRecord", "ActiveStorage::VariantWithRecord"],
  [() => m36, "Variation", "ActiveStorage::Variation"],
  [() => m53, "VERSION", "ActiveStorage::VERSION"],
]);
