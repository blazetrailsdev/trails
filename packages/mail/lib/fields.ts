import { Mail } from "./mail.js";

Mail.registerAutoload("CommonField", "fields/common-field");
Mail.registerAutoload("CommonAddressField", "fields/common-address-field");
Mail.registerAutoload("CommonMessageIdField", "fields/common-message-id-field");
Mail.registerAutoload("CommonDateField", "fields/common-date-field");

Mail.registerAutoload("UnstructuredField", "fields/unstructured-field");
Mail.registerAutoload("NamedUnstructuredField", "fields/named-unstructured-field");
Mail.registerAutoload("StructuredField", "fields/structured-field");
Mail.registerAutoload("OptionalField", "fields/optional-field");

Mail.registerAutoload("BccField", "fields/bcc-field");
Mail.registerAutoload("CcField", "fields/cc-field");
Mail.registerAutoload("CommentsField", "fields/comments-field");
Mail.registerAutoload("ContentDescriptionField", "fields/content-description-field");
Mail.registerAutoload("ContentDispositionField", "fields/content-disposition-field");
Mail.registerAutoload("ContentIdField", "fields/content-id-field");
Mail.registerAutoload("ContentLocationField", "fields/content-location-field");
Mail.registerAutoload("ContentTransferEncodingField", "fields/content-transfer-encoding-field");
Mail.registerAutoload("ContentTypeField", "fields/content-type-field");
Mail.registerAutoload("DateField", "fields/date-field");
Mail.registerAutoload("FromField", "fields/from-field");
Mail.registerAutoload("InReplyToField", "fields/in-reply-to-field");
Mail.registerAutoload("KeywordsField", "fields/keywords-field");
Mail.registerAutoload("MessageIdField", "fields/message-id-field");
Mail.registerAutoload("MimeVersionField", "fields/mime-version-field");
Mail.registerAutoload("NamedStructuredField", "fields/named-structured-field");
Mail.registerAutoload("ReceivedField", "fields/received-field");
Mail.registerAutoload("ReferencesField", "fields/references-field");
Mail.registerAutoload("ReplyToField", "fields/reply-to-field");
Mail.registerAutoload("ResentBccField", "fields/resent-bcc-field");
Mail.registerAutoload("ResentCcField", "fields/resent-cc-field");
Mail.registerAutoload("ResentDateField", "fields/resent-date-field");
Mail.registerAutoload("ResentFromField", "fields/resent-from-field");
Mail.registerAutoload("ResentMessageIdField", "fields/resent-message-id-field");
Mail.registerAutoload("ResentSenderField", "fields/resent-sender-field");
Mail.registerAutoload("ResentToField", "fields/resent-to-field");
Mail.registerAutoload("ReturnPathField", "fields/return-path-field");
Mail.registerAutoload("SenderField", "fields/sender-field");
Mail.registerAutoload("SubjectField", "fields/subject-field");
Mail.registerAutoload("ToField", "fields/to-field");

Mail.registerAutoload("ParameterHash", "fields/parameter-hash");
