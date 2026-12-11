import { describe, expect, it } from 'vitest';
import { companionQrText } from '../CompanionQr';

describe('companionQrText', () => {
  it('puts the pairing code after #', () => {
    expect(companionQrText('http://192.168.1.5:8790/', '123456')).toBe(
      'http://192.168.1.5:8790/#code=123456',
    );
  });

  it('is the bare address without a code', () => {
    expect(companionQrText('http://192.168.1.5:8790/', null)).toBe('http://192.168.1.5:8790/');
  });
});
