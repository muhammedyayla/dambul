export type ImageVariant = "pin" | "avatar" | "card" | "detail";

const VARIANT_SPEC: Record<ImageVariant, { w: number; q: number; cloudQ: string }> = {
  pin: { w: 112, q: 58, cloudQ: "auto:low" },
  avatar: { w: 144, q: 62, cloudQ: "auto:low" },
  card: { w: 380, q: 64, cloudQ: "auto:low" },
  detail: { w: 640, q: 68, cloudQ: "auto:low" },
};

/**
 * Görsel URL'lerini ekran ve kart boyutuna uygun en hafif WebP/Cloudinary sürümüne dönüştürür.
 * Mevcut dönüşüm parametrelerini de güncelleyerek thumbnail'lerin her zaman küçük boyutta inmesini sağlar.
 */
export function optimizeImageUrl(
  url: string | null | undefined,
  variant: ImageVariant = "card"
): string | null {
  if (!url) return null;
  const spec = VARIANT_SPEC[variant];

  try {
    if (url.includes("images.unsplash.com/")) {
      const parsed = new URL(url);
      parsed.searchParams.set("w", String(spec.w));
      parsed.searchParams.set("q", String(spec.q));
      parsed.searchParams.set("auto", "format");
      parsed.searchParams.set("fm", "webp");
      parsed.searchParams.set("fit", "crop");
      return parsed.toString();
    }

    if (url.includes("res.cloudinary.com/") && url.includes("/upload/")) {
      const stripped = url.replace(
        /\/upload\/(?:f_auto|q_[^/,]+|w_\d+|c_[^/,]+)(?:,[^/]+)*\//,
        "/upload/"
      );
      return stripped.replace(
        "/upload/",
        `/upload/f_auto,q_${spec.cloudQ},w_${spec.w},c_limit/`
      );
    }

    if (url.includes("googleusercontent.com/") && /=s\d+-c/.test(url)) {
      return url.replace(/=s\d+-c/, `=s${spec.w}-c`);
    }
  } catch {
    return url;
  }

  return url;
}
