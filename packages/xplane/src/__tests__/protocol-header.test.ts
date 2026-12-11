// The C++ plugin keeps the protocol constants in protocol.h. This test reads
// that header and checks it against the TypeScript registry, so the plugin and
// the server cannot drift apart (plan, section 26).
import { describe, expect, it } from 'vitest';
import { FailureFields } from '@xtour/core';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AircraftDataRefs,
  MaxCompanionLines,
  MaxFindAirportsIdents,
  PluginCommandKind,
  PluginConnectionFileName,
  PluginManifestFileName,
  PluginMessageType,
  PluginProtocolVersion,
  SimEventKind,
  TelemetryDataRefs,
  type DataRefDefinition,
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
    ...Object.values(PluginCommandKind),
    PluginConnectionFileName,
    PluginManifestFileName,
  ])('declares "%s"', (value) => {
    expect(stringLiterals).toContain(value);
  });

  it('has the same command limits', () => {
    expect(header).toMatch(new RegExp(`kMaxFindAirportsIdents = ${MaxFindAirportsIdents};`));
    expect(header).toMatch(new RegExp(`kMaxCompanionLines = ${MaxCompanionLines};`));
  });

  it.each([
    ['kTelemetryDataRefs', TelemetryDataRefs],
    ['kAircraftDataRefs', AircraftDataRefs],
  ] as const)('lists exactly the registered %s with their field names', (table, registry) => {
    const body = new RegExp(String.raw`${table}\[\] = \{([^;]*)\};`).exec(header)?.[1] ?? '';
    const rows = [...body.matchAll(/\{"(\w+)", "([\w/]+)", DataRefKind::(\w+)\}/g)].map(
      ([, field, dataref, kind]) => ({ field, dataref, kind: kind?.toLowerCase() }),
    );
    const expected = Object.entries(registry as Record<string, DataRefDefinition>).map(
      ([field, definition]) => ({ field, dataref: definition.name, kind: definition.type }),
    );
    expect(rows).toEqual(expected);
  });
});

describe('failure fields', () => {
  it('are telemetry fields of the registry', () => {
    for (const field of Object.values(FailureFields).flat()) {
      expect(TelemetryDataRefs).toHaveProperty(field);
    }
  });
});
