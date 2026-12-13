import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { apiPost } from "./api";

export type UploadedPhoto = {
  url: string;
  public_id: string | null;
};

function mimeFromAsset(asset: ImagePicker.ImagePickerAsset): string {
  const raw = (asset.mimeType || "").toLowerCase();
  if (raw === "image/jpg") return "image/jpeg";
  if (raw.startsWith("image/")) return raw;
  const name = (asset.fileName || asset.uri).split("?")[0];
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "heic" || ext === "heif") return "image/heic";
  return "image/jpeg";
}

/** Web ortamında görseli yüklemeden önce 960px WebP olarak sıkıştırır. */
async function compressWebImageToBase64(uri: string): Promise<{ base64: string; mime: string } | null> {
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
        const mime = isWebp ? "image/webp" : "image/jpeg";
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
  if (Platform.OS === "web" && asset.uri) {
    const compressed = await compressWebImageToBase64(asset.uri);
    if (compressed) {
      return apiPost<UploadedPhoto>("/api/upload", {
        image_base64: compressed.base64,
        mime: compressed.mime,
      });
    }
  }

  if (asset.base64) {
    return apiPost<UploadedPhoto>("/api/upload", {
      image_base64: asset.base64,
      mime: mimeFromAsset(asset),
    });
  }

  const uri = asset.uri;
  const filename = (asset.fileName || uri.split("/").pop() || "photo.jpg").replace(
    /[^\w.\-]+/g,
    "_"
  );
  const safeName = filename.includes(".") ? filename : `${filename}.jpg`;
  const formData = new FormData();
  formData.append("photo", {
    uri,
    name: safeName,
    type: mimeFromAsset(asset),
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
