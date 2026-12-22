import { v2 as cloud } from "cloudinary";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { writeFile, unlink, mkdir } from "node:fs/promises";

export async function savePhoto(file) {
  if (!file) return;
  let data;
  try {
    data = await sharp(file.buffer, { limitInputPixels: 30000000 })
      .rotate()
      .resize(1600, 1200, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
  } catch {
    throw Object.assign(Error("Choose a valid photo under 30 megapixels."), {
      status: 400,
    });
  }
  if (process.env.CLOUDINARY_URL) {
    const photo = await new Promise((resolve, reject) =>
      cloud.uploader
        .upload_stream({ folder: "wanderlust" }, (err, r) =>
          err ? reject(err) : resolve(r),
        )
        .end(data),
    );
    return { image: photo.secure_url, cloudId: photo.public_id };
  }
  await mkdir("uploads", { recursive: true });
  const image = "/uploads/" + randomUUID() + ".webp";
  await writeFile("." + image, data);
  return { image, cloudId: null };
}
export async function discard({ image, cloudId } = {}) {
  try {
    if (cloudId) await cloud.uploader.destroy(cloudId);
    else if (/^\/uploads\/[\da-f-]+\.webp$/.test(image))
      await unlink("." + image);
  } catch (e) {
    console.error("Photo cleanup failed", e.message);
  }
}
