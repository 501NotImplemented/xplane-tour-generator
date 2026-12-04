// The log file must hold the error that stopped the process, written before
// the exit: the packaged application has no console.
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FatalExitCode, createLogger, installFatalErrorHandler } from '../logging';
import { FileName } from '../server.constants';

let directory: string | undefined;
afterEach(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

function setUp() {
  directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-log-'));
  const logger = createLogger({ logDirectory: directory, logToConsole: false });
  const exits: number[] = [];
  const target = new EventEmitter();
  const report = installFatalErrorHandler(target, logger, (code) => exits.push(code));
  const logFile = path.join(directory, FileName.serverLog);
  const lines = () =>
    readFileSync(logFile, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { target, report, exits, lines };
}

describe('installFatalErrorHandler', () => {
  it('writes an uncaught error with its stack before exiting', () => {
    const { target, exits, lines } = setUp();
    const error = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    target.emit('uncaughtException', error, 'uncaughtException');

    // Read right away, with no waiting: the line must already be on disk.
    const fatal = lines().at(-1);
    expect(fatal?.msg).toBe('unexpected error; the application stops');
    expect(fatal?.origin).toBe('uncaughtException');
    expect(fatal?.err).toMatchObject({ message: 'read ECONNRESET', code: 'ECONNRESET' });
    expect(String((fatal?.err as { stack?: string }).stack)).toContain('logging.test.ts');
    expect(exits).toEqual([FatalExitCode]);
  });

  it('reports a failed start-up the same way', () => {
    const { report, exits, lines } = setUp();
    report(new Error('port taken'), 'start-up');
    expect(lines().at(-1)).toMatchObject({ origin: 'start-up', err: { message: 'port taken' } });
    expect(exits).toEqual([FatalExitCode]);
  });
});
