import { mkdir, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";

export const uploadsDirectory = path.resolve(process.cwd(), "uploads");

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const localImagePath = /^\/uploads\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/;
const imageTypes = {
  jpeg: {
    extension: "jpg",
    signature: (data: Buffer) =>
      data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  png: {
    extension: "png",
    signature: (data: Buffer) =>
      data.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
  },
  webp: {
    extension: "webp",
    signature: (data: Buffer) =>
      data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP",
  },
} as const;

const cloudinaryConfig = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
    );
  }

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  return cloudName;
};

const cloudinaryPublicId = (imageUrl: string, cloudName: string): string | null => {
  try {
    const url = new URL(imageUrl);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "res.cloudinary.com"
    ) {
      return null;
    }

    const parts = url.pathname.split("/").filter(Boolean);
    if (
      parts[0] !== cloudName ||
      parts[1] !== "image" ||
      parts[2] !== "upload"
    ) {
      return null;
    }

    const assetParts = parts.slice(3);
    if (assetParts[0] && /^v\d+$/.test(assetParts[0])) {
      assetParts.shift();
    }
    const filename = assetParts.pop();
    if (!filename || !/\.(jpe?g|png|webp)$/i.test(filename)) {
      return null;
    }
    assetParts.push(filename.replace(/\.(jpe?g|png|webp)$/i, ""));
    return assetParts.join("/") || null;
  } catch {
    return null;
  }
};

export function isUploadedImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (localImagePath.test(value)) return true;

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloudName) return false;
  return cloudinaryPublicId(value, cloudName) !== null;
}

export async function saveUploadedImage(dataUrl: unknown): Promise<string> {
  if (typeof dataUrl !== "string") {
    throw new Error("Choose an image to upload.");
  }

  const match =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) {
    throw new Error("Use a JPEG, PNG, or WebP image.");
  }

  const type = match[1] as keyof typeof imageTypes;
  const data = Buffer.from(match[2]!, "base64");
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES) {
    throw new Error("Image must be no larger than 20 MB.");
  }
  if (!imageTypes[type].signature(data)) {
    throw new Error("The uploaded file does not match its image type.");
  }

  if (process.env.NODE_ENV === "test") {
    const filename = `${randomUUID()}.${imageTypes[type].extension}`;
    await mkdir(uploadsDirectory, { recursive: true });
    await writeFile(path.join(uploadsDirectory, filename), data, { flag: "wx" });
    return `/uploads/${filename}`;
  }

  cloudinaryConfig();
  const uploaded = await cloudinary.uploader.upload(dataUrl, {
    folder: "shopnest",
    resource_type: "image",
    allowed_formats: ["jpg", "png", "webp"],
  });
  if (!uploaded.secure_url || !isUploadedImageUrl(uploaded.secure_url)) {
    throw new Error("Cloudinary returned an invalid image URL.");
  }
  return uploaded.secure_url;
}

export async function removeUploadedImage(
  imageUrl: string | null | undefined,
): Promise<void> {
  if (!imageUrl) return;
  if (localImagePath.test(imageUrl)) {
    await unlink(path.join(uploadsDirectory, path.basename(imageUrl))).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      },
    );
    return;
  }

  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    return;
  }
  if (url.hostname !== "res.cloudinary.com") return;

  const cloudName = cloudinaryConfig();
  const publicId = cloudinaryPublicId(imageUrl, cloudName);
  if (!publicId) return;

  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: "image",
    invalidate: true,
  });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(`Cloudinary could not delete image: ${result.result}.`);
  }
}
