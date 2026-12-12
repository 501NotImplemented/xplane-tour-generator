import { describe, expect, it } from 'vitest';
import { parseDays, parseTime } from '../../timetable/timetable';
import {
  flightNumberPrefix,
  scheduledAirlines,
  scheduleNetworkFlights,
  scheduleTimetableLines,
  scheduleWeekday,
  type ScheduleRow,
} from '../flight-schedules';

const row = (overrides: Partial<ScheduleRow>): ScheduleRow => ({
  airline: 'Lufthansa',
  from: 'EDDF',
  to: 'EDDM',
  aircraft: 'Airbus A320',
  departs: '07:15',
  flightNumber: 'DLH100',
  day: 'Lundi',
  ...overrides,
});

describe('scheduledAirlines', () => {
  it('gives each flight once, with all its weekdays and its usual aircraft', () => {
    const [airline] = scheduledAirlines([
      row({ day: 'Mercredi' }),
      row({ day: 'Lundi', aircraft: 'Airbus A321' }),
      row({ day: 'Vendredi' }),
      row({ flightNumber: 'DLH101', from: 'EDDM', to: 'EDDF', departs: '9:40', day: 'Dimanche' }),
    ]);
    expect(airline?.name).toBe('Lufthansa');
    expect(airline?.flights).toEqual([
      {
        flightNumber: 'DLH100',
        from: 'EDDF',
        to: 'EDDM',
        departs: '07:15',
        aircraft: 'Airbus A320',
        days: [1, 3, 5],
      },
      {
        flightNumber: 'DLH101',
        from: 'EDDM',
        to: 'EDDF',
        departs: '09:40',
        aircraft: 'Airbus A320',
        days: [7],
      },
    ]);
  });

  it('leaves out rows it cannot fly and rows of no airline', () => {
    expect(
      scheduledAirlines([
        row({ day: '#N/A' }),
        row({ departs: '25:00' }),
        row({ to: 'EDDF' }),
        row({ from: 'Frankfurt' }),
        row({ airline: 'General Aviation' }),
        row({ airline: ' ' }),
      ]),
    ).toEqual([]);
  });
});

describe('schedule helpers', () => {
  it('reads French and English weekday names', () => {
    expect(scheduleWeekday('Dimanche')).toBe(7);
    expect(scheduleWeekday('monday')).toBe(1);
    expect(scheduleWeekday('#N/A')).toBeUndefined();
  });

  it('takes the ICAO letters most flight numbers start with', () => {
    expect(flightNumberPrefix(['DLH100', 'DLH101', 'LH5'])).toBe('DLH');
    expect(flightNumberPrefix(['N522AX', 'BMBR911', 'C-GXYZ'])).toBeUndefined();
  });

  it('turns flights into network flights and timetable lines the planner reads', () => {
    const [airline] = scheduledAirlines([row({}), row({ day: 'Jeudi' })]);
    const flights = airline?.flights ?? [];
    expect(scheduleNetworkFlights(flights)).toEqual([
      { callsign: 'DLH100', airports: ['EDDF', 'EDDM'] },
    ]);
    const [line] = scheduleTimetableLines(flights);
    expect(line).toMatchObject({ fromIdent: 'EDDF', toIdent: 'EDDM', flightNumber: 'DLH100' });
    expect(parseDays(line?.days ?? '')).toEqual([1, 4]);
    expect(parseTime(line?.departs ?? '')).toBe(7 * 60 + 15);
  });
});
