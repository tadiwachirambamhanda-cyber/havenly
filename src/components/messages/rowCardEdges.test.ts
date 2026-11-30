import { describe, expect, it } from 'vitest';
import { rowCardEdges } from './rowCardEdges';

describe('rowCardEdges', () => {
  it('marks a lone row as both first and last', () => {
    expect(rowCardEdges(0, 1)).toEqual({ first: true, last: true });
  });

  it('marks the first, middle and last rows of a longer card', () => {
    expect(rowCardEdges(0, 3)).toEqual({ first: true, last: false });
    expect(rowCardEdges(1, 3)).toEqual({ first: false, last: false });
    expect(rowCardEdges(2, 3)).toEqual({ first: false, last: true });
  });
});
