import { describe, expect, it } from 'vitest';
import { coverMediaType, coverVersion } from '../tour-cover';

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe('cover images', () => {
  it('tells JPEG, PNG and WebP from their first bytes', () => {
    expect(coverMediaType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(coverMediaType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(coverMediaType(text('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('image/webp');
  });

  it('refuses anything else, SVG and HTML among it', () => {
    expect(coverMediaType(text('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeUndefined();
    expect(coverMediaType(text('<html>'))).toBeUndefined();
    expect(coverMediaType(text('RIFF\u0000\u0000\u0000\u0000WAVE'))).toBeUndefined();
    expect(coverMediaType(bytes(0xff, 0xd8))).toBeUndefined();
  });

  it('versions an image by its content', () => {
    expect(coverVersion(bytes(1, 2, 3))).toMatch(/^[0-9a-f]{16}$/);
    expect(coverVersion(bytes(1, 2, 3))).toBe(coverVersion(bytes(1, 2, 3)));
    expect(coverVersion(bytes(1, 2, 3))).not.toBe(coverVersion(bytes(1, 2, 4)));
  });
});
