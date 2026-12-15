import mongoose from "mongoose";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export function covers() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: "covers",
  });
}

export async function storeCover(bytes, filename) {
  const upload = covers().openUploadStream(filename, {
    metadata: { contentType: "image/png" },
  });
  await pipeline(Readable.from([bytes]), upload);
  return upload.id;
}
