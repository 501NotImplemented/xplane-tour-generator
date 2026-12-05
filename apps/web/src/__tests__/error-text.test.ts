import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { CommonKey } from '@xtour/core';
import { ApiRequestError } from '../api-client';
import { errorText } from '../error-text';

const t = ((key: string) => `[${key}]`) as unknown as TFunction;

describe('errorText', () => {
  it('translates a known error code', () => {
    expect(errorText(new ApiRequestError('X-Plane is not connected.', 'not-connected'), t)).toBe(
      `[${CommonKey.errorNotConnected}]`,
    );
  });

  it("keeps the server's words for anything else", () => {
    expect(errorText(new ApiRequestError('Stop 3 cannot move.', 'bad-edit'), t)).toBe(
      'Stop 3 cannot move.',
    );
    expect(errorText(new Error('offline'), t)).toBe('offline');
    expect(errorText('odd', t)).toBe('odd');
  });
});
