import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./bad-request.js";
import * as m1 from "./body-proxy.js";
import * as m2 from "./builder.js";
import * as m3 from "./common-logger.js";
import * as m4 from "./conditional-get.js";
import * as m5 from "./config.js";
import * as m6 from "./content-length.js";
import * as m7 from "./deflater.js";
import * as m8 from "./etag.js";
import * as m9 from "./files.js";
import * as m10 from "./head.js";
import * as m11 from "./headers.js";
import * as m12 from "./lint.js";
import * as m13 from "./lock.js";
import * as m14 from "./media-type.js";
import * as m15 from "./method-override.js";
import * as m16 from "./mime.js";
import * as m17 from "./mock-request.js";
import * as m18 from "./mock-response.js";
import * as m19 from "./multipart.js";
import * as m20 from "./multipart/generator.js";
import * as m21 from "./multipart/parser.js";
import * as m22 from "./multipart/uploaded-file.js";
import * as m23 from "./query-parser.js";
import * as m24 from "./request.js";
import * as m25 from "./response.js";
import * as m26 from "./rewindable-input.js";
import * as m27 from "./runtime.js";
import * as m28 from "./sendfile.js";
import * as m29 from "./show-exceptions.js";
import * as m30 from "./static.js";
import * as m31 from "./tempfile-reaper.js";
import * as m32 from "./urlmap.js";
import * as m33 from "./utils.js";

defineConstants([
  [() => m0, "BadRequest", "Rack::BadRequest"],
  [() => m1, "BodyProxy", "Rack::BodyProxy"],
  [() => m2, "Builder", "Rack::Builder"],
  [() => m3, "CommonLogger", "Rack::CommonLogger"],
  [() => m4, "ConditionalGet", "Rack::ConditionalGet"],
  [() => m5, "Config", "Rack::Config"],
  [() => m6, "ContentLength", "Rack::ContentLength"],
  [() => m7, "Deflater", "Rack::Deflater"],
  [() => m7, "GzipStream", "Rack::Deflater::GzipStream"],
  [() => m8, "ETag", "Rack::ETag"],
  [() => m9, "Files", "Rack::Files"],
  [() => m9, "BaseIterator", "Rack::Files::BaseIterator"],
  [() => m9, "Iterator", "Rack::Files::Iterator"],
  [() => m10, "Head", "Rack::Head"],
  [() => m11, "Headers", "Rack::Headers"],
  [() => m12, "Lint", "Rack::Lint"],
  [() => m12, "LintError", "Rack::Lint::LintError"],
  [() => m12, "Wrapper", "Rack::Lint::Wrapper"],
  [() => m12, "ErrorWrapper", "Rack::Lint::Wrapper::ErrorWrapper"],
  [() => m12, "InputWrapper", "Rack::Lint::Wrapper::InputWrapper"],
  [() => m12, "StreamWrapper", "Rack::Lint::Wrapper::StreamWrapper"],
  [() => m13, "Lock", "Rack::Lock"],
  [() => m14, "MediaType", "Rack::MediaType"],
  [() => m15, "MethodOverride", "Rack::MethodOverride"],
  [() => m16, "Mime", "Rack::Mime"],
  [() => m17, "MockRequest", "Rack::MockRequest"],
  [() => m17, "FatalWarner", "Rack::MockRequest::FatalWarner"],
  [() => m17, "FatalWarning", "Rack::MockRequest::FatalWarning"],
  [() => m18, "MockResponse", "Rack::MockResponse"],
  [() => m18, "Cookie", "Rack::MockResponse::Cookie"],
  [() => m19, "Multipart", "Rack::Multipart"],
  [() => m21, "BoundaryTooLongError", "Rack::Multipart::BoundaryTooLongError"],
  [() => m21, "EmptyContentError", "Rack::Multipart::EmptyContentError"],
  [() => m20, "Generator", "Rack::Multipart::Generator"],
  [() => m19, "MissingInputError", "Rack::Multipart::MissingInputError"],
  [() => m21, "MultipartPartLimitError", "Rack::Multipart::MultipartPartLimitError"],
  [() => m21, "MultipartTotalPartLimitError", "Rack::Multipart::MultipartTotalPartLimitError"],
  [() => m19, "ParamList", "Rack::Multipart::ParamList"],
  [() => m21, "Parser", "Rack::Multipart::Parser"],
  [() => m21, "BoundedIO", "Rack::Multipart::Parser::BoundedIO"],
  [() => m21, "Collector", "Rack::Multipart::Parser::Collector"],
  [() => m21, "BufferPart", "Rack::Multipart::Parser::Collector::BufferPart"],
  [() => m21, "MimePart", "Rack::Multipart::Parser::Collector::MimePart"],
  [() => m21, "TempfilePart", "Rack::Multipart::Parser::Collector::TempfilePart"],
  [() => m21, "MultipartInfo", "Rack::Multipart::Parser::MultipartInfo"],
  [() => m22, "UploadedFile", "Rack::Multipart::UploadedFile"],
  [() => m23, "QueryParser", "Rack::QueryParser"],
  [() => m23, "InvalidParameterError", "Rack::QueryParser::InvalidParameterError"],
  [() => m23, "ParameterTypeError", "Rack::QueryParser::ParameterTypeError"],
  [() => m23, "Params", "Rack::QueryParser::Params"],
  [() => m23, "QueryLimitError", "Rack::QueryParser::QueryLimitError"],
  [() => m24, "Request", "Rack::Request"],
  [() => m24, "Env", "Rack::Request::Env"],
  [() => m24, "Helpers", "Rack::Request::Helpers"],
  [() => m25, "Response", "Rack::Response"],
  [() => m25, "Helpers", "Rack::Response::Helpers"],
  [() => m25, "Raw", "Rack::Response::Raw"],
  [() => m26, "RewindableInput", "Rack::RewindableInput"],
  [() => m26, "Middleware", "Rack::RewindableInput::Middleware"],
  [() => m27, "Runtime", "Rack::Runtime"],
  [() => m28, "Sendfile", "Rack::Sendfile"],
  [() => m29, "ShowExceptions", "Rack::ShowExceptions"],
  [() => m29, "Frame", "Rack::ShowExceptions::Frame"],
  [() => m30, "Static", "Rack::Static"],
  [() => m31, "TempfileReaper", "Rack::TempfileReaper"],
  [() => m32, "URLMap", "Rack::URLMap"],
  [() => m33, "Context", "Rack::Utils::Context"],
]);
