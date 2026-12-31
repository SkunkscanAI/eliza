// The UK Sanctions List (the only official UK list since 28 January 2026).
// It has no field for crypto addresses: they are written inside the free-text
// "OtherInformation" box of an entry. The file is large (about 22 MB), so it is
// read one entry at a time and only the addresses and party names are kept.
import { findBitcoinAddresses } from "./bitcoinAddress";

export const UK_SANCTIONS_LIST_URL =
  "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml";

// The list held about 6,400 entries and 4 Bitcoin addresses in December 2026.
// Far fewer means the file is cut short or its format has changed, and it must
// not be mistaken for "nobody is listed".
export const MIN_UK_ENTRIES = 3000;
export const MIN_UK_BITCOIN_ADDRESSES = 2;

// Longer than any real entry; more than this unread means the format changed.
const MAX_ENTRY_LENGTH = 5_000_000;

/** Each listed Bitcoin address, with the names of the parties it was given for. */
export type UkBitcoinAddresses = ReadonlyMap<string, readonly string[]>;

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, "&");
}

function tagText(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? decodeEntities(match[1]).trim() : "";
}

function partyName(entry: string): string {
  const names = entry.match(/<Name>[\s\S]*?<\/Name>/g) ?? [];
  const primary =
    names.find((name) => tagText(name, "NameType") === "Primary Name") ?? names[0] ?? "";
  const full = [1, 2, 3, 4, 5, 6]
    .map((part) => tagText(primary, `Name${part}`))
    .filter(Boolean)
    .join(" ");
  return full || tagText(entry, "UniqueID");
}

export async function readUkSanctionsList(
  body: AsyncIterable<Uint8Array>,
): Promise<UkBitcoinAddresses> {
  const decoder = new TextDecoder();
  const addresses = new Map<string, string[]>();
  let buffer = "";
  let entries = 0;
  let finished = false;

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let start = 0;
    let end = buffer.indexOf("</Designation>", start);
    while (end >= 0) {
      const entry = buffer.slice(start, end);
      entries++;
      for (const address of findBitcoinAddresses(tagText(entry, "OtherInformation"))) {
        const party = partyName(entry);
        const parties = addresses.get(address) ?? [];
        if (!parties.includes(party)) addresses.set(address, [...parties, party]);
      }
      start = end + "</Designation>".length;
      end = buffer.indexOf("</Designation>", start);
    }
    buffer = buffer.slice(start);
    finished ||= buffer.includes("</Designations>");
    if (buffer.length > MAX_ENTRY_LENGTH) {
      throw new Error("UK Sanctions List is not in the expected format");
    }
  }

  if (!finished) {
    throw new Error("UK Sanctions List download is incomplete");
  }
  if (entries < MIN_UK_ENTRIES) {
    throw new Error(`UK Sanctions List has too few entries: ${entries}`);
  }
  if (addresses.size < MIN_UK_BITCOIN_ADDRESSES) {
    throw new Error(`UK Sanctions List has too few Bitcoin addresses: ${addresses.size}`);
  }
  return addresses;
}
