
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { GridFSBucket, ObjectId } from "mongodb";
import { env } from "../config/env";
import { connectDB } from "../config/db";

// Local storage root (development only).
const backendDir = path.resolve(__dirname, "../..");
const root = () => path.resolve(backendDir, env.UPLOAD_DIR);

// Vercel uses MongoDB GridFS because its local filesystem is not persistent.
const isVercel = process.env.VERCEL === "1";

// Enable R2 only when all four credentials are configured.
const r2Enabled = Boolean(
  env.R2_ACCOUNT_ID &&
  env.R2_ACCESS_KEY_ID &&
  env.R2_SECRET_ACCESS_KEY &&
  env.R2_BUCKET_NAME
);

// Private Cloudflare R2 S3-compatible client.
const r2 = r2Enabled
  ? new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    })
  : null;

const GRIDFS_PREFIX = "gridfs:";

let gridfsBucket: GridFSBucket | null = null;

async function getGridFSBucket(): Promise<GridFSBucket> {
  await connectDB();

  const db = (await import("mongoose")).default.connection.db;

  if (!db) {
    throw new Error("MongoDB database connection is not ready");
  }

  if (!gridfsBucket) {
    gridfsBucket = new GridFSBucket(db, {
      bucketName: "jobbridge_files",
    });
  }

  return gridfsBucket;
}

function validateKey(key: string): void {
  if (
    !key ||
    key.startsWith("/") ||
    key.includes("\\") ||
    path.posix.normalize(key) !== key ||
    key.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("Invalid storage key");
  }
}

/** Resolves a storage key safely inside the local upload directory. */
export function resolveKey(key: string): string {
  validateKey(key);

  const storageRoot = root();
  const full = path.resolve(storageRoot, key);

  if (
    full !== storageRoot &&
    !full.startsWith(storageRoot + path.sep)
  ) {
    throw new Error("Invalid storage key");
  }

  return full;
}

/** Save a file to R2, Vercel GridFS, or local disk. */
async function saveFile(
  key: string,
  data: Buffer,
  contentType: string
): Promise<string> {
  validateKey(key);

  if (r2) {
    await r2.send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET_NAME!,
        Key: key,
        Body: data,
        ContentType: contentType,
      })
    );

    return key;
  }

  if (isVercel) {
    const bucket = await getGridFSBucket();

    const fileId = await new Promise<ObjectId>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(
        path.basename(key),
        {
          metadata: {
            storageKey: key,
            contentType,
          },
        }
      );

      uploadStream.once("error", reject);
      uploadStream.once("finish", () => {
        resolve(uploadStream.id as ObjectId);
      });

      Readable.from(data).pipe(uploadStream);
    });

    return `${GRIDFS_PREFIX}${fileId.toString()}`;
  }

  const full = resolveKey(key);
  await fsp.mkdir(path.dirname(full), { recursive: true });
  await fsp.writeFile(full, data, {
    flag: "wx",
    mode: 0o600,
  });

  return key;
}

/** Saves a resume under a server-generated private key. */
export async function saveResumeFile(
  userId: string,
  data: Buffer
): Promise<string> {
  const key = path.posix.join(
    "resumes",
    userId,
    `${crypto.randomUUID()}.pdf`
  );

  return saveFile(key, data, "application/pdf");
}

/** Stores a validated candidate profile photo. */
export async function saveProfilePhoto(
  userId: string,
  ext: "jpg" | "png" | "webp",
  data: Buffer
): Promise<string> {
  const mimeTypes = {
    jpg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };

  const key = path.posix.join(
    "profile-photos",
    userId,
    `${crypto.randomUUID()}.${ext}`
  );

  return saveFile(key, data, mimeTypes[ext]);
}

/** Stores sensitive company verification documents privately. */
export async function saveCompanyVerificationFile(
  companyId: string,
  data: Buffer
): Promise<string> {
  const key = path.posix.join(
    "company-verification",
    companyId,
    `${crypto.randomUUID()}.pdf`
  );

  return saveFile(key, data, "application/pdf");
}

/** Read a private file from R2, GridFS, or local disk. */
export async function readFileBuffer(
  key: string
): Promise<Buffer | null> {
  if (key.startsWith(GRIDFS_PREFIX)) {
    const idString = key.slice(GRIDFS_PREFIX.length);

    if (!ObjectId.isValid(idString)) {
      throw new Error("Invalid GridFS storage key");
    }

    const bucket = await getGridFSBucket();
    const chunks: Buffer[] = [];

    try {
      const stream = bucket.openDownloadStream(new ObjectId(idString));

      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }

      return Buffer.concat(chunks);
    } catch (error) {
      const err = error as { code?: number; message?: string };

      if (
        err.code === 26 ||
        err.message?.includes("FileNotFound")
      ) {
        return null;
      }

      throw error;
    }
  }

  validateKey(key);

  if (r2) {
    try {
      const result = await r2.send(
        new GetObjectCommand({
          Bucket: env.R2_BUCKET_NAME!,
          Key: key,
        })
      );

      if (!result.Body) return null;

      const bytes = await result.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (error) {
      const err = error as {
        name?: string;
        $metadata?: { httpStatusCode?: number };
      };

      if (
        err.name === "NoSuchKey" ||
        err.name === "NotFound" ||
        err.$metadata?.httpStatusCode === 404
      ) {
        return null;
      }

      throw error;
    }
  }

  try {
    return await fsp.readFile(resolveKey(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

/** Delete a private file from R2, GridFS, or local disk. */
export async function deleteFile(key: string): Promise<void> {
  try {
    if (key.startsWith(GRIDFS_PREFIX)) {
      const idString = key.slice(GRIDFS_PREFIX.length);

      if (!ObjectId.isValid(idString)) {
        throw new Error("Invalid GridFS storage key");
      }

      const bucket = await getGridFSBucket();
      await bucket.delete(new ObjectId(idString));
      return;
    }

    validateKey(key);

    if (r2) {
      await r2.send(
        new DeleteObjectCommand({
          Bucket: env.R2_BUCKET_NAME!,
          Key: key,
        })
      );
    } else {
      await fsp.unlink(resolveKey(key));
    }
  } catch (error) {
    if (
      !key.startsWith(GRIDFS_PREFIX) &&
      !r2 &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return;
    }

    console.error(
      "Failed to delete stored file:",
      error instanceof Error ? error.message : error
    );
  }
}

/** Indicates whether cloud storage is active. */
export const isCloudStorageEnabled = () => Boolean(r2 || isVercel);
