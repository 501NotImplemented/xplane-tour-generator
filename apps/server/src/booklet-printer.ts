/**
 * The tour booklet as a PDF (docs/features/tour-booklet.md): the booklet
 * page this server serves, printed by headless Chrome (or Edge) into a
 * temporary folder, read back, and the folder removed.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { bookletPagePath } from '@xtour/core';
import {
  PrintToPdfDefaults,
  findAppModeBrowser,
  printToPdf,
  type PlatformKind,
} from '@xtour/platform';
import type { Logger } from './logging';

export interface BookletPrinterOptions {
  readonly platform: PlatformKind;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The server's own address, e.g. http://127.0.0.1:47615 */
  readonly origin: () => string;
  /** Where the print's profile and file are made; removed afterwards. */
  readonly workDirectory: string;
  readonly logger: Logger;
}

export class NoBrowserError extends Error {
  constructor() {
    super('No Chrome or Edge was found to print the booklet with.');
  }
}

export function bookletPrinter(
  options: BookletPrinterOptions,
): (tourId: string, language: string) => Promise<Buffer> {
  return async (tourId, language) => {
    const browser = findAppModeBrowser({
      url: '',
      platform: options.platform,
      browserProfileDirectory: '',
      env: options.env,
      fileExists: existsSync,
    });
    if (browser === undefined) throw new NoBrowserError();
    const folder = path.join(options.workDirectory, `booklet-${randomUUID()}`);
    const outputFile = path.join(folder, 'booklet.pdf');
    await mkdir(folder, { recursive: true });
    try {
      const started = Date.now();
      await printToPdf({
        browser,
        url: `${options.origin()}${bookletPagePath(tourId, language)}`,
        outputFile,
        profileDirectory: path.join(folder, 'profile'),
        budgetMs: PrintToPdfDefaults.budgetMs,
      });
      options.logger.info({ tourId, milliseconds: Date.now() - started }, 'booklet printed');
      return await readFile(outputFile);
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  };
}
