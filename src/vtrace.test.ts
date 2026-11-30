/// <reference types="jest" />

import {VTrace} from './vtrace';

function createImageData(
  width: number,
  height: number,
  rgba: [number, number, number, number],
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < width * height; i++) {
    data.set(rgba, i * 4);
  }

  return {width, height, data} as ImageData;
}

describe('VTrace', () => {
  it('generates an SVG with configured dimensions and background', () => {
    const vtrace = new VTrace(createImageData(2, 3, [255, 255, 255, 255]), {
      background: 'white',
      color: 'black',
      width: 20,
      height: 30,
    });

    expect(vtrace.getSVG()).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30" viewBox="0 0 20 30" version="1.1">\n' +
        '\t<rect x="0" y="0" width="100%" height="100%" fill="white" />\n' +
        '\t<path d="" stroke="none" fill="black" fill-rule="evenodd"/>\n' +
        '</svg>',
    );
  });

  it('traces opaque black pixels into a non-empty path', () => {
    const vtrace = new VTrace(createImageData(2, 2, [0, 0, 0, 255]), {
      threshold: 128,
      turdSize: 0,
    });

    expect(vtrace.getPathTag()).toMatch(
      /^<path d=".+" stroke="none" fill="black" fill-rule="evenodd"\/>$/,
    );
  });

  it('generates SVG path data directly', () => {
    const vtrace = new VTrace(createImageData(2, 2, [0, 0, 0, 255]), {
      threshold: 128,
      turdSize: 0,
    });

    const path = vtrace.getSVGPath();

    expect(path).toMatch(/^M /);
    expect(path).not.toContain('<path');
  });

  it('applies explicit and configured scaling and translation to SVG path data', () => {
    const image = createImageData(2, 3, [0, 0, 0, 255]);
    const explicit = new VTrace(image, {
      threshold: 128,
      turdSize: 0,
    }).getSVGPath({x: 2, y: 3}, {x: 5, y: 7});
    const configured = new VTrace(image, {
      threshold: 128,
      turdSize: 0,
      width: 4,
      height: 9,
    }).getSVGPath(undefined, {x: 5, y: 7});

    expect(configured).toBe(explicit);
  });

  it('generates simplified SVG path data with statistics', () => {
    const vtrace = new VTrace(createImageData(2, 2, [0, 0, 0, 255]), {
      threshold: 128,
      turdSize: 0,
    });

    const simplified = vtrace.getSimplifiedSVGPath(undefined, undefined, {
      flattenTolerance: 0.5,
      simplifyTolerance: 0.1,
    });

    expect(simplified.originalPath).toBe(vtrace.getSVGPath());
    expect(simplified.d).toEqual(expect.any(String));
    expect(simplified.stats.pointsBefore).toBeGreaterThanOrEqual(
      simplified.stats.pointsAfter,
    );
    expect(simplified.stats.subPaths).toBeGreaterThanOrEqual(0);
  });

  it('can remove inner sub-paths before simplifying SVG path data', () => {
    const vtrace = new VTrace(createImageData(1, 1, [255, 255, 255, 255]));
    const pathData = 'M 0 0 L 10 0 L 10 10 L 0 10 Z M 2 2 L 4 2 L 4 4 L 2 4 Z';

    (vtrace as unknown as {_pathData: string; _processed: boolean})._pathData =
      `<path d="${pathData}"/>`;
    (vtrace as unknown as {_processed: boolean})._processed = true;

    const simplified = vtrace.getSimplifiedSVGPath(undefined, undefined, {
      removeInnerSubPaths: true,
      simplifyTolerance: 0.1,
    });

    expect(simplified.originalPath).toBe('M 0 0 L 10 0 L 10 10 L 0 10 Z');
    expect(simplified.d).toBe('M 0 0 L 10 0 L 10 10 L 0 10 Z');
    expect(simplified.stats.subPaths).toBe(1);
  });

  it('keeps inner sub-paths when simplification cleanup is disabled', () => {
    const vtrace = new VTrace(createImageData(1, 1, [255, 255, 255, 255]));
    const pathData = 'M 0 0 L 10 0 L 10 10 L 0 10 Z M 2 2 L 4 2 L 4 4 L 2 4 Z';

    (vtrace as unknown as {_pathData: string; _processed: boolean})._pathData =
      `<path d="${pathData}"/>`;
    (vtrace as unknown as {_processed: boolean})._processed = true;

    const simplified = vtrace.getSimplifiedSVGPath(undefined, undefined, {
      simplifyTolerance: 0.1,
    });

    expect(simplified.originalPath).toBe(pathData);
    expect(simplified.stats.subPaths).toBe(2);
  });

  it('validates supported option values', () => {
    const image = createImageData(1, 1, [255, 255, 255, 255]);

    expect(() => new VTrace(image, {threshold: 256})).toThrow(
      'Bad threshold value',
    );
    expect(
      () => new VTrace(image, {optCurve: 'yes' as unknown as boolean}),
    ).toThrow("'optCurve' must be Boolean");
    expect(() => new VTrace(image, {mode: 'curve' as never})).toThrow(
      'Bad mode value',
    );
    expect(() => new VTrace(image, {hierarchical: 'layers' as never})).toThrow(
      'Bad hierarchical value',
    );
    expect(() => new VTrace(image, {clustering: 'edges' as never})).toThrow(
      'Bad clustering value',
    );
    expect(() => new VTrace(image, {preset: 'icon' as never})).toThrow(
      'Bad preset value',
    );
  });

  it('supports VTracer curve fitting modes', () => {
    const image = createImageData(3, 3, [0, 0, 0, 255]);

    expect(
      new VTrace(image, {
        mode: 'polygon',
        threshold: 128,
        turdSize: 0,
      }).getSVGPath().length,
    ).toBeGreaterThan(0);
    expect(
      new VTrace(image, {
        mode: 'pixel',
        threshold: 128,
        turdSize: 0,
      }).getSVGPath().length,
    ).toBeGreaterThan(0);
  });

  it('supports VTracer cutout hierarchical mode', () => {
    const vtrace = new VTrace(createImageData(3, 3, [0, 0, 0, 255]), {
      hierarchical: 'cutout',
      threshold: 128,
      turdSize: 0,
    });

    expect(vtrace.getSVGPath().length).toBeGreaterThan(0);
  });

  it('supports additional VTracer parameters', () => {
    const vtrace = new VTrace(createImageData(3, 3, [0, 0, 0, 255]), {
      colorMode: 'color',
      filterSpeckle: 0,
      colorPrecision: 4,
      layerDifference: 8,
    });

    expect(vtrace.getSVGPath().length).toBeGreaterThan(0);
  });

  it('supports VTracer 1.0 binary clustering options', () => {
    const vtrace = new VTrace(createImageData(3, 3, [0, 0, 0, 255]), {
      clustering: 'bw',
      binaryThreshold: 128,
      filterSpeckle: 0,
    });

    expect(vtrace.getSVGPath().length).toBeGreaterThan(0);
  });

  it('supports VTracer 1.0 watershed clustering options', () => {
    const vtrace = new VTrace(createImageData(3, 3, [0, 0, 0, 255]), {
      clustering: 'watershed',
      watershedDetail: 192,
      hierarchical: 'cutout',
      filterSpeckle: 0,
    });

    expect(vtrace.getSVG().length).toBeGreaterThan(0);
  });

  it('supports VTracer 1.0 preset, simplification, color, and optimization options', () => {
    const vtrace = new VTrace(createImageData(3, 3, [0, 0, 0, 255]), {
      preset: 'poster',
      simplify: 1,
      palette: ['#000000', '#ffffff'],
      maxColors: 4,
      optimize: 2,
      filterSpeckle: 0,
    });

    expect(vtrace.getSVG().length).toBeGreaterThan(0);
  });

  it('folds path transforms, relative coordinates, and repeated commands into the extracted path', () => {
    const vtrace = new VTrace(createImageData(1, 1, [255, 255, 255, 255]));
    const inner = 'm 1 1 l 2 0 l 0 2 z';

    (vtrace as unknown as {_pathData: string; _processed: boolean})._pathData =
      `<path transform="translate(10 20)" d="M 0 0 3 0 3 3 ${inner}"/>`;
    (vtrace as unknown as {_processed: boolean})._processed = true;

    expect(vtrace.getSVGPath({x: 2, y: 2}, {x: 1, y: 1})).toBe(
      'M 21 41 L 27 41 L 27 47 M 29 49 L 33 49 L 33 53 Z',
    );
  });

  it('defaults the translate y coordinate to zero', () => {
    const vtrace = new VTrace(createImageData(1, 1, [255, 255, 255, 255]));

    (vtrace as unknown as {_pathData: string; _processed: boolean})._pathData =
      '<path transform="translate(5)" d="M 0 0 H 4 V 4 H 0 Z"/>';
    (vtrace as unknown as {_processed: boolean})._processed = true;

    expect(vtrace.getSVGPath()).toBe('M 5 0 L 9 0 L 9 4 L 5 4 Z');
  });

  it('renders path tags, symbols, and auto colors', () => {
    const image = createImageData(2, 2, [0, 0, 0, 255]);
    const vtrace = new VTrace(image, {threshold: 128, turdSize: 0});
    const inverted = new VTrace(image, {
      threshold: 128,
      turdSize: 0,
      blackOnWhite: false,
    });

    expect(vtrace.getPathTag()).toContain('fill="black"');
    expect(inverted.getPathTag()).toContain('fill="white"');
    expect(vtrace.getPathTag(undefined)).toContain('fill="undefined"');
    expect(vtrace.getSymbol('icon')).toMatch(
      /^<symbol viewBox="0 0 2 2" id="icon"><path d=".+" stroke="none" fill="" fill-rule="evenodd"\/><\/symbol>$/,
    );
  });

  it('uses the configured output scaling for getSVG', () => {
    const vtrace = new VTrace(createImageData(2, 2, [0, 0, 0, 255]), {
      threshold: 128,
      turdSize: 0,
      width: 4,
      height: 8,
    });

    expect(vtrace.getSVG()).toContain(vtrace.getSVGPath());
  });
});
