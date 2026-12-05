import { describe, it, expect } from 'vitest';
import { kommunSkattesats, KOMMUN_SKATTESATSER } from './kommunSkattesatser';

describe('kommunernas skattesatser', () => {
  it('alla 290 kommuner finns', () => {
    expect(Object.keys(KOMMUN_SKATTESATSER).length).toBe(290);
  });
  it('Stockholm och Skellefteå enligt Skatteverket 2027', () => {
    expect(kommunSkattesats('Stockholm')).toBe(30.58);
    expect(kommunSkattesats('skellefteå')).toBe(34.743);
    expect(kommunSkattesats('Finns inte')).toBeNull();
  });
});
