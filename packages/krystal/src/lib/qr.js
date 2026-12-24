// qr — a text as a QR code's modules: byte mode, error correction level M (about 15% of the code may be hidden or
// spoilt), at the smallest of versions 1 to 10 that holds it. An address fits; a text past 213 bytes does not.
//
// The encoder follows ISO/IEC 18004: the bits, their error correction by blocks, the function patterns, the zigzag, and
// the mask of eight that scores lowest.

/** By version from 1: the error correction codewords of a block, the blocks, and the codewords in all. */
const VERSIONS = [
  [10, 1, 26], [16, 1, 44], [26, 1, 70], [18, 2, 100], [24, 2, 134],
  [16, 4, 172], [18, 4, 196], [22, 4, 242], [22, 5, 292], [26, 5, 346],
];
/** Level M in the format's bits. */
const LEVEL = 0;

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** A product in GF(2^8) over 0x11D. */
function times(a, b) {
  let product = 0;
  for (let i = 7; i >= 0; i--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> i) & 1) * a;
  }
  return product;
}

function divisor(degree) {
  const poly = Array(degree).fill(0);
  poly[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) poly[j] = times(poly[j], root) ^ (poly[j + 1] ?? 0);
    root = times(root, 2);
  }
  return poly;
}

function remainder(data, by) {
  const rest = Array(by.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift();
    rest.push(0);
    by.forEach((c, i) => { rest[i] ^= times(c, factor); });
  }
  return rest;
}

/** The codewords of a text at a version, its blocks' data and correction interleaved. */
function codewords(bytes, version) {
  const [correction, blocks, all] = VERSIONS[version - 1];
  const capacity = all - correction * blocks;
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, capacity * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: capacity }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((v, bit) => (v << 1) | bit, 0));

  // The first blocks are one codeword shorter where the data does not divide evenly.
  const by = divisor(correction);
  const long = capacity % blocks, size = Math.floor(capacity / blocks);
  let from = 0;
  const parts = Array.from({ length: blocks }, (_, i) => {
    const part = data.slice(from, (from += size + (i >= blocks - long ? 1 : 0)));
    return { part, check: remainder(part, by) };
  });
  const out = [];
  for (let i = 0; i <= size; i++) for (const { part } of parts) if (i < part.length) out.push(part[i]);
  for (let i = 0; i < correction; i++) for (const { check } of parts) out.push(check[i]);
  return out;
}

/** Where a version's alignment patterns stand, along either side. */
function alignments(version) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2, last = version * 4 + 10;
  const step = Math.ceil((last - 6) / (count - 1) / 2) * 2;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - step * (count - 2 - i))];
}

/** How hard a code is to read, by the standard's four rules: the lower the better. */
function penalty(dark) {
  const n = dark.length;
  let score = 0;
  const line = (at) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && at(i) === at(i - 1)) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    for (let i = 0; i + 11 <= n; i++) {
      const eleven = Array.from({ length: 11 }, (_, k) => (at(i + k) ? 1 : 0)).join("");
      if (eleven === "10111010000" || eleven === "00001011101") score += 40;
    }
  };
  for (let i = 0; i < n; i++) { line((k) => dark[i][k]); line((k) => dark[k][i]); }
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
    if (dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) score += 3;
  }
  const share = (dark.flat().filter(Boolean).length * 100) / (n * n);
  return score + Math.floor(Math.abs(share - 50) / 5) * 10;
}

/**
 * A text as a QR code: its rows of modules, true where dark, without the quiet zone.
 * @param {string} text What the code holds, up to 213 bytes of UTF-8.
 * @returns {boolean[][]}
 */
export function qrModules(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = VERSIONS.findIndex(([correction, blocks, all], i) =>
    bytes.length * 8 + (i < 9 ? 12 : 20) <= (all - correction * blocks) * 8) + 1;
  if (!version) throw new RangeError("qrModules: the text is longer than a code of version 10 holds");

  const n = version * 4 + 17;
  const dark = Array.from({ length: n }, () => Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x, y, on) => { dark[y][x] = !!on; fixed[y][x] = true; };

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, ring = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, ring !== 2 && ring !== 4);
    }
  }
  const at = alignments(version), end = at.length - 1;
  at.forEach((cx, i) => at.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === end) || (i === end && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const bits = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3), b = Math.floor(i / 3), on = (bits >>> i) & 1;
      set(a, b, on);
      set(b, a, on);
    }
  }
  const format = (mask) => {
    const data = (LEVEL << 3) | mask;
    let rest = data;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((data << 10) | rest) ^ 0x5412, bit = (i) => (bits >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);

  const words = codewords(bytes, version);
  let next = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fixed[y][x] && next < words.length * 8) {
        dark[y][x] = ((words[next >>> 3] >>> (7 - (next & 7))) & 1) === 1;
        next++;
      }
    }
  }

  const masked = (mask) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) dark[y][x] = !dark[y][x]; };
  let best = 0, lowest = Infinity;
  for (let mask = 0; mask < MASKS.length; mask++) {
    masked(mask);
    format(mask);
    const score = penalty(dark);
    if (score < lowest) { best = mask; lowest = score; }
    masked(mask);
  }
  masked(best);
  format(best);
  return dark;
}
