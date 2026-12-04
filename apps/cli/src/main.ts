#!/usr/bin/env node
/**
 * `xtg`, the headless command line (plan, section 15: `apps/cli`). In M4 it
 * runs the minimal MCP server over standard input and output:
 *
 *   npx tsx apps/cli/src/main.ts mcp
 *
 * It opens the airport database the application keeps (in the
 * application's data folder) and saves tours next to it. Standard output
 * belongs to the MCP protocol: messages for people go to standard error.
 */
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DatabaseAirportSource, TourApi, TourDraftFormat, TourStore } from '@xtour/api';
import { AirportDatabase } from '@xtour/data';
import { detectPlatform, resolveAppDirectories } from '@xtour/platform';
import { CliCommand, Usage } from './cli.constants';
import { createMcpServer } from './mcp-server';

/** process.argv holds the node binary and the script before the command. */
const FirstArgument = 2;
const DatabaseFileName = 'airports.sqlite';

async function main(): Promise<number> {
  const command = process.argv[FirstArgument] ?? CliCommand.help;
  if (command !== CliCommand.mcp) {
    process.stderr.write(`${Usage}\n`);
    return command === CliCommand.help ? 0 : 1;
  }
  const directories = resolveAppDirectories({
    platform: detectPlatform(),
    homeDirectory: os.homedir(),
    env: process.env,
  });
  const databaseFile = path.join(directories.data, DatabaseFileName);
  if (!existsSync(databaseFile)) {
    process.stderr.write(
      `No airport database at ${databaseFile}. Start the application once to build it.\n`,
    );
    return 1;
  }
  const database = AirportDatabase.open(databaseFile);
  const api = new TourApi({
    airports: new DatabaseAirportSource(database),
    tours: new TourStore(path.join(directories.data, TourDraftFormat.folder)),
  });
  const server = createMcpServer(api);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`xtg: MCP server ready (${databaseFile})\n`);
  return new Promise<number>((resolve) => {
    server.server.onclose = () => {
      database.close();
      resolve(0);
    };
  });
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
    process.exitCode = 1;
  },
);
