/**
 * The author's cover image: what an image file is, told from its first
 * bytes (not from its name or a header the sender chose), and its version.
 * JPEG, PNG and WebP only: every browser shows them and none can run code.
 */
import { createHash } from 'node:crypto';
import { CoverMediaType } from '@xtour/core';

// Signatures as byte strings: each character is one byte.
/** FF D8 FF. */
const Jpeg = 'ÿØÿ';
const Png = '\u0089PNG\r\n\u001a\n';
const Riff = 'RIFF';
const Webp = 'WEBP';
/** "WEBP" follows "RIFF" and the four bytes of the size. */
const WebpOffset = Riff.length + 'size'.length;
const VersionLength = 16;

const startsWith = (bytes: Uint8Array, prefix: string, offset = 0): boolean =>
  bytes.length >= offset + prefix.length &&
  [...prefix].every((character, index) => bytes[offset + index] === character.charCodeAt(0));

/** The image's type, or undefined for anything else. */
export function coverMediaType(bytes: Uint8Array): CoverMediaType | undefined {
  if (startsWith(bytes, Jpeg)) return CoverMediaType.jpeg;
  if (startsWith(bytes, Png)) return CoverMediaType.png;
  if (startsWith(bytes, Riff) && startsWith(bytes, Webp, WebpOffset)) return CoverMediaType.webp;
  return undefined;
}

/** The start of the image's SHA-256: changes with the image. */
export function coverVersion(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, VersionLength);
}
