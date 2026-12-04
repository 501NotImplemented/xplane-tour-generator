/**
 * Server-sent events to the open UI pages.
 *
 * A one-way stream is all the UI needs from the server today (language
 * changed, translations reloaded), and it doubles as a presence signal: while
 * at least one page is connected, a UI window is open, so "Open" focuses that
 * window instead of opening another one.
 */
import type { ServerResponse } from 'node:http';
import type { ServerEvent } from '@xtour/core';
import { EventStreamKeepAliveMs, HttpStatus } from '../server.constants';

export class EventHub {
  private readonly clients = new Set<ServerResponse>();

  get connectedClients(): number {
    return this.clients.size;
  }

  /** Takes over a raw response and keeps it open as an event stream. */
  attach(response: ServerResponse): void {
    response.writeHead(HttpStatus.ok, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    this.clients.add(response);
    const keepAlive = setInterval(() => response.write(': keep-alive\n\n'), EventStreamKeepAliveMs);
    response.on('close', () => {
      clearInterval(keepAlive);
      this.clients.delete(response);
    });
  }

  send(response: ServerResponse, event: ServerEvent, data: unknown): void {
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  broadcast(event: ServerEvent, data: unknown): void {
    for (const client of this.clients) this.send(client, event, data);
  }

  closeAll(): void {
    for (const client of this.clients) client.end();
    this.clients.clear();
  }
}
