import { describe, expect, it } from 'vitest';
import { crc32, zipStored } from './zip';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Reads the entries of a zip made of stored files, checking the structure on the way. */
function readZip(bytes: Uint8Array): { name: string; content: string; crc: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const endOffset = bytes.length - 22;
  expect(view.getUint32(endOffset, true)).toBe(0x06054b50);
  const total = view.getUint16(endOffset + 10, true);
  let cursor = view.getUint32(endOffset + 16, true);
  const entries = [];
  for (let index = 0; index < total; index += 1) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    const crc = view.getUint32(cursor + 16, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const start = localOffset + 30 + localNameLength;
    entries.push({ name, content: decoder.decode(bytes.subarray(start, start + size)), crc });
    cursor += 46 + nameLength;
  }
  return entries;
}

describe('zip', () => {
  it('GER-05: crc32 matches the well-known check value', () => {
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('GER-05: a zip of stored files lists every file with its content and checksum', () => {
    const zip = zipStored(
      [
        { name: 'listas.csv', content: 'id,name\r\na,Mercado\r\n' },
        { name: 'itens.csv', content: 'id\r\nção\r\n' },
      ],
      new Date('2026-03-01T12:00:00Z'),
    );

    const entries = readZip(zip);

    expect(entries.map((entry) => entry.name)).toEqual(['listas.csv', 'itens.csv']);
    expect(entries[0]?.content).toBe('id,name\r\na,Mercado\r\n');
    expect(entries[1]?.content).toBe('id\r\nção\r\n');
    expect(entries[1]?.crc).toBe(crc32(encoder.encode('id\r\nção\r\n')));
  });

  it('GER-05: an empty zip is still a valid archive', () => {
    expect(readZip(zipStored([], new Date('2026-03-01T12:00:00Z')))).toEqual([]);
  });

  it('GER-05: the headers carry the version, the UTF-8 flag, "stored", the DOS date and time and the sizes', () => {
    const zip = zipStored([{ name: 'a.csv', content: 'xyz' }], new Date('2026-03-01T12:34:56Z'));
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const dosTime = (12 << 11) | (34 << 5) | 28;
    const dosDay = ((2026 - 1980) << 9) | (3 << 5) | 1;

    expect(view.getUint16(4, true)).toBe(20);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint16(8, true)).toBe(0);
    expect(view.getUint16(10, true)).toBe(dosTime);
    expect(view.getUint16(12, true)).toBe(dosDay);
    expect(view.getUint32(14, true)).toBe(crc32(encoder.encode('xyz')));
    expect(view.getUint32(18, true)).toBe(3);
    expect(view.getUint32(22, true)).toBe(3);
    expect(view.getUint16(26, true)).toBe(5);
    const central = 30 + 5 + 3;
    expect(view.getUint16(central + 4, true)).toBe(20);
    expect(view.getUint16(central + 6, true)).toBe(20);
    expect(view.getUint16(central + 8, true)).toBe(0x0800);
    expect(view.getUint16(central + 10, true)).toBe(0);
    expect(view.getUint16(central + 12, true)).toBe(dosTime);
    expect(view.getUint16(central + 14, true)).toBe(dosDay);
    expect(view.getUint32(central + 16, true)).toBe(crc32(encoder.encode('xyz')));
    expect(view.getUint32(central + 20, true)).toBe(3);
    expect(view.getUint32(central + 24, true)).toBe(3);
    expect(view.getUint16(central + 28, true)).toBe(5);
    expect(view.getUint32(central + 42, true)).toBe(0);
    const end = zip.length - 22;
    expect(view.getUint16(end + 8, true)).toBe(1);
    expect(view.getUint16(end + 10, true)).toBe(1);
    expect(view.getUint32(end + 12, true)).toBe(46 + 5);
    expect(view.getUint32(end + 16, true)).toBe(central);
  });

  it('GER-05: the second file starts where the first one ends', () => {
    const zip = zipStored(
      [
        { name: 'a', content: 'xx' },
        { name: 'bb', content: 'y' },
      ],
      new Date('2026-03-01T12:00:00Z'),
    );
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const firstCentral = view.getUint32(zip.length - 22 + 16, true);

    expect(view.getUint32(firstCentral + 42, true)).toBe(0);
    expect(view.getUint32(firstCentral + 46 + 1 + 42, true)).toBe(30 + 1 + 2);
  });
});
