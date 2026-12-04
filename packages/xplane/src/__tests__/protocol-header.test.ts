// The C++ plugin keeps the protocol constants in protocol.h. This test reads
// that header and checks it against the TypeScript registry, so the plugin and
// the server cannot drift apart (plan, section 26).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PluginConnectionFileName,
  PluginMessageType,
  PluginProtocolVersion,
  SimEventKind,
  TelemetryDataRefs,
} from '..';

const header = readFileSync(
  fileURLToPath(new URL('../../../../apps/xplane-plugin/src/protocol.h', import.meta.url)),
  'utf8',
);
const stringLiterals = new Set([...header.matchAll(/"([^"]*)"/g)].map((match) => match[1]));

describe('protocol.h', () => {
  it('has the same protocol version', () => {
    expect(header).toMatch(new RegExp(`kProtocolVersion = ${PluginProtocolVersion};`));
  });

  it.each([
    ...Object.values(PluginMessageType),
    ...Object.values(SimEventKind),
    PluginConnectionFileName,
  ])('declares "%s"', (value) => {
    expect(stringLiterals).toContain(value);
  });

  it('lists exactly the registered telemetry datarefs with their field names', () => {
    const rows = [...header.matchAll(/\{"(\w+)", "([\w/]+)", DataRefKind::(\w+)\}/g)].map(
      ([, field, dataref, kind]) => ({ field, dataref, kind: kind?.toLowerCase() }),
    );
    const expected = Object.entries(TelemetryDataRefs).map(([field, definition]) => ({
      field,
      dataref: definition.name,
      kind: definition.type,
    }));
    expect(rows).toEqual(expected);
  });
});
