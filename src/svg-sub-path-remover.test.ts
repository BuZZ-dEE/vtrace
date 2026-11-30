import {SvgPathSimplifier} from './svg-path-simplifier';
import {removeInnerSubPaths} from './svg-sub-path-remover';

describe('removeInnerSubPaths', () => {
  it('removes paths fully contained within another sub-path', (): void => {
    const path = 'M 0 0 L 10 0 L 10 10 L 0 10 Z M 2 2 L 4 2 L 4 4 L 2 4 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 L 10 0 L 10 10 L 0 10 Z');
  });

  it('is exposed through SvgPathSimplifier', (): void => {
    const path = 'M 0 0 L 10 0 L 10 10 L 0 10 Z M 2 2 L 4 2 L 4 4 L 2 4 Z';

    expect(SvgPathSimplifier.removeInnerSubPaths(path)).toBe(
      'M 0 0 L 10 0 L 10 10 L 0 10 Z',
    );
  });

  it('keeps paths that overlap or touch another sub-path', (): void => {
    const overlapping =
      'M 0 0 L 10 0 L 10 10 L 0 10 Z M 8 8 L 12 8 L 12 12 L 8 12 Z';
    const touching =
      'M 0 0 L 10 0 L 10 10 L 0 10 Z M 10 2 L 12 2 L 12 4 L 10 4 Z';

    expect(removeInnerSubPaths(overlapping)).toBe(overlapping);
    expect(removeInnerSubPaths(touching)).toBe(touching);
  });

  it('returns single and empty sub-path inputs unchanged', (): void => {
    expect(removeInnerSubPaths('M 0 0 H 10 V 10 Z')).toBe('M 0 0 H 10 V 10 Z');
    expect(removeInnerSubPaths('')).toBe('');
  });

  it('returns the input verbatim when nothing is removed', (): void => {
    const path = ' M 0 0 L 10 0 L 10 10 L 0 10 Z   M 20 0 L 30 0 L 30 10 Z ';
    expect(removeInnerSubPaths(path)).toBe(path);
  });

  it('removes sub-paths built from H and V commands', (): void => {
    const path = 'M 0 0 H 20 V 20 H 0 Z M 5 5 H 8 V 8 H 5 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 H 20 V 20 H 0 Z');
  });

  it('handles relative coordinates', (): void => {
    const path = 'm 0 0 l 20 0 l 0 20 l -20 0 z m 5 5 l 3 0 l 0 3 l -3 0 z';

    expect(removeInnerSubPaths(path)).toBe('m 0 0 l 20 0 l 0 20 l -20 0 z');
  });

  it('flattens cubic curves', (): void => {
    const path =
      'M 0 0 L 40 0 L 40 40 L 0 40 Z ' +
      'M 10 10 C 12 8 28 8 30 10 C 32 12 32 28 30 30 ' +
      'C 28 32 12 32 10 30 C 8 28 8 12 10 10 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 L 40 0 L 40 40 L 0 40 Z');
  });

  it('flattens smooth cubic curves', (): void => {
    const path =
      'M 0 0 L 40 0 L 40 40 L 0 40 Z ' +
      'M 10 10 C 15 5 25 5 30 10 S 35 25 30 30 S 15 35 10 30 S 5 15 10 10 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 L 40 0 L 40 40 L 0 40 Z');
  });

  it('flattens quadratic curves', (): void => {
    const path =
      'M 0 0 L 40 0 L 40 40 L 0 40 Z M 10 10 Q 20 5 30 10 T 30 30 T 10 30 T 10 10 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 L 40 0 L 40 40 L 0 40 Z');
  });

  it('removes curve sub-paths nested inside polygon sub-paths', (): void => {
    const path =
      'M 0 0 H 40 V 40 H 0 Z M 10 10 Q 20 8 30 10 Q 32 20 30 30 Q 20 32 10 30 Q 8 20 10 10 Z';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 H 40 V 40 H 0 Z');
  });

  it('removes polygon sub-paths nested inside curve sub-paths', (): void => {
    const path =
      'M 0 20 Q 20 -20 40 20 Q 20 60 0 20 Z M 18 18 L 22 18 L 22 22 L 18 22 Z';

    expect(removeInnerSubPaths(path)).toBe(
      'M 0 20 Q 20 -20 40 20 Q 20 60 0 20 Z',
    );
  });

  it('judges sub-paths by points, so open sub-paths can be removed too', (): void => {
    const path = 'M 0 0 L 20 0 L 20 20 L 0 20 Z M 5 5 L 15 5 L 15 15';

    expect(removeInnerSubPaths(path)).toBe('M 0 0 L 20 0 L 20 20 L 0 20 Z');
  });
});
