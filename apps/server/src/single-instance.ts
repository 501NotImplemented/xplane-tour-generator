/**
 * One running application per user.
 *
 * The running instance writes `instance.json` (port, session token, process
 * id) into the data folder. A second start reads that file and asks the
 * running server to open or focus its window, then exits; it never starts a
 * second server (plan, section 2). If the file is stale (the process crashed)
 * the request fails within a short timeout and the new start takes over.
 *
 * The file holds the session token, so it lives in the per-user data folder
 * that other users cannot read.
 */
import { readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { ApiHeader, ApiPath } from '@xtour/core';
import {
  FileName,
  HighestPort,
  InstanceHandoffTimeoutMs,
  JsonIndentation,
  LoopbackHost,
} from './server.constants';

const InstanceRecordSchema = z.object({
  pid: z.number().int().positive(),
  port: z.number().int().positive().max(HighestPort),
  sessionToken: z.string().min(1),
  version: z.string(),
});
export type InstanceRecord = z.infer<typeof InstanceRecordSchema>;

export type HandoffResult = 'handed-off' | 'no-running-instance';

export class InstanceFile {
  readonly filePath: string;

  constructor(dataDirectory: string) {
    this.filePath = path.join(dataDirectory, FileName.instance);
  }

  async read(): Promise<InstanceRecord | undefined> {
    try {
      const parsed = InstanceRecordSchema.safeParse(
        JSON.parse(await readFile(this.filePath, 'utf8')),
      );
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  async write(record: InstanceRecord): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(record, null, JsonIndentation), {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  /** Removes the file, but only if it still describes this process. */
  async removeIfOwnedBy(pid: number): Promise<void> {
    const current = await this.read();
    if (current?.pid === pid) await rm(this.filePath, { force: true });
  }
}

/** Asks an already running instance to show its window. */
export async function handOffToRunningInstance(file: InstanceFile): Promise<HandoffResult> {
  const record = await file.read();
  if (record === undefined || record.pid === process.pid) return 'no-running-instance';
  try {
    const response = await fetch(
      `http://${LoopbackHost}:${record.port}${ApiPath.instanceOpenWindow}`,
      {
        method: 'POST',
        headers: { [ApiHeader.sessionToken]: record.sessionToken },
        signal: AbortSignal.timeout(InstanceHandoffTimeoutMs),
      },
    );
    return response.ok ? 'handed-off' : 'no-running-instance';
  } catch {
    return 'no-running-instance';
  }
}
