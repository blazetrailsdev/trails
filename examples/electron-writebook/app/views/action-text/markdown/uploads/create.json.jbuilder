await json.message("File uploaded successfully");
await json.fileName(this.upload.filename.toString());
await json.mimetype(this.upload.contentType);
await json.fileUrl(this.upload.slugPath());
