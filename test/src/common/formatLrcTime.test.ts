import { describe, expect, it } from 'vitest';

import formatLrcTime from '../../../src/common/formatLrcTime';

describe('formatLrcTime', () => {
  it.each([
    [0, '00:00.00'],
    [5, '00:05.00'],
    [12.5, '00:12.50'],
    [12.05, '00:12.05'],
    [12.29, '00:12.29'],
    [72.057, '01:12.06'],
    [119.999, '02:00.00'],
    [6000, '100:00.00']
  ])('formats %d seconds as %s', (seconds, expected) => {
    expect(formatLrcTime(seconds)).toBe(expected);
  });

  it('uses zero for times that are not valid', () => {
    expect(formatLrcTime(-1)).toBe('00:00.00');
    expect(formatLrcTime(Number.NaN)).toBe('00:00.00');
  });
});
