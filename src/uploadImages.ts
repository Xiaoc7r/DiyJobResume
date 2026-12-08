const rasterFormats = ["image/png", "image/jpeg", "image/webp"];
export const maxPictureSourceLength = 2_200_000;

export const imageUploads = {
  证件照: { limit: 15, edge: 1200 },
  校徽: { limit: 1.5, edge: 0 },
  图标: { limit: 15, edge: 1400 },
};

export type ImageUploadKind = keyof typeof imageUploads;

export function uploadFormats(kind: ImageUploadKind) {
  return kind === "图标" ? "PNG · JPG · WebP · SVG" : "PNG · JPG · WebP";
}

export function uploadAccept(kind: ImageUploadKind) {
  return [
    ...rasterFormats,
    ...(kind === "图标" ? ["image/svg+xml", ".svg"] : []),
  ].join(",");
}

export async function readUploadImage(file: File, kind: ImageUploadKind) {
  const { limit, edge } = imageUploads[kind];
  const svg =
    kind === "图标" &&
    (file.type === "image/svg+xml" ||
      (!file.type && /\.svg$/i.test(file.name)));
  if (
    (!svg && !rasterFormats.includes(file.type)) ||
    !file.size ||
    file.size > limit * 1_000_000
  )
    throw new Error(`请选择 ${limit} MB 以内的 ${uploadFormats(kind)} 图片。`);

  const url = URL.createObjectURL(
    svg && !file.type ? new Blob([file], { type: "image/svg+xml" }) : file,
  );
  try {
    // Decode SVG as an image and save only its pixels.
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight)
      throw new Error("图片尺寸无效。");
    if (!edge) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("图片读取失败，请重新选择。"));
        reader.readAsDataURL(file);
      });
    }

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("图片暂时无法处理，请重试。");
    let scale = Math.min(
      1,
      edge / Math.max(image.naturalWidth, image.naturalHeight),
    );
    for (let pass = 0; pass < 3; pass++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const lossless =
        kind === "图标" && (svg || file.type === "image/png")
          ? canvas.toDataURL("image/png")
          : "";
      if (lossless && lossless.length < maxPictureSourceLength) return lossless;
      const src = canvas.toDataURL("image/webp", 0.92);
      if (src.startsWith("data:image/") && src.length < maxPictureSourceLength)
        return src;
      scale *= 0.7;
    }
    throw new Error("图片处理后仍然过大，请换一张。");
  } finally {
    URL.revokeObjectURL(url);
  }
}
