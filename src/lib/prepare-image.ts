/**
 * Yüklemeden önce fotoğrafı tarayıcıda hazırlar:
 *  - En uzun kenarı 4032 px'e küçültür (telefon kamerasının kendi çözünürlüğü; uzun fişlerdeki küçük yazılar okunaklı kalır)
 *  - Dosya 7 MB'ı geçerse önce kaliteyi, sonra boyutu düşürür (sunucu sınırı 8 MB)
 *  - JPEG'e çevirir: iPhone'un HEIC fotoğrafları da sunucunun kabul ettiği biçime döner
 *  - Fotoğrafın yönünü (EXIF) uygular ve konum dahil tüm üst veriyi atar (gizlilik)
 * Çözülemeyen bir dosyada, sunucunun zaten kabul ettiği türdense özgün dosyayı döndürür.
 */
const MAX_EDGE = 4032;
const TARGET_BYTES = 7 * 1024 * 1024;
const SERVER_OK = ["image/jpeg", "image/png", "image/webp"];
const SERVER_MAX = 8 * 1024 * 1024;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode")); };
    img.src = url;
  });
}

export class ImagePrepError extends Error {}

export async function prepareImage(file: File): Promise<File> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    if (SERVER_OK.includes(file.type) && file.size <= SERVER_MAX) return file;
    throw new ImagePrepError("unreadable");
  }
  // Tarayıcı <img> çizerken EXIF yönünü uygular; naturalWidth/Height döndürülmüş boyutlardır.
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) throw new ImagePrepError("unreadable");
  const encode = (scale: number, quality: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    ctx.fillStyle = "#fff"; // saydam PNG'ler siyaha dönmesin
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
  };
  let scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  let blob: Blob | null = null;
  // iOS'ta çok büyük tuvaller sessizce boş döner; 16,7 MP'yi aşmayacak şekilde başlanır.
  scale = Math.min(scale, Math.sqrt(16_000_000 / (w * h)));
  for (const quality of [0.9, 0.82, 0.72]) {
    blob = await encode(scale, quality);
    if (!blob || blob.size <= TARGET_BYTES) break;
  }
  while (blob && blob.size > TARGET_BYTES && scale > 0.2) {
    scale *= 0.8;
    blob = await encode(scale, 0.8);
  }
  if (!blob || blob.size > TARGET_BYTES) {
    if (SERVER_OK.includes(file.type) && file.size <= SERVER_MAX) return file;
    throw new ImagePrepError("unreadable");
  }
  const name = (file.name.replace(/\.[^.]+$/, "") || "fis") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
