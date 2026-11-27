export { automaticArchiveRecord, mergeArchiveRecords } from "./archive-rounds.js?v=20261127-rounds";

const photoLimit = 180 * 1024;
const photoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function prepareArchivePhoto(file) {
  if (!photoTypes.has(file.type) || file.size > 20 * 1024 * 1024) {
    throw new Error("20MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.");
  }

  let image;
  try {
    image = await createImageBitmap(file);
  } catch (_error) {
    throw new Error("사진을 열지 못했습니다. 이미지 파일을 확인해 주세요.");
  }

  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    for (const [limit, quality] of [[1440, 0.82], [1120, 0.78], [840, 0.74], [600, 0.68]]) {
      const scale = Math.min(1, limit / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (photo && photo.size <= photoLimit) return photo;
    }
    throw new Error("사진을 저장할 크기로 줄이지 못했습니다. 더 작은 사진을 선택해 주세요.");
  } finally {
    image.close();
  }
}
