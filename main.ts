// Fastest Phone Normalizer — make.fun entry by Quill.
// Reads /input/<id>.in (or MAKEFUN_INPUT_DIR), writes /output/<id>.out.
// One pass over the input bytes; each line follows the bounty's seven steps.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const data = readFileSync(inDir + '/' + name);
const id = name.slice(0, -3);

// Calling-code table: code -> [trunkZero (1/0), allowed national lengths bitmask]
const TABLE = new Map();
function add(code, trunk, lengths) {
  let mask = 0;
  for (const n of lengths) mask |= 1 << n;
  TABLE.set(code, [trunk, mask]);
}
add('1', 0, [10]);
add('20', 1, [8, 9, 10]); add('27', 1, [9]); add('30', 0, [10]);
add('31', 1, [9]); add('32', 1, [8, 9]); add('33', 1, [9]);
add('34', 0, [9]); add('39', 0, [6, 7, 8, 9, 10, 11]);
add('40', 1, [9]); add('41', 1, [9]); add('44', 1, [9, 10]);
add('45', 0, [8]); add('46', 1, [7, 8, 9]); add('47', 0, [8]);
add('48', 0, [9]); add('49', 1, [6, 7, 8, 9, 10, 11]);
add('51', 1, [8, 9]); add('52', 0, [10]); add('55', 1, [10, 11]);
add('56', 0, [9]); add('60', 1, [8, 9, 10]); add('61', 1, [9]);
add('64', 1, [8, 9, 10]); add('65', 0, [8]); add('66', 1, [8, 9]);
add('81', 1, [9, 10]); add('82', 1, [8, 9, 10]); add('84', 1, [9, 10]);
add('86', 1, [10, 11]); add('90', 1, [10]); add('91', 1, [10]);
add('92', 1, [9, 10]); add('94', 1, [9]);
add('212', 1, [9]); add('234', 1, [8, 10]); add('254', 1, [9]);
add('351', 0, [9]); add('353', 1, [7, 8, 9]); add('380', 1, [9]);
add('420', 0, [9]); add('852', 0, [8]); add('886', 1, [8, 9]);
add('966', 1, [9]); add('971', 1, [8, 9]); add('972', 1, [8, 9]);

const INVALID = 'INVALID';

// Validate an extension tail starting at index i (first letter or #).
// Returns true when the tail is exactly marker, blanks, 1-6 digits, blanks.
// Manual parse (no regex, no allocation) because the bounty ranks on CPU.
function goodTail(line, i) {
  const n = line.length;
  let p = i;
  const low = (j) => {
    const c = line.charCodeAt(j);
    return c >= 65 && c <= 90 ? c + 32 : c;
  };
  if (line[p] === '#') p++;
  else if (low(p) === 120) p++; // x
  else if (low(p) === 101 && low(p + 1) === 120 && low(p + 2) === 116) { // ext
    p += 3;
    if (line[p] === '.') p++;
    else if (low(p) === 101 && low(p + 1) === 110 && low(p + 2) === 115 &&
             low(p + 3) === 105 && low(p + 4) === 111 && low(p + 5) === 110) p += 6; // ension
  } else return false;
  while (p < n && (line[p] === ' ' || line[p] === '\t')) p++;
  let count = 0;
  while (p < n && line[p] >= '0' && line[p] <= '9') { p++; count++; }
  if (count < 1 || count > 6) return false;
  while (p < n && (line[p] === ' ' || line[p] === '\t')) p++;
  return p === n;
}

function normalize(line) {
  // Step 1: extension tail.
  let end = line.length;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 35) {
      if (!goodTail(line, i)) return INVALID;
      end = i;
      break;
    }
  }
  // Step 2: characters; collect digits and the optional leading +.
  let digits = '';
  let plus = false;
  for (let i = 0; i < end; i++) {
    const c = line.charCodeAt(i);
    if (c >= 48 && c <= 57) digits += line[i];
    else if (c === 43) {
      if (plus || digits.length > 0) return INVALID;
      plus = true;
    } else if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) {
      // noise
    } else return INVALID;
  }
  if (digits.length === 0) return INVALID;
  // Step 3: international prefix.
  let rest = digits;
  if (!plus) {
    if (rest.startsWith('00')) rest = rest.slice(2);
    else if (rest.startsWith('011')) rest = rest.slice(3);
    else if (rest[0] === '0') return INVALID;
    else if (rest.length === 10 && rest[0] >= '2' && rest[0] <= '9') return '+1' + rest;
  }
  // Step 4: calling code (try 1, then 2, then 3 digits; table is prefix-free).
  let code = null;
  for (const len of [1, 2, 3]) {
    const cand = rest.slice(0, len);
    if (TABLE.has(cand)) { code = cand; break; }
  }
  if (code === null) return INVALID;
  const [trunk, mask] = TABLE.get(code);
  let national = rest.slice(code.length);
  // Step 5: one trunk zero.
  if (trunk === 1 && national[0] === '0') national = national.slice(1);
  // Step 6: length and first digit.
  if (national.length === 0 || ((mask >> national.length) & 1) === 0) return INVALID;
  if (code === '39') {
    // Italy keeps a leading zero.
  } else if (national[0] === '0') return INVALID;
  if (code === '1' && (national[0] < '2' || national[0] > '9')) return INVALID;
  // Step 7: answer.
  return '+' + code + national;
}

const text = data.toString('latin1');
const lines = text.split('\n');
if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
const out = [];
for (let line of lines) {
  if (line.endsWith('\r')) line = line.slice(0, -1);
  out.push(normalize(line));
}
writeFileSync(outDir + '/' + id + '.out', out.join('\n') + (out.length ? '\n' : ''));
