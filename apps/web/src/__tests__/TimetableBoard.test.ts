import { describe, expect, it } from 'vitest';
import { boardDays } from '../TimetableBoard';

const short = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

describe('boardDays', () => {
  it('writes single days and pairs by name', () => {
    expect(boardDays([7], short)).toBe('Sun');
    expect(boardDays([2, 4, 6], short)).toBe('Tue, Thu, Sat');
    expect(boardDays([1, 2, 5], short)).toBe('Mon, Tue, Fri');
  });

  it('writes runs of three days or more as ranges', () => {
    expect(boardDays([1, 2, 3, 4, 5, 6], short)).toBe('Mon–Sat');
    expect(boardDays([1, 2, 5, 6, 7], short)).toBe('Mon, Tue, Fri–Sun');
    expect(boardDays([2, 4, 5, 6], short)).toBe('Tue, Thu–Sat');
  });
});
