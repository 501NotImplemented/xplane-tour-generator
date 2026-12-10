import { describe, expect, it } from 'vitest';
import { PickedKind, holdsText, pickedKind } from '../package-kind';

const file = (name: string, text: string) => new File([new TextEncoder().encode(text)], name);

describe('pickedKind', () => {
  it('tells a grand tour package from a tour package by its entry', async () => {
    expect(await pickedKind(file('world.xtour', 'PK..grand-tour.json..'))).toBe(
      PickedKind.grandTour,
    );
    expect(await pickedKind(file('loop.XTOUR', 'PK..tour.json..'))).toBe(PickedKind.tour);
  });

  it('takes flight plans by their extension and nothing else', async () => {
    expect(await pickedKind(file('leg1.lnmpln', '<xml/>'))).toBe(PickedKind.plan);
    expect(await pickedKind(file('leg2.PLN', '<xml/>'))).toBe(PickedKind.plan);
    expect(await pickedKind(file('notes.txt', 'hello'))).toBe(PickedKind.other);
  });

  it('finds a text anywhere in the bytes', () => {
    const bytes = new TextEncoder().encode('ggrand-tour.json');
    expect(holdsText(bytes, 'grand-tour.json')).toBe(true);
    expect(holdsText(bytes, 'grand-tours')).toBe(false);
  });
});
