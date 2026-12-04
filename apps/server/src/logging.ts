/**
 * Logging. The packaged executable has no console (it is a GUI-subsystem
 * program), so the log file in the data folder is the primary record of what
 * happened; standard output is added only when asked for in development.
 *
 * The file is written synchronously. The application logs a few lines a
 * minute, so this costs nothing, and the last line before an exit (above
 * all the fatal error that caused it) is never lost in a buffer. The first
 * in-sim test showed why: the process ended on an unhandled socket error and
 * the log simply stopped.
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
    sync: true,
  });
  const streams: pino.StreamEntry[] = [{ stream: file }];
  if (options.logToConsole) streams.push({ stream: process.stdout });
  return pino({ level: 'info' }, pino.multistream(streams));
}

/** Exit code of a process that stopped on an error nobody handled. */
export const FatalExitCode = 1;

export type ReportFatal = (error: unknown, origin: string) => void;

/**
 * Logs an error that reached the top of the process as `fatal`, with its
 * stack, and exits. Node routes unhandled promise rejections here too
 * (origin "unhandledRejection"), so one handler covers both.
 *
 * Returns the reporter, so start-up errors caught by `main().catch` end the
 * same way.
 */
export function installFatalErrorHandler(
  target: Pick<NodeJS.EventEmitter, 'on'>,
  logger: Logger,
  exit: (code: number) => void,
): ReportFatal {
  const report: ReportFatal = (error, origin) => {
    logger.fatal({ err: error, origin }, 'unexpected error; the application stops');
    exit(FatalExitCode);
  };
  target.on('uncaughtException', (error: Error, origin: string) => report(error, origin));
  return report;
}
