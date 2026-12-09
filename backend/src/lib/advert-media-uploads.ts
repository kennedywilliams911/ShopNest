import { mkdir, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { uploadsDirectory } from "./uploads.js";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const localMediaPath = /^\/uploads\/[a-zA-Z0-9-]+\.(jpg|png|webp|mp4|webm)$/;
const mediaTypes = {
  "image/jpeg": {
    extension: "jpg",
    mediaType: "image",
    signature: (data: Buffer) =>
      data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  "image/png": {
    extension: "png",
    mediaType: "image",
    signature: (data: Buffer) =>
      data.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
  },
  "image/webp": {
    extension: "webp",
    mediaType: "image",
    signature: (data: Buffer) =>
      data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP",
  },
  "video/mp4": {
    extension: "mp4",
    mediaType: "video",
    signature: (data: Buffer) =>
      data.length >= 12 && data.toString("ascii", 4, 8) === "ftyp",
  },
  "video/webm": {
    extension: "webm",
    mediaType: "video",
    signature: (data: Buffer) =>
      data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  },
} as const;

type MediaType = "image" | "video";

const configureCloudinary = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
    );
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return cloudName;
};

export async function saveAdvertMedia(dataUrl: unknown): Promise<{
  url: string;
  mediaType: MediaType;
}> {
  if (typeof dataUrl !== "string") {
    throw new Error("Choose an image or video to upload.");
  }
  const match =
    /^data:(image\/(?:jpeg|png|webp)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      dataUrl,
    );
  if (!match) {
    throw new Error("Use a JPEG, PNG, WebP, MP4, or WebM file.");
  }

  const mimeType = match[1] as keyof typeof mediaTypes;
  const media = mediaTypes[mimeType];
  const data = Buffer.from(match[2]!, "base64");
  const maxBytes = media.mediaType === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (data.length === 0 || data.length > maxBytes) {
    const mediaLabel = media.mediaType === "video" ? "Video" : "Image";
    const maxMegabytes = media.mediaType === "video" ? 50 : 20;
    throw new Error(`${mediaLabel} must be no larger than ${maxMegabytes} MB.`);
  }
  if (!media.signature(data)) {
    throw new Error("The uploaded file does not match its media type.");
  }

  if (process.env.NODE_ENV === "test") {
    const filename = `${randomUUID()}.${media.extension}`;
    await mkdir(uploadsDirectory, { recursive: true });
    await writeFile(path.join(uploadsDirectory, filename), data, {
      flag: "wx",
    });
    return { url: `/uploads/${filename}`, mediaType: media.mediaType };
  }

  configureCloudinary();
  const uploaded = await cloudinary.uploader.upload(dataUrl, {
    folder: "shopnest/adverts",
    resource_type: media.mediaType,
    ...(media.mediaType === "video" ? { timeout: 300_000 } : {}),
  });
  if (
    !uploaded.secure_url ||
    !uploaded.secure_url.startsWith("https://res.cloudinary.com/")
  ) {
    throw new Error("Cloudinary returned an invalid media URL.");
  }
  return { url: uploaded.secure_url, mediaType: media.mediaType };
}

export async function removeAdvertMedia(
  url: string,
  mediaType: MediaType,
): Promise<void> {
  if (localMediaPath.test(url)) {
    await unlink(path.join(uploadsDirectory, path.basename(url))).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return;
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const parts = parsedUrl.pathname.split("/").filter(Boolean);
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname !== "res.cloudinary.com" ||
    parts[0] !== cloudName ||
    parts[1] !== mediaType ||
    parts[2] !== "upload"
  ) {
    return;
  }
  const assetParts = parts.slice(3);
  if (assetParts[0] && /^v\d+$/.test(assetParts[0])) assetParts.shift();
  const filename = assetParts.pop();
  if (!filename) return;
  assetParts.push(filename.replace(/\.[^.]+$/, ""));
  configureCloudinary();
  const result = await cloudinary.uploader.destroy(assetParts.join("/"), {
    resource_type: mediaType,
    invalidate: true,
  });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(`Cloudinary could not delete media: ${result.result}.`);
  }
}
