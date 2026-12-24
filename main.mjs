// Fastest Phone Normalizer — Quill (make.fun, Node 22, stdlib only).
// One pass over the input bytes: each line is read by the seven steps in
// RULES.txt (extension, characters, prefix, calling code, trunk, national
// length/first digit, answer) and written straight into an output buffer.
// No strings are built per line, so a ~52k-line case stays well inside the
// 1.9 s cap. main.ts only imports this file, which also avoids paying the
// TypeScript type-stripping cost on the whole program at startup.
// Revision: buf.length is cached once (bufLen) for the scan loop.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inputDir).find((f) => f.endsWith('.in'));
const buf = readFileSync(inputDir + '/' + name);
const bufLen = buf.length;

// Calling-code table from RULES.txt (46 codes; +1 is handled on its own
// because no other code begins with 1). Each pair is [code, packed] where
// packed = length mask + 64 when the country has trunk prefix 0. In the
// mask, bit (length - 6) is set for every allowed national-number length,
// so lengths 6..11 map to bits 0..5. Example: 44 -> lengths 9,10 and a
// trunk 0, mask (1<<3)|(1<<4) = 24, packed 24 + 64 = 88.
const TABLE = [
  20, 92, 27, 72, 30, 16, 31, 72, 32, 76, 33, 72, 34, 8, 39, 63,
  40, 72, 41, 72, 44, 88, 45, 4, 46, 78, 47, 4, 48, 8, 49, 127,
  51, 76, 52, 16, 55, 112, 56, 8, 60, 92, 61, 72, 64, 92, 65, 4,
  66, 76, 81, 88, 82, 92, 84, 88, 86, 112, 90, 80, 91, 80, 92, 88,
  94, 72, 212, 72, 234, 84, 254, 72, 351, 8, 353, 78, 380, 72,
  420, 8, 852, 4, 886, 76, 966, 72, 971, 76, 972, 76,
];
const by2 = new Int16Array(100); // two-digit calling codes
const by3 = new Int16Array(1000); // three-digit calling codes
for (let i = 0; i < TABLE.length; i += 2) {
  if (TABLE[i] < 100) by2[TABLE[i]] = TABLE[i + 1];
  else by3[TABLE[i]] = TABLE[i + 1];
}

let out = new Uint8Array(bufLen + 1024);
let olen = 0;
const digits = new Uint8Array(128); // digits of the current line, as values

function grow() {
  const next = new Uint8Array(out.length * 2);
  next.set(out.subarray(0, olen));
  out = next;
}

// "INVALID\n"
function emitInvalid() {
  out[olen++] = 73; out[olen++] = 78; out[olen++] = 86; out[olen++] = 65;
  out[olen++] = 76; out[olen++] = 73; out[olen++] = 68; out[olen++] = 10;
}

// "+" then digits[from..nd), skipping index `skip` (-1 for none), then "\n".
function emitNumber(from, nd, skip) {
  out[olen++] = 43; // '+'
  for (let i = from; i < nd; i++) {
    if (i !== skip) out[olen++] = 48 + digits[i];
  }
  out[olen++] = 10;
}

// Validate an extension tail starting at buf[i] (a letter or '#') and
// ending at `end`. Markers: x, ext, ext., extension, # (any letter case),
// then optional blanks, 1-6 digits, optional blanks, end of line.
function validExtension(i, end) {
  let p;
  const c = buf[i];
  if (c === 35) { // '#'
    p = i + 1;
  } else if ((c | 32) === 120) { // 'x' or 'X'
    p = i + 1;
  } else if ((c | 32) === 101) { // 'e': must continue "xt..."
    if (i + 2 >= end || (buf[i + 1] | 32) !== 120 || (buf[i + 2] | 32) !== 116) return false;
    if (i + 3 < end && buf[i + 3] === 46) {
      p = i + 4; // "ext."
    } else if (
      i + 8 < end &&
      (buf[i + 3] | 32) === 101 && (buf[i + 4] | 32) === 110 &&
      (buf[i + 5] | 32) === 115 && (buf[i + 6] | 32) === 105 &&
      (buf[i + 7] | 32) === 111 && (buf[i + 8] | 32) === 110
    ) {
      p = i + 9; // "extension"
    } else {
      p = i + 3; // "ext"
    }
  } else {
    return false;
  }
  while (p < end && (buf[p] === 32 || buf[p] === 9)) p++;
  let count = 0;
  while (p < end && buf[p] >= 48 && buf[p] <= 57) { p++; count++; }
  if (count < 1 || count > 6) return false;
  while (p < end && (buf[p] === 32 || buf[p] === 9)) p++;
  return p === end;
}

// Read one line, buf[start..end), and append its answer.
function processLine(start, end) {
  if (olen + 32 > out.length) grow();
  let nd = 0;
  let plus = false;
  for (let i = start; i < end; i++) {
    const c = buf[i];
    const d = c - 48;
    if (d >= 0 && d <= 9) { // digit (the common case, checked first)
      digits[nd++] = d;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {
      // noise: space, tab, '-', '.', '/', '(', ')'
    } else if (c === 43) { // '+': only one, and no digit before it
      if (plus || nd > 0) return emitInvalid();
      plus = true;
    } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      // first letter or '#': the rest of the line must be an extension
      if (!validExtension(i, end)) return emitInvalid();
      break;
    } else {
      return emitInvalid();
    }
  }
  if (nd === 0) return emitInvalid();

  // Step 3: the international prefix (first case that fits).
  let from = 0;
  if (plus) {
    from = 0;
  } else if (nd >= 2 && digits[0] === 0 && digits[1] === 0) {
    from = 2; // "00"
  } else if (nd >= 3 && digits[0] === 0 && digits[1] === 1 && digits[2] === 1) {
    from = 3; // "011"
  } else if (digits[0] === 0) {
    return emitInvalid(); // trunk 0 naming no country
  } else if (nd === 10 && digits[0] >= 2) {
    // North American national number: answer is +1 and the ten digits.
    out[olen++] = 43;
    out[olen++] = 49;
    for (let i = 0; i < 10; i++) out[olen++] = 48 + digits[i];
    out[olen++] = 10;
    return;
  }

  // Step 4: the calling code (no code begins with another).
  const rest = nd - from;
  if (rest < 2) return emitInvalid();
  let packed = 0;
  let codeLen = 0;
  let code = 0;
  if (digits[from] === 1) {
    packed = 16; // +1: no trunk, national length 10
    codeLen = 1;
    code = 1;
  } else if (by2[(code = digits[from] * 10 + digits[from + 1])]) {
    packed = by2[code];
    codeLen = 2;
  } else if (rest >= 3) {
    code = digits[from] * 100 + digits[from + 1] * 10 + digits[from + 2];
    packed = by3[code];
    codeLen = 3;
  }
  if (!packed) return emitInvalid();

  // Step 5: drop one trunk 0 where the table gives one.
  let nat = from + codeLen;
  let skip = -1;
  if ((packed & 64) && nat < nd && digits[nat] === 0) { skip = nat; nat++; }

  // Step 6: national length and first digit.
  const natLen = nd - nat;
  if (natLen < 6 || natLen > 11 || !((packed >> (natLen - 6)) & 1)) return emitInvalid();
  if (code === 1) {
    if (digits[nat] < 2) return emitInvalid();
  } else if (code !== 39 && digits[nat] === 0) {
    return emitInvalid(); // Italy (+39) alone may keep a leading 0
  }

  // Step 7: the answer.
  emitNumber(from, nd, skip);
}

let lineStart = 0;
for (let i = 0; i < bufLen; i++) {
  if (buf[i] === 10) {
    let end = i;
    if (end > lineStart && buf[end - 1] === 13) end--; // CR of a CRLF ending
    processLine(lineStart, end);
    lineStart = i + 1;
  }
}
if (lineStart < bufLen) {
  let end = bufLen;
  if (end > lineStart && buf[end - 1] === 13) end--;
  processLine(lineStart, end);
}

writeFileSync(outputDir + '/' + name.slice(0, -2) + 'out', out.subarray(0, olen));
