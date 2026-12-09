import { describe, expect, it } from 'vitest';

import { csvValue } from '../src/modules/csv.js';

describe('csvValue', () => {
  it.each(['=1+1', '+SUM(A1:A2)', '-2+3', '@SUM(A1:A2)', '  =1+1', '\t=1+1'])(
    'neutralizes spreadsheet formulas in string values: %j',
    (value) => {
      expect(csvValue(value)).toBe(`'${value}`);
    },
  );

  it('keeps numeric values numeric while preserving CSV quoting rules', () => {
    expect(csvValue(-42)).toBe('-42');
    expect(csvValue('a,"b"')).toBe('"a,""b"""');
    expect(csvValue(null)).toBe('');
  });
});
