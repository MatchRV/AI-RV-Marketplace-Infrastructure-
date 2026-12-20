/**
 * Minimal JPEG decoder for lead-photo checks. Baseline and progressive,
 * 8-bit Huffman. No extra packages: production has no image library.
 */

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBRGB... length width*height*3 */
  rgb: Uint8Array;
}

const ZZ = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

interface Huff {
  maxcode: Int32Array;
  mincode: Int32Array;
  valptr: Int32Array;
  values: Uint8Array;
}

interface Comp {
  id: number;
  h: number;
  v: number;
  tq: number;
  td: number;
  ta: number;
  blocksX: number;
  blocksY: number;
  coeffs: Int16Array;
  pred: number;
}

class Bits {
  private pos: number;
  private buf = 0;
  private n = 0;
  constructor(private data: Uint8Array, start: number) {
    this.pos = start;
  }
  get offset() {
    return this.pos;
  }
  fill() {
    while (this.n <= 24) {
      if (this.pos >= this.data.length) {
        this.buf = (this.buf << 8) | 0xff;
        this.n += 8;
        continue;
      }
      let b = this.data[this.pos++];
      if (b === 0xff) {
        const n = this.data[this.pos];
        if (n === 0x00) this.pos++;
        else {
          this.pos--;
          b = 0xff;
        }
      }
      this.buf = (this.buf << 8) | b;
      this.n += 8;
    }
  }
  read(k: number): number {
    if (k === 0) return 0;
    this.fill();
    this.n -= k;
    return (this.buf >> this.n) & ((1 << k) - 1);
  }
  huff(table: Huff): number {
    let code = 0;
    for (let i = 1; i <= 16; i++) {
      code = (code << 1) | this.read(1);
      if (code <= table.maxcode[i]) return table.values[table.valptr[i] + code - table.mincode[i]];
    }
    return 0;
  }
  align() {
    this.n -= this.n % 8;
  }
  restart() {
    this.align();
    this.buf = 0;
    this.n = 0;
    // Skip a restart marker if the next bytes are one.
    if (this.pos + 1 < this.data.length && this.data[this.pos] === 0xff) {
      const m = this.data[this.pos + 1];
      if (m >= 0xd0 && m <= 0xd7) this.pos += 2;
    }
  }
}

function buildHuff(bits: Uint8Array, values: Uint8Array): Huff {
  const maxcode = new Int32Array(17).fill(-1);
  const mincode = new Int32Array(17);
  const valptr = new Int32Array(17);
  let code = 0;
  let k = 0;
  for (let i = 1; i <= 16; i++) {
    valptr[i] = k;
    mincode[i] = code;
    for (let j = 0; j < bits[i - 1]; j++) {
      k++;
      code++;
    }
    maxcode[i] = bits[i - 1] ? code - 1 : -1;
    code <<= 1;
  }
  return { maxcode, mincode, valptr, values };
}

function receive(bits: Bits, s: number): number {
  if (s === 0) return 0;
  const v = bits.read(s);
  return v < 1 << (s - 1) ? v - (1 << s) + 1 : v;
}

function idct(block: Float64Array, out: Float64Array) {
  const tmp = new Float64Array(64);
  for (let i = 0; i < 8; i++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) {
        const cu = u === 0 ? Math.SQRT1_2 : 1;
        sum += cu * block[i * 8 + u] * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      }
      tmp[i * 8 + x] = sum / 2;
    }
  }
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) {
        const cv = v === 0 ? Math.SQRT1_2 : 1;
        sum += cv * tmp[v * 8 + x] * Math.cos(((2 * y + 1) * v * Math.PI) / 16);
      }
      out[y * 8 + x] = sum / 2;
    }
  }
}

function clamp(v: number) {
  const n = Math.round(v + 128);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

export function decodeJpeg(input: Uint8Array): DecodedImage | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const quant: (Uint16Array | null)[] = [null, null, null, null];
  const dc: (Huff | null)[] = [null, null, null, null];
  const ac: (Huff | null)[] = [null, null, null, null];
  let width = 0;
  let height = 0;
  let progressive = false;
  let comps: Comp[] = [];
  let restart = 0;
  let pos = 2;

  const u16 = (i: number) => (input[i] << 8) | input[i + 1];

  try {
    while (pos < input.length) {
      if (input[pos] !== 0xff) {
        pos++;
        continue;
      }
      while (pos < input.length && input[pos] === 0xff) pos++;
      const marker = input[pos++];
      if (marker === 0xd9) break;
      if (marker === 0xda) {
        const len = u16(pos);
        const ns = input[pos + 2];
        let p = pos + 3;
        const scan: Comp[] = [];
        for (let i = 0; i < ns; i++) {
          const id = input[p++];
          const tdta = input[p++];
          const comp = comps.find((c) => c.id === id);
          if (!comp) return null;
          comp.td = tdta >> 4;
          comp.ta = tdta & 15;
          scan.push(comp);
        }
        const ss = input[p++];
        const se = input[p++];
        const ahal = input[p++];
        const ah = ahal >> 4;
        const al = ahal & 15;
        pos += len;
        pos = decodeScan(input, pos, scan, comps, width, height, progressive, ss, se, ah, al, dc, ac, restart);
        continue;
      }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
      if (pos + 1 >= input.length) break;
      const len = u16(pos);
      if (len < 2 || pos + len > input.length) return null;
      if (marker === 0xdb) {
        let p = pos + 2;
        const end = pos + len;
        while (p < end) {
          const pq = input[p] >> 4;
          const tq = input[p] & 15;
          p++;
          const table = new Uint16Array(64);
          for (let i = 0; i < 64; i++) {
            table[ZZ[i]] = pq ? u16(p) : input[p];
            p += pq ? 2 : 1;
          }
          quant[tq] = table;
        }
      } else if (marker === 0xc4) {
        let p = pos + 2;
        const end = pos + len;
        while (p < end) {
          const tc = input[p] >> 4;
          const th = input[p] & 15;
          p++;
          const bits = input.subarray(p, p + 16);
          p += 16;
          let n = 0;
          for (let i = 0; i < 16; i++) n += bits[i];
          const values = input.subarray(p, p + n);
          p += n;
          const table = buildHuff(bits, values);
          if (tc === 0) dc[th] = table;
          else ac[th] = table;
        }
      } else if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        progressive = marker === 0xc2;
        height = u16(pos + 3);
        width = u16(pos + 5);
        const nf = input[pos + 7];
        comps = [];
        let p = pos + 8;
        let maxH = 1;
        let maxV = 1;
        for (let i = 0; i < nf; i++) {
          const id = input[p];
          const h = input[p + 1] >> 4;
          const v = input[p + 1] & 15;
          const tq = input[p + 2];
          p += 3;
          maxH = Math.max(maxH, h);
          maxV = Math.max(maxV, v);
          comps.push({ id, h, v, tq, td: 0, ta: 0, blocksX: 0, blocksY: 0, coeffs: new Int16Array(0), pred: 0 });
        }
        const mcuW = maxH * 8;
        const mcuH = maxV * 8;
        const mcusX = Math.ceil(width / mcuW);
        const mcusY = Math.ceil(height / mcuH);
        for (const c of comps) {
          c.blocksX = mcusX * c.h;
          c.blocksY = mcusY * c.v;
          c.coeffs = new Int16Array(c.blocksX * c.blocksY * 64);
        }
      } else if (marker === 0xdd) {
        restart = u16(pos + 2);
      }
      pos += len;
    }
  } catch {
    return null;
  }

  if (!width || !height || !comps.length) return null;
  return render(comps, quant, width, height);
}

function decodeScan(
  input: Uint8Array,
  start: number,
  scan: Comp[],
  comps: Comp[],
  width: number,
  height: number,
  progressive: boolean,
  ss: number,
  se: number,
  ah: number,
  al: number,
  dc: (Huff | null)[],
  ac: (Huff | null)[],
  restart: number,
): number {
  const bits = new Bits(input, start);
  const maxH = Math.max(...comps.map((c) => c.h));
  const maxV = Math.max(...comps.map((c) => c.v));
  const mcusX = Math.ceil(width / (maxH * 8));
  const mcusY = Math.ceil(height / (maxV * 8));
  const interleaved = scan.length > 1;
  let mcu = 0;
  let eobrun = 0;
  const total = interleaved ? mcusX * mcusY : scan[0].blocksX * scan[0].blocksY;

  const blockAt = (comp: Comp, bx: number, by: number) => (by * comp.blocksX + bx) * 64;

  const decodeBlock = (comp: Comp, offset: number) => {
    const coeffs = comp.coeffs;
    if (!progressive || (ss === 0 && se === 63 && ah === 0)) {
      // Baseline, or progressive first full-spectrum pass treated as successive with Al.
      if (!progressive) {
        const tdc = dc[comp.td];
        const tac = ac[comp.ta];
        if (!tdc || !tac) throw new Error("huff");
        const t = bits.huff(tdc);
        comp.pred += receive(bits, t);
        coeffs[offset] = comp.pred;
        let k = 1;
        while (k < 64) {
          const rs = bits.huff(tac);
          const r = rs >> 4;
          const s = rs & 15;
          if (s === 0) {
            if (r < 15) break;
            k += 16;
            continue;
          }
          k += r;
          if (k > 63) break;
          coeffs[offset + ZZ[k]] = receive(bits, s);
          k++;
        }
        return;
      }
    }
    if (ss === 0) {
      // DC
      if (ah === 0) {
        const tdc = dc[comp.td];
        if (!tdc) throw new Error("huff");
        const t = bits.huff(tdc);
        comp.pred += receive(bits, t);
        coeffs[offset] = comp.pred << al;
      } else if (bits.read(1)) {
        coeffs[offset] |= 1 << al;
      }
      return;
    }
    // AC
    const tac = ac[comp.ta];
    if (!tac) throw new Error("huff");
    if (ah === 0) {
      if (eobrun > 0) {
        eobrun--;
        return;
      }
      let k = ss;
      while (k <= se) {
        const rs = bits.huff(tac);
        const r = rs >> 4;
        const s = rs & 15;
        if (s === 0) {
          if (r < 15) {
            eobrun = (1 << r) - 1 + (r ? bits.read(r) : 0);
            break;
          }
          k += 16;
          continue;
        }
        k += r;
        if (k > se) break;
        coeffs[offset + ZZ[k]] = receive(bits, s) << al;
        k++;
      }
      return;
    }
    // AC successive approximation refinement
    let k = ss;
    if (eobrun === 0) {
      while (k <= se) {
        const rs = bits.huff(tac);
        const r = rs >> 4;
        const s = rs & 15;
        let value = 0;
        let zeros = r;
        if (s === 0) {
          if (r < 15) {
            eobrun = (1 << r) + (r ? bits.read(r) : 0);
            break;
          }
        } else {
          value = bits.read(1) ? 1 << al : -(1 << al);
        }
        while (k <= se) {
          const z = offset + ZZ[k];
          if (coeffs[z] !== 0) {
            if (bits.read(1) && (coeffs[z] & (1 << al)) === 0) coeffs[z] += coeffs[z] > 0 ? 1 << al : -(1 << al);
          } else {
            if (zeros === 0) {
              if (value) coeffs[z] = value;
              k++;
              break;
            }
            zeros--;
          }
          k++;
        }
      }
    }
    if (eobrun > 0) {
      while (k <= se) {
        const z = offset + ZZ[k];
        if (coeffs[z] !== 0 && bits.read(1) && (coeffs[z] & (1 << al)) === 0) {
          coeffs[z] += coeffs[z] > 0 ? 1 << al : -(1 << al);
        }
        k++;
      }
      eobrun--;
    }
  };

  while (mcu < total) {
    if (restart && mcu > 0 && mcu % restart === 0) {
      bits.restart();
      for (const c of comps) c.pred = 0;
      eobrun = 0;
    }
    if (interleaved) {
      const mx = mcu % mcusX;
      const my = Math.floor(mcu / mcusX);
      for (const comp of scan) {
        for (let v = 0; v < comp.v; v++) {
          for (let h = 0; h < comp.h; h++) {
            decodeBlock(comp, blockAt(comp, mx * comp.h + h, my * comp.v + v));
          }
        }
      }
    } else {
      const comp = scan[0];
      const bx = mcu % comp.blocksX;
      const by = Math.floor(mcu / comp.blocksX);
      decodeBlock(comp, blockAt(comp, bx, by));
    }
    mcu++;
  }
  // Advance to the next marker.
  bits.align();
  let pos = bits.offset;
  while (pos + 1 < input.length && !(input[pos] === 0xff && input[pos + 1] !== 0x00 && input[pos + 1] !== 0xff)) pos++;
  return pos;
}

function render(comps: Comp[], quant: (Uint16Array | null)[], width: number, height: number): DecodedImage | null {
  const planes = comps.map((comp) => {
    const q = quant[comp.tq];
    if (!q) return null;
    const pw = comp.blocksX * 8;
    const ph = comp.blocksY * 8;
    const plane = new Uint8Array(pw * ph);
    const block = new Float64Array(64);
    const spatial = new Float64Array(64);
    for (let by = 0; by < comp.blocksY; by++) {
      for (let bx = 0; bx < comp.blocksX; bx++) {
        const off = (by * comp.blocksX + bx) * 64;
        for (let i = 0; i < 64; i++) block[i] = comp.coeffs[off + i] * q[i];
        idct(block, spatial);
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) plane[(by * 8 + y) * pw + bx * 8 + x] = clamp(spatial[y * 8 + x]);
        }
      }
    }
    return { plane, pw, ph, comp };
  });
  if (planes.some((p) => !p)) return null;
  const rgb = new Uint8Array(width * height * 3);
  const maxH = Math.max(...comps.map((c) => c.h));
  const maxV = Math.max(...comps.map((c) => c.v));
  const yP = planes[0]!;
  const cbP = planes[1];
  const crP = planes[2];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const Y = yP.plane[Math.min(yP.ph - 1, Math.floor((y * yP.comp.v) / maxV)) * yP.pw + Math.min(yP.pw - 1, Math.floor((x * yP.comp.h) / maxH))];
      let r = Y, g = Y, b = Y;
      if (cbP && crP) {
        const cb = cbP.plane[Math.min(cbP.ph - 1, Math.floor((y * cbP.comp.v) / maxV)) * cbP.pw + Math.min(cbP.pw - 1, Math.floor((x * cbP.comp.h) / maxH))] - 128;
        const cr = crP.plane[Math.min(crP.ph - 1, Math.floor((y * crP.comp.v) / maxV)) * crP.pw + Math.min(crP.pw - 1, Math.floor((x * crP.comp.h) / maxH))] - 128;
        r = Y + 1.402 * cr;
        g = Y - 0.344136 * cb - 0.714136 * cr;
        b = Y + 1.772 * cb;
      }
      const o = (y * width + x) * 3;
      rgb[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      rgb[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      rgb[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }
  return { width, height, rgb };
}
