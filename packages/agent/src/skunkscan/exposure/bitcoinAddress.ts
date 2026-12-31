// Finding real Bitcoin addresses inside free text. A match on shape alone is not
// enough: the checksum must be right too, so a typo or a look-alike word is not
// taken for an address.
import { createHash } from "node:crypto";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

const CANDIDATE =
  /(?<![A-Za-z0-9])(?:bc1[ac-hj-np-z02-9]{11,87}|BC1[AC-HJ-NP-Z02-9]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})(?![A-Za-z0-9])/g;

function isBase58Address(address: string): boolean {
  let value = 0n;
  for (const char of address) {
    const digit = BASE58.indexOf(char);
    if (digit < 0) return false;
    value = value * 58n + BigInt(digit);
  }
  // 1 version byte, 20 bytes of hash, 4 bytes of checksum.
  const hex = value.toString(16).padStart(50, "0");
  if (hex.length !== 50) return false;
  const bytes = Buffer.from(hex, "hex");
  if (bytes[0] !== 0x00 && bytes[0] !== 0x05) return false;
  const sha = (data: Buffer) => createHash("sha256").update(data).digest();
  return sha(sha(bytes.subarray(0, 21))).subarray(0, 4).equals(bytes.subarray(21));
}

// SegWit addresses (BIP-173 and BIP-350).
function isBech32Address(address: string): boolean {
  const data = [...address.slice(3)].map((char) => BECH32.indexOf(char));
  if (data.some((value) => value < 0)) return false;
  let checksum = 1;
  // The expanded form of the "bc" prefix, then the data.
  for (const value of [3, 3, 0, 2, 3, ...data]) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ value;
    BECH32_GENERATOR.forEach((generator, bit) => {
      if ((top >>> bit) & 1) checksum ^= generator;
    });
  }
  return checksum === 1 || checksum === 0x2bc830a3;
}

export function findBitcoinAddresses(text: string): string[] {
  const found = new Set<string>();
  for (const [candidate] of text.matchAll(CANDIDATE)) {
    if (/^bc1/i.test(candidate)) {
      const lower = candidate.toLowerCase();
      if (isBech32Address(lower)) found.add(lower);
    } else if (isBase58Address(candidate)) {
      found.add(candidate);
    }
  }
  return [...found];
}
