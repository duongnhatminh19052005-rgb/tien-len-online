import { describe, expect, it } from 'vitest';
import { normalizeRoomCodeInput } from './storage';

describe('normalizeRoomCodeInput', () => {
  it('uppercases alphanumeric characters and strips symbols/spaces', () => {
    expect(normalizeRoomCodeInput('ab12')).toBe('AB12');
    expect(normalizeRoomCodeInput(' a-b 3!z ')).toBe('AB3Z');
    expect(normalizeRoomCodeInput('abcdef')).toBe('ABCD');
  });

  it('extracts room code from pasted full invite URLs', () => {
    expect(
      normalizeRoomCodeInput('https://tien-len-online.vercel.app/?room=xy9z'),
    ).toBe('XY9Z');
    expect(normalizeRoomCodeInput('?room=k7m2&foo=bar')).toBe('K7M2');
  });
});
