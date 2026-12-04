/**
 * Logging. The packaged executable has no console (it is a GUI-subsystem
 * program), so the log file in the data folder is the primary record of what
 * happened; standard output is added only when asked for in development.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import { FileName } from './server.constants';

export type Logger = pino.Logger;

export interface LoggerOptions {
  readonly logDirectory: string;
  readonly logToConsole: boolean;
}

export function createLogger(options: LoggerOptions): Logger {
  mkdirSync(options.logDirectory, { recursive: true });
  const file = pino.destination({
    dest: path.join(options.logDirectory, FileName.serverLog),
    sync: false,
  });
  const streams: pino.StreamEntry[] = [{ stream: file }];
  if (options.logToConsole) streams.push({ stream: process.stdout });
  return pino({ level: 'info' }, pino.multistream(streams));
}
