export function formatBytes(bytes) {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB"];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export const canCopyImages = () =>
  typeof navigator !== "undefined" && Boolean(navigator.clipboard?.write) && typeof ClipboardItem !== "undefined";

async function toPngBlob(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("PNG encode failed"))), "image/png");
  });
}

export async function copyImageFromUrl(url) {
  if (!canCopyImages()) throw new Error("Image copy is not supported in this browser.");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to fetch image");
  const pngBlob = await toPngBlob(await response.blob());
  await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
}

export async function copyText(text) {
  if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
  await navigator.clipboard.writeText(text);
}

/** Splits text into safe plain-text and link tokens without innerHTML. */
export function tokenizeLinks(text) {
  const source = String(text || "");
  const urlRe = /(https?:\/\/[^\s<>"'`]+)/g;
  const tokens = [];
  let last = 0;
  for (const match of source.matchAll(urlRe)) {
    const idx = match.index ?? 0;
    if (idx > last) tokens.push({ type: "text", value: source.slice(last, idx) });
    let raw = match[0];
    let trailing = "";
    while (/[.,!?;:)\]]$/.test(raw)) {
      trailing = raw.slice(-1) + trailing;
      raw = raw.slice(0, -1);
    }
    tokens.push({ type: "link", value: raw });
    if (trailing) tokens.push({ type: "text", value: trailing });
    last = idx + match[0].length;
  }
  if (last < source.length) tokens.push({ type: "text", value: source.slice(last) });
  return tokens;
}
