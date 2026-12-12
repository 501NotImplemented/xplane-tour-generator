import { afterEach, describe, expect, it } from 'vitest';
import { strToU8 } from 'fflate';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { VrsSource } from '@xtour/core';
import { AirlineData, NoAirlineRoutesError } from '../airline-data';

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

const header = 'Callsign,Code,Number,AirlineCode,AirportCodes';
const files: Record<string, string> = {
  [VrsSource.airlines]:
    'Code,Name,ICAO,IATA\nLOT,LOT Polish Airlines,LOT,LO\nAAL,American,AAL,AA\n',
  'routes/schema-01/L/LOT-all.csv': `${header}\nLOT1,LOT,1,LOT,EPWA-KORD\n`,
  'routes/schema-01/A/AAL-1.csv': `${header}\nAAL1,AAL,1,AAL,KJFK-KLAX\n`,
  'routes/schema-01/A/AAL-2.csv': `${header}\nAAL2,AAL,2,AAL,KDFW-KORD\n`,
};

async function withData() {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airlines-'));
  const asked: string[] = [];
  const data = new AirlineData(
    directory,
    async (url) => {
      asked.push(url);
      const file = files[url.slice(VrsSource.raw.length)];
      if (file === undefined) throw new Error('404 from github.com');
      return strToU8(file);
    },
    () => new Date('2026-12-07T12:00:00Z'),
  );
  return { data, asked };
}

describe('airline data', () => {
  it('has nothing until the list is downloaded, then keeps it with the time', async () => {
    const { data } = await withData();
    expect(await data.airlines()).toEqual({ fetchedAt: null, airlines: [] });
    await data.refreshAirlines();
    const kept = await data.airlines();
    expect(kept.fetchedAt).toBe('2026-12-07T12:00:00.000Z');
    expect(kept.airlines.map((airline) => airline.code)).toEqual(['LOT', 'AAL']);
  });

  it('downloads an airline once and keeps it; a split airline from its digit files', async () => {
    const { data, asked } = await withData();
    expect(await data.routes('LOT')).toBeUndefined();
    expect((await data.refreshRoutes('lot')).flights).toHaveLength(1);
    const before = asked.length;
    expect((await data.routes('LOT'))?.flights[0]?.airports).toEqual(['EPWA', 'KORD']);
    expect(asked).toHaveLength(before);
    const split = await data.refreshRoutes('AAL');
    expect(split.flights.map((flight) => flight.callsign)).toEqual(['AAL1', 'AAL2']);
    await expect(data.refreshRoutes('ZZZ')).rejects.toThrow(NoAirlineRoutesError);
  });

  it('tells a failed download from an airline with no routes', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airlines-'));
    const offline = new AirlineData(directory, async () => {
      throw new Error('fetch failed');
    });
    const failure = await offline.refreshRoutes('LOT').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(NoAirlineRoutesError);
  });

  it('gives Lviv Airlines its added routes beside the OpenFlights ones', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airlines-'));
    const openFlights: Record<string, string> = {
      'airlines.dat': '3,"Lviv Airlines",\\N,"5V","UKW","UKRAINE WEST","Ukraine","N"\n',
      'routes.dat': '5V,3,LWO,1,KBP,2,,0,YK4\n',
      'airports.dat':
        '1,"Lviv","Lviv","Ukraine","LWO","UKLL",49.8,23.9,0,2,"E","x","airport","x"\n' +
        '2,"Boryspil","Kyiv","Ukraine","KBP","UKBB",50.3,30.9,0,2,"E","x","airport","x"\n',
    };
    const data = new AirlineData(directory, async (url) => {
      const file = Object.entries(openFlights).find(([name]) => url.endsWith(name))?.[1];
      if (file === undefined) throw new Error('404 from github.com');
      return strToU8(file);
    });
    await data.refreshHistoric();
    const facts = (await data.historicFacts()).get('UKW');
    expect(facts?.base).toBe('UKLL');
    expect(facts?.routes).toBeGreaterThan(20);
    const routes = await data.historicRoutes('UKW');
    // OpenFlights' own route stays, the added ones follow.
    expect(routes?.flights[0]?.airports).toEqual(['UKLL', 'UKBB']);
    expect(routes?.flights.some((flight) => flight.airports.includes('LIRN'))).toBe(true);
  });
});
