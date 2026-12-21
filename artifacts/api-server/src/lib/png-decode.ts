/**
 * Minimal PNG decoder for lead-photo checks. 8-bit gray, RGB, palette, and
 * alpha variants, non-interlaced. Uses Node zlib only.
 */
import { inflateSync } from "node:zlib";
import type { DecodedImage } from "./jpeg-decode";

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(input: Uint8Array): DecodedImage | null {
  if (input.length < 24) return null;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (input[i] !== sig[i]) return null;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  let palette: Uint8Array | null = null;
  let pos = 8;
  const u32 = (i: number) => ((input[i] << 24) | (input[i + 1] << 16) | (input[i + 2] << 8) | input[i + 3]) >>> 0;
  try {
    while (pos + 8 <= input.length) {
      const len = u32(pos);
      const type = String.fromCharCode(input[pos + 4], input[pos + 5], input[pos + 6], input[pos + 7]);
      const start = pos + 8;
      if (start + len + 4 > input.length) return null;
      if (type === "IHDR") {
        width = u32(start);
        height = u32(start + 4);
        depth = input[start + 8];
        color = input[start + 9];
        interlace = input[start + 12];
      } else if (type === "PLTE") {
        palette = input.subarray(start, start + len);
      } else if (type === "IDAT") {
        idat.push(input.subarray(start, start + len));
      } else if (type === "IEND") {
        break;
      }
      pos = start + len + 4;
    }
  } catch {
    return null;
  }
  if (!width || !height || depth !== 8 || interlace !== 0 || !idat.length) return null;
  const channels = color === 0 ? 1 : color === 2 ? 3 : color === 3 ? 1 : color === 4 ? 2 : color === 6 ? 4 : 0;
  if (!channels) return null;
  if (color === 3 && !palette) return null;
  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.concat(idat.map((part) => Buffer.from(part))));
  } catch {
    return null;
  }
  const stride = width * channels;
  if (inflated.length < (stride + 1) * height) return null;
  const recon = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[src + x];
      const a = x >= channels ? recon[dst + x - channels] : 0;
      const b = y > 0 ? recon[dst - stride + x] : 0;
      const c = y > 0 && x >= channels ? recon[dst - stride + x - channels] : 0;
      let val = raw;
      if (filter === 1) val = raw + a;
      else if (filter === 2) val = raw + b;
      else if (filter === 3) val = raw + ((a + b) >> 1);
      else if (filter === 4) val = raw + paeth(a, b, c);
      else if (filter !== 0) return null;
      recon[dst + x] = val & 255;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, p = 0; i < width * height; i++) {
    let r = 0, g = 0, b = 0;
    if (color === 0 || color === 4) {
      r = g = b = recon[p];
      p += channels;
    } else if (color === 2 || color === 6) {
      r = recon[p]; g = recon[p + 1]; b = recon[p + 2];
      p += channels;
    } else {
      const idx = recon[p++] * 3;
      r = palette![idx]; g = palette![idx + 1]; b = palette![idx + 2];
    }
    const o = i * 3;
    rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
  }
  return { width, height, rgb };
}
