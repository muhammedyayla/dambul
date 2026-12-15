import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { apiPost } from "./api";

export type UploadedPhoto = {
  url: string;
  public_id: string | null;
};

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const ALLOWED_IMAGE_MIMES: ReadonlySet<AllowedImageMime> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MIME_ERROR_MESSAGE =
  "Yalnızca JPEG, PNG veya WebP formatında fotoğraf yükleyebilirsiniz.";

const SIZE_ERROR_MESSAGE =
  "Fotoğraf boyutu en fazla 5 MB olabilir. Lütfen daha küçük bir görsel seçin.";

function normalizeAllowedMime(raw: string | null | undefined): AllowedImageMime | null {
  if (typeof raw !== "string") return null;
  const clean = raw.split(";")[0].trim().toLowerCase();
  if (clean === "image/jpg" || clean === "image/jpeg") return "image/jpeg";
  if (clean === "image/png") return "image/png";
  if (clean === "image/webp") return "image/webp";
  return null;
}

function extensionForMime(mime: AllowedImageMime): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

function stripBase64DataPrefix(raw: string): string {
  return raw.replace(/^data:[^;,]+;base64,/i, "").replace(/\s+/g, "");
}

function estimateBase64Bytes(base64: string): number {
  const clean = stripBase64DataPrefix(base64);
  if (!clean) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function detectBase64MagicMime(base64: string): AllowedImageMime | null {
  const clean = stripBase64DataPrefix(base64);
  if (clean.startsWith("/9j/")) return "image/jpeg";
  if (clean.startsWith("iVBORw0KGgo")) return "image/png";
  if (clean.startsWith("UklGR")) return "image/webp";
  return null;
}

function assertMaxUploadSize(bytes: number | null | undefined): void {
  if (typeof bytes === "number" && Number.isFinite(bytes) && bytes > MAX_UPLOAD_BYTES) {
    throw new Error(SIZE_ERROR_MESSAGE);
  }
}

function extractExtension(nameOrUri: string | null | undefined): string | null {
  if (!nameOrUri) return null;
  const lower = nameOrUri.trim().toLowerCase();
  if (lower.startsWith("data:") || lower.startsWith("blob:")) return null;
  const clean = nameOrUri.split(/[?#]/)[0];
  const lastSeg = clean.split("/").pop() || "";
  const dotIdx = lastSeg.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === lastSeg.length - 1) return null;
  return lastSeg.slice(dotIdx + 1).toLowerCase();
}

function mimeFromExtension(ext: string | null): AllowedImageMime | null {
  if (!ext) return null;
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}

function resolveAllowedMime(
  asset: ImagePicker.ImagePickerAsset,
  detectedBlobMime?: string | null
): AllowedImageMime {
  if (asset.mimeType && asset.mimeType.trim()) {
    const allowed = normalizeAllowedMime(asset.mimeType);
    if (!allowed) throw new Error(MIME_ERROR_MESSAGE);
    return allowed;
  }

  if (asset.uri && asset.uri.trim().toLowerCase().startsWith("data:")) {
    const match = asset.uri.trim().match(/^data:([^;,]+)/i);
    const allowed = normalizeAllowedMime(match?.[1]);
    if (!allowed) throw new Error(MIME_ERROR_MESSAGE);
    return allowed;
  }

  if (detectedBlobMime && detectedBlobMime.trim()) {
    const cleanBlobType = detectedBlobMime.split(";")[0].trim().toLowerCase();
    if (cleanBlobType !== "application/octet-stream") {
      const allowed = normalizeAllowedMime(cleanBlobType);
      if (!allowed) throw new Error(MIME_ERROR_MESSAGE);
      return allowed;
    }
  }

  const ext = extractExtension(asset.fileName) || extractExtension(asset.uri);
  if (ext) {
    const allowed = mimeFromExtension(ext);
    if (!allowed) throw new Error(MIME_ERROR_MESSAGE);
    return allowed;
  }

  if (asset.base64) {
    const magic = detectBase64MagicMime(asset.base64);
    if (magic) return magic;
  }

  throw new Error(MIME_ERROR_MESSAGE);
}

async function inspectUriBlob(
  uri: string
): Promise<{ size: number | null; type: string | null }> {
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return {
      size: typeof blob.size === "number" && Number.isFinite(blob.size) ? blob.size : null,
      type: blob.type || null,
    };
  } catch {
    return { size: null, type: null };
  }
}

/** Web ortamında görseli yüklemeden önce 960px WebP olarak sıkıştırır. */
async function compressWebImageToBase64(
  uri: string
): Promise<{ base64: string; mime: AllowedImageMime } | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const maxDim = 960;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webpData = canvas.toDataURL("image/webp", 0.76);
        const isWebp = webpData.startsWith("data:image/webp");
        const finalData = isWebp ? webpData : canvas.toDataURL("image/jpeg", 0.76);
        const mime: AllowedImageMime = isWebp ? "image/webp" : "image/jpeg";
        const base64 = finalData.split(",")[1] || "";
        resolve(base64 ? { base64, mime } : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = uri;
  });
}

export async function uploadImageAsset(
  asset: ImagePicker.ImagePickerAsset
): Promise<UploadedPhoto> {
  assertMaxUploadSize(asset.fileSize);

  // Explicit MIME & extension rejections upfront (before any web canvas rendering or upload)
  if (asset.mimeType && !normalizeAllowedMime(asset.mimeType)) {
    throw new Error(MIME_ERROR_MESSAGE);
  }
  const explicitExt = extractExtension(asset.fileName) || extractExtension(asset.uri);
  if (explicitExt && !mimeFromExtension(explicitExt)) {
    throw new Error(MIME_ERROR_MESSAGE);
  }

  if (asset.uri && asset.uri.trim().toLowerCase().startsWith("data:")) {
    const match = asset.uri.trim().match(/^data:([^;,]+)(;base64)?,(.*)$/i);
    if (!match || !normalizeAllowedMime(match[1])) {
      throw new Error(MIME_ERROR_MESSAGE);
    }
    if (match[2]) {
      assertMaxUploadSize(estimateBase64Bytes(match[3]));
    } else {
      assertMaxUploadSize(match[3].length);
    }
  }

  let detectedBlobMime: string | null = null;
  if (
    asset.uri &&
    !asset.base64 &&
    !asset.uri.trim().toLowerCase().startsWith("data:") &&
    (!asset.mimeType || asset.fileSize == null)
  ) {
    const blobInfo = await inspectUriBlob(asset.uri);
    assertMaxUploadSize(blobInfo.size);
    detectedBlobMime = blobInfo.type;
  }

  const allowedMime = resolveAllowedMime(asset, detectedBlobMime);
  if (!ALLOWED_IMAGE_MIMES.has(allowedMime)) {
    throw new Error(MIME_ERROR_MESSAGE);
  }

  if (Platform.OS === "web" && asset.uri) {
    const compressed = await compressWebImageToBase64(asset.uri);
    if (compressed) {
      if (!ALLOWED_IMAGE_MIMES.has(compressed.mime)) {
        throw new Error(MIME_ERROR_MESSAGE);
      }
      assertMaxUploadSize(estimateBase64Bytes(compressed.base64));
      return apiPost<UploadedPhoto>("/api/upload", {
        image_base64: compressed.base64,
        mime: compressed.mime,
      });
    }
  }

  if (asset.base64) {
    const cleanBase64 = stripBase64DataPrefix(asset.base64);
    const magicMime = detectBase64MagicMime(cleanBase64);
    if (!magicMime) {
      throw new Error(MIME_ERROR_MESSAGE);
    }
    assertMaxUploadSize(estimateBase64Bytes(cleanBase64));
    return apiPost<UploadedPhoto>("/api/upload", {
      image_base64: cleanBase64,
      mime: allowedMime,
    });
  }

  const uri = asset.uri;
  const rawName = (asset.fileName || uri.split("/").pop() || "photo")
    .split(/[?#]/)[0]
    .replace(/[^\w.\-]+/g, "_");
  const baseName = rawName.replace(/\.[^.]+$/, "") || "photo";
  const safeName = `${baseName}.${extensionForMime(allowedMime)}`;
  const formData = new FormData();
  formData.append("photo", {
    uri,
    name: safeName,
    type: allowedMime,
  } as any);
  return apiPost<UploadedPhoto>("/api/upload", formData);
}

export async function uploadImageFromUri(uri: string): Promise<UploadedPhoto> {
  return uploadImageAsset({ uri } as ImagePicker.ImagePickerAsset);
}

export async function pickAndUploadPhoto(): Promise<UploadedPhoto | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error("Galeri izni gereklidir.");
  }

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [4, 5],
    quality: 0.62,
    base64: Platform.OS !== "web",
    exif: false,
  });

  if (res.canceled || !res.assets?.[0]) return null;
  return uploadImageAsset(res.assets[0]);
}
