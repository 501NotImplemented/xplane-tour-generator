import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const uk = JSON.parse(
  readFileSync(new URL('../../../../locales/uk/common.json', import.meta.url), 'utf8'),
) as Record<string, Record<string, string>>;

describe('Ukrainian wording asked for', () => {
  it("calls the tab «Авіакомпанії» and today's airlines «діючі», not «чинні»", () => {
    expect(uk.shell?.airlines).toBe('Авіакомпанії');
    expect(uk.airlines?.current).toBe('VRS — діючі авіакомпанії');
    expect(JSON.stringify(uk.airlines)).not.toMatch(/[Чч]инні авіакомпанії/u);
  });
});
