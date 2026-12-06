import {
  SimplifyOptions,
  SimplifyResult,
  SvgPathSimplifier,
} from './svg-path-simplifier';
import {removeInnerSubPaths} from './svg-sub-path-remover';
import * as utils from './utils';
import {to_svg as traceToSvg} from './vtracer-embedded';

type VTracerMode = 'pixel' | 'polygon' | 'spline';
type VTracerColorMode = 'binary' | 'color';
type VTracerClustering = 'color-cluster' | 'bw' | 'watershed';
type VTracerHierarchical = 'stacked' | 'cutout';
type VTracerPreset = 'bw' | 'poster' | 'photo';

export interface VTraceOptions {
  /** Suppress speckles up to this size. Defaults to `2`. */
  turdSize?: number;
  /** Alias for `turdSize`, matching the VTracer option name. */
  filterSpeckle?: number;
  /** Whether spline curve fitting is enabled. Defaults to `true`. */
  optCurve?: boolean;
  /** Threshold below which luminance is considered black, from `0` to `255`, or `VTrace.THRESHOLD_AUTO`. */
  threshold?: number;
  /** VTracer color mode. Defaults to `binary`, which thresholds the image before tracing. Use `color` to trace color layers directly. */
  colorMode?: VTracerColorMode;
  /** VTracer 1.0 region-forming algorithm. Overrides `colorMode` when set. */
  clustering?: VTracerClustering;
  /** VTracer 1.0 preset applied before explicit tracing options. */
  preset?: VTracerPreset;
  /** Whether darker pixels are traced as foreground. Defaults to `true`. */
  blackOnWhite?: boolean;
  /** Foreground color. Defaults to `VTrace.COLOR_AUTO`; ignored when exporting as `<symbol>`. */
  color?: string;
  /** Background color. Defaults to `VTrace.COLOR_TRANSPARENT`; ignored when exporting as `<symbol>`. */
  background?: string;
  /** Output SVG width. Defaults to the source image width. */
  width?: number;
  /** Output SVG height. Defaults to the source image height. */
  height?: number;
  /** VTracer curve fitting mode. Defaults to `spline`; `pixel` maps to VTracer's unsimplified mode. */
  mode?: VTracerMode;
  /** VTracer hierarchical mode. Defaults to `stacked`. `cutout` subtracts upper layers from lower layers and is mainly relevant with `colorMode: 'color'`. */
  hierarchical?: VTracerHierarchical;
  /** VTracer minimum momentary angle, in degrees, to be considered a corner. Defaults to `60`. */
  cornerThreshold?: number;
  /** VTracer segment length threshold. Defaults to `4`. */
  lengthThreshold?: number;
  /** Alias for `lengthThreshold`, matching the VTracer CLI name. */
  segmentLength?: number;
  /** VTracer maximum smoothing iterations. Defaults to `10`. */
  maxIterations?: number;
  /** VTracer minimum angle displacement, in degrees, to splice a spline. Defaults to `45`. */
  spliceThreshold?: number;
  /** VTracer RGB channel precision. Defaults to `6`; mainly relevant with `colorMode: 'color'`. */
  colorPrecision?: number;
  /** VTracer RGB layer difference threshold. Defaults to `16`; mainly relevant with `colorMode: 'color'`. */
  layerDifference?: number;
  /** VTracer 1.0 curve simplification tolerance in pixels. Disabled by default. */
  simplify?: number;
  /** VTracer decimal places for generated path data. Defaults to `8`. */
  pathPrecision?: number;
  /** Fixed output palette as `#rrggbb` colors. */
  palette?: Array<string>;
  /** Auto-quantize output to at most this many colors. */
  maxColors?: number;
  /** VTracer 1.0 SVG optimization level: `0` off, `1` cleanup, `2` cleanup plus shorthands. */
  optimize?: 0 | 1 | 2;
  /** Fixed threshold passed to VTracer's binary frontend when using `clustering: 'bw'`. */
  binaryThreshold?: number;
  /** Use VTracer's Bradley-Roth adaptive thresholding when using `clustering: 'bw'`. */
  adaptive?: boolean;
  /** Adaptive threshold window size in pixels; `0` lets VTracer choose. */
  adaptiveWindow?: number;
  /** Adaptive threshold sensitivity, as percent below local mean. */
  adaptiveT?: number;
  /** Watershed hierarchy cut level. Higher keeps more regions; defaults to VTracer's `128`. */
  watershedDetail?: number;
}

export interface SvgPathSimplifyOptions extends SimplifyOptions {
  /** Remove sub-paths that are fully contained in another sub-path before simplifying. Defaults to `false`. */
  removeInnerSubPaths?: boolean;
}

interface _VTraceOptions {
  turdSize: number;
  filterSpeckle?: number;
  optCurve: boolean;
  threshold: number;
  colorMode: VTracerColorMode;
  clustering?: VTracerClustering;
  preset?: VTracerPreset;
  blackOnWhite: boolean;
  color: string;
  background: string;
  width: number;
  height: number;
  mode: VTracerMode;
  hierarchical: VTracerHierarchical;
  cornerThreshold: number;
  lengthThreshold: number;
  segmentLength?: number;
  maxIterations: number;
  spliceThreshold: number;
  colorPrecision: number;
  layerDifference: number;
  simplify?: number;
  pathPrecision: number;
  palette?: Array<string>;
  maxColors?: number;
  optimize?: 0 | 1 | 2;
  binaryThreshold?: number;
  adaptive?: boolean;
  adaptiveWindow?: number;
  adaptiveT?: number;
  watershedDetail?: number;
}

type VTraceParameterValue = _VTraceOptions[keyof _VTraceOptions] | undefined;

const VTRACER_MODE_VALUES: Array<VTracerMode> = ['pixel', 'polygon', 'spline'];
const VTRACER_CLUSTERING_VALUES: Array<VTracerClustering> = [
  'color-cluster',
  'bw',
  'watershed',
];
const VTRACER_HIERARCHICAL_VALUES: Array<VTracerHierarchical> = [
  'stacked',
  'cutout',
];
const VTRACER_PRESET_VALUES: Array<VTracerPreset> = ['bw', 'poster', 'photo'];

function formatNumber(value: number, precision = 8): string {
  if (!Number.isFinite(value)) {
    return '0';
  }

  return Number.parseFloat(value.toFixed(precision)).toString();
}

function getAttribute(tag: string, attribute: string): string | undefined {
  return tag.match(utils.getAttrRegexp(attribute))?.[1];
}

function getTranslate(tag: string): {x: number; y: number} {
  const transform = getAttribute(tag, 'transform');
  const match = transform?.match(
    /translate\(\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)(?:\s*(?:,|\s)\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?))?\s*\)/i,
  );

  return {
    x: match ? Number(match[1]) : 0,
    y: match?.[2] ? Number(match[2]) : 0,
  };
}

const PATH_PARAM_COUNTS: Record<string, number> = {
  A: 7,
  C: 6,
  H: 1,
  L: 2,
  M: 2,
  Q: 4,
  S: 4,
  T: 2,
  V: 1,
  Z: 0,
};

function isCommand(token: string): boolean {
  return /^[a-z]$/i.test(token);
}

function transformPathData(
  d: string,
  scale: {x: number; y: number},
  trans: {x: number; y: number},
  pathTranslate: {x: number; y: number},
  precision: number,
): string {
  const tokens =
    d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) ?? [];
  const output: Array<string> = [];

  const fmt = (value: number): string => formatNumber(value, precision);

  const point = (
    x: number,
    y: number,
    relative: boolean,
    fromX: number,
    fromY: number,
  ): {x: number; y: number} => ({
    x: relative
      ? fromX + x * scale.x
      : (x + pathTranslate.x) * scale.x + trans.x,
    y: relative
      ? fromY + y * scale.y
      : (y + pathTranslate.y) * scale.y + trans.y,
  });

  let i = 0;
  let command = '';
  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;
  let lastControlX = 0;
  let lastControlY = 0;
  let lastWasCubic = false;
  let lastWasQuad = false;

  while (i < tokens.length) {
    if (isCommand(tokens[i])) {
      command = tokens[i++];
    }

    const upperCommand = command.toUpperCase();
    const relative = command !== upperCommand;
    const paramCount = PATH_PARAM_COUNTS[upperCommand];
    if (paramCount == null) {
      break;
    }

    if (paramCount === 0) {
      // Z is the only zero-parameter command; it closes the current sub-path.
      currentX = startX;
      currentY = startY;
      lastWasCubic = false;
      lastWasQuad = false;
      if (output[output.length - 1] !== 'Z') {
        output.push('Z');
      }
      continue;
    }

    let firstSetForCommand = true;
    while (i < tokens.length && !isCommand(tokens[i])) {
      const values = tokens
        .slice(i, i + paramCount)
        .map(token => Number(token));
      if (
        values.length < paramCount ||
        values.some(value => Number.isNaN(value))
      ) {
        break;
      }

      let emittedCommand = upperCommand;
      let params: Array<string> = [];

      if (upperCommand === 'H') {
        currentX = relative
          ? currentX + values[0] * scale.x
          : (values[0] + pathTranslate.x) * scale.x + trans.x;
        emittedCommand = 'L';
        params = [fmt(currentX), fmt(currentY)];
      } else if (upperCommand === 'V') {
        currentY = relative
          ? currentY + values[0] * scale.y
          : (values[0] + pathTranslate.y) * scale.y + trans.y;
        emittedCommand = 'L';
        params = [fmt(currentX), fmt(currentY)];
      } else if (upperCommand === 'A') {
        const end = point(values[5], values[6], relative, currentX, currentY);
        params = [
          fmt(values[0] * scale.x),
          fmt(values[1] * scale.y),
          fmt(values[2]),
          fmt(values[3]),
          fmt(values[4]),
          fmt(end.x),
          fmt(end.y),
        ];
        currentX = end.x;
        currentY = end.y;
      } else {
        let control: {x: number; y: number} | null = null;
        let end: {x: number; y: number};

        if (upperCommand === 'C') {
          const c1 = point(values[0], values[1], relative, currentX, currentY);
          const c2 = point(values[2], values[3], relative, currentX, currentY);
          end = point(values[4], values[5], relative, currentX, currentY);
          params = [fmt(c1.x), fmt(c1.y), fmt(c2.x), fmt(c2.y)];
          control = c2;
        } else if (upperCommand === 'S') {
          const c1 =
            lastWasCubic || lastWasQuad
              ? {
                  x: 2 * currentX - lastControlX,
                  y: 2 * currentY - lastControlY,
                }
              : {x: currentX, y: currentY};
          const c2 = point(values[0], values[1], relative, currentX, currentY);
          end = point(values[2], values[3], relative, currentX, currentY);
          params = [fmt(c1.x), fmt(c1.y), fmt(c2.x), fmt(c2.y)];
          emittedCommand = 'C';
          control = c2;
        } else if (upperCommand === 'Q') {
          const c1 = point(values[0], values[1], relative, currentX, currentY);
          end = point(values[2], values[3], relative, currentX, currentY);
          params = [fmt(c1.x), fmt(c1.y)];
          control = c1;
        } else if (upperCommand === 'T') {
          const c1 =
            lastWasCubic || lastWasQuad
              ? {
                  x: 2 * currentX - lastControlX,
                  y: 2 * currentY - lastControlY,
                }
              : {x: currentX, y: currentY};
          end = point(values[0], values[1], relative, currentX, currentY);
          params = [fmt(c1.x), fmt(c1.y)];
          emittedCommand = 'Q';
          control = c1;
        } else {
          if (!firstSetForCommand && upperCommand === 'M') {
            emittedCommand = 'L';
          }
          end = point(values[0], values[1], relative, currentX, currentY);
          if (upperCommand === 'M') {
            startX = end.x;
            startY = end.y;
          }
        }

        params.push(fmt(end.x), fmt(end.y));
        currentX = end.x;
        currentY = end.y;
        lastWasCubic = upperCommand === 'C' || upperCommand === 'S';
        lastWasQuad = upperCommand === 'Q' || upperCommand === 'T';
        if (control !== null) {
          lastControlX = control.x;
          lastControlY = control.y;
        }
      }

      if (output[output.length - 1] !== emittedCommand) {
        output.push(emittedCommand);
      }
      output.push(...params);

      i += paramCount;
      firstSetForCommand = false;
    }
  }

  return output.join(' ');
}

/**
 * Traces bitmap image data with VTracer and renders it as SVG path data or SVG markup.
 *
 * @param {ImageData} target - Source RGBA image data.
 * @param {VTraceOptions} [options] - Optional tracing and output settings.
 */
export class VTrace {
  private _imageData: ImageData;
  private _pathData: string;
  private _processed: boolean;
  private _params: _VTraceOptions;

  constructor(target: ImageData, options?: VTraceOptions) {
    this._pathData = '';
    this._processed = false;

    this._params = {
      turdSize: 2,
      filterSpeckle: undefined,
      optCurve: true,
      threshold: VTrace.THRESHOLD_AUTO,
      colorMode: 'binary',
      clustering: undefined,
      preset: undefined,
      blackOnWhite: true,
      color: VTrace.COLOR_AUTO,
      background: VTrace.COLOR_TRANSPARENT,
      width: 0,
      height: 0,
      mode: 'spline',
      hierarchical: 'stacked',
      cornerThreshold: 60,
      lengthThreshold: 4,
      maxIterations: 10,
      spliceThreshold: 45,
      colorPrecision: 6,
      layerDifference: 16,
      simplify: undefined,
      pathPrecision: 8,
      palette: undefined,
      maxColors: undefined,
      optimize: undefined,
      binaryThreshold: undefined,
      adaptive: undefined,
      adaptiveWindow: undefined,
      adaptiveT: undefined,
      watershedDetail: undefined,
    };

    if (options) {
      this.setParameters(options);
    }

    this._imageData = target;
  }

  static COLOR_AUTO = 'auto';
  static COLOR_TRANSPARENT = 'transparent';
  static THRESHOLD_AUTO = -1;

  private _getLuminanceData(): Uint8Array {
    const bitmap = new Uint8Array(
      this._imageData.width * this._imageData.height,
    );
    const pixels = this._imageData.data;

    for (let i = 0; i < bitmap.length; i++) {
      const idx = i * 4;
      const opacity = pixels[idx + 3] / 255;
      const r = 255 + (pixels[idx] - 255) * opacity;
      const g = 255 + (pixels[idx + 1] - 255) * opacity;
      const b = 255 + (pixels[idx + 2] - 255) * opacity;
      bitmap[i] = utils.luminance(r, g, b);
    }

    return bitmap;
  }

  private _autoThreshold(luminanceData: Uint8Array): number {
    const histogram = new Uint32Array(256);

    for (const luminance of luminanceData) {
      histogram[luminance]++;
    }

    let total = luminanceData.length;
    let sum = 0;
    for (let i = 0; i < histogram.length; i++) {
      sum += i * histogram[i];
    }

    let backgroundWeight = 0;
    let backgroundSum = 0;
    let maxVariance = 0;
    let threshold = 128;

    for (let i = 0; i < histogram.length; i++) {
      backgroundWeight += histogram[i];
      if (backgroundWeight === 0) {
        continue;
      }

      const foregroundWeight = total - backgroundWeight;
      if (foregroundWeight === 0) {
        break;
      }

      backgroundSum += i * histogram[i];
      const backgroundMean = backgroundSum / backgroundWeight;
      const foregroundMean = (sum - backgroundSum) / foregroundWeight;
      const variance =
        backgroundWeight *
        foregroundWeight *
        (backgroundMean - foregroundMean) *
        (backgroundMean - foregroundMean);

      if (variance > maxVariance) {
        maxVariance = variance;
        threshold = i;
      }
    }

    total = 0;
    for (const count of histogram) {
      if (count > 0) {
        total++;
      }
    }

    return total > 1 ? threshold : 128;
  }

  private _createBinaryImageData(): ImageData {
    const luminanceData = this._getLuminanceData();
    const threshold =
      this._params.threshold === VTrace.THRESHOLD_AUTO
        ? this._autoThreshold(luminanceData)
        : this._params.threshold;
    const data = new Uint8ClampedArray(luminanceData.length * 4);

    for (let i = 0; i < luminanceData.length; i++) {
      const foreground = this._params.blackOnWhite
        ? luminanceData[i] <= threshold
        : luminanceData[i] >= threshold;
      const value = foreground ? 0 : 255;
      const idx = i * 4;
      data[idx] = value;
      data[idx + 1] = value;
      data[idx + 2] = value;
      data[idx + 3] = 255;
    }

    return {
      width: this._imageData.width,
      height: this._imageData.height,
      data,
    } as ImageData;
  }

  private _getVTracerMode(): 'pixel' | 'polygon' | 'spline' {
    if (!this._params.optCurve) {
      return 'polygon';
    }

    return this._params.mode;
  }

  private _trace(): void {
    const binary =
      this._params.clustering == null && this._params.colorMode === 'binary';
    const imageData = binary ? this._createBinaryImageData() : this._imageData;
    const binaryThreshold =
      this._params.binaryThreshold ??
      (this._params.threshold === VTrace.THRESHOLD_AUTO
        ? undefined
        : this._params.threshold);

    this._pathData = traceToSvg(
      new Uint8Array(imageData.data),
      imageData.width,
      imageData.height,
      {
        binary,
        clustering: this._params.clustering,
        preset: this._params.preset,
        mode: this._getVTracerMode(),
        hierarchical: this._params.hierarchical,
        cornerThreshold: this._params.cornerThreshold,
        lengthThreshold:
          this._params.segmentLength ?? this._params.lengthThreshold,
        maxIterations: this._params.maxIterations,
        spliceThreshold: this._params.spliceThreshold,
        filterSpeckle: Math.max(
          0,
          Math.floor(this._params.filterSpeckle ?? this._params.turdSize),
        ),
        colorPrecision: this._params.colorPrecision,
        layerDifference: this._params.layerDifference,
        simplify: this._params.simplify,
        pathPrecision: this._params.pathPrecision,
        palette: this._params.palette,
        maxColors: this._params.maxColors,
        optimize: this._params.optimize,
        binaryThreshold,
        adaptive: this._params.adaptive,
        adaptiveWindow: this._params.adaptiveWindow,
        adaptiveT: this._params.adaptiveT,
        watershedDetail: this._params.watershedDetail,
      },
    );
    this._processed = true;
  }

  private _ensureProcessed(): void {
    if (!this._processed) {
      this._trace();
    }
  }

  private _extractSVGPath(
    scale: {x: number; y: number},
    trans: {x: number; y: number},
  ): string {
    this._ensureProcessed();

    return (this._pathData.match(/<path\b[^>]*>/gi) ?? [])
      .map(tag => {
        const d = getAttribute(tag, 'd');
        if (!d) {
          return '';
        }

        return transformPathData(
          d,
          scale,
          trans,
          getTranslate(tag),
          this._params.pathPrecision,
        );
      })
      .filter(Boolean)
      .join(' ');
  }

  /**
   * Validates tracing parameters that have restricted value ranges or types.
   *
   * @param {VTraceOptions} params - Parameters to validate.
   * @private
   */
  _validateParameters(params: VTraceOptions): void {
    if (
      params &&
      params.threshold != null &&
      params.threshold !== VTrace.THRESHOLD_AUTO
    ) {
      if (
        typeof params.threshold !== 'number' ||
        !utils.between(params.threshold, 0, 255)
      ) {
        throw new Error(
          'Bad threshold value. Expected to be an integer in range 0..255',
        );
      }
    }

    if (
      params &&
      params.optCurve != null &&
      typeof params.optCurve !== 'boolean'
    ) {
      throw new Error("'optCurve' must be Boolean");
    }

    if (
      params?.mode != null &&
      VTRACER_MODE_VALUES.indexOf(params.mode) === -1
    ) {
      throw new Error(
        "Bad mode value. Allowed values are: 'pixel', 'polygon', 'spline'",
      );
    }

    if (
      params?.clustering != null &&
      VTRACER_CLUSTERING_VALUES.indexOf(params.clustering) === -1
    ) {
      throw new Error(
        "Bad clustering value. Allowed values are: 'color-cluster', 'bw', 'watershed'",
      );
    }

    if (
      params?.preset != null &&
      VTRACER_PRESET_VALUES.indexOf(params.preset) === -1
    ) {
      throw new Error(
        "Bad preset value. Allowed values are: 'bw', 'poster', 'photo'",
      );
    }

    if (
      params?.hierarchical != null &&
      VTRACER_HIERARCHICAL_VALUES.indexOf(params.hierarchical) === -1
    ) {
      throw new Error(
        "Bad hierarchical value. Allowed values are: 'stacked', 'cutout'",
      );
    }
  }

  /**
   * Sets tracing and output parameters.
   *
   * Parameters affecting traced geometry mark the instance as unprocessed so paths are regenerated on the next render call.
   *
   * @param {VTraceOptions} newParams - Parameters to merge into the current configuration.
   */
  setParameters(newParams: VTraceOptions): void {
    let key: keyof _VTraceOptions, tmpOldVal: VTraceParameterValue;

    this._validateParameters(newParams);

    const thisParams = this._params as Record<
      keyof _VTraceOptions,
      VTraceParameterValue
    >;
    for (key in thisParams) {
      if (
        Object.prototype.hasOwnProperty.call(thisParams, key) &&
        Object.prototype.hasOwnProperty.call(newParams, key)
      ) {
        tmpOldVal = thisParams[key];
        thisParams[key] = newParams[key];

        if (
          tmpOldVal !== thisParams[key] &&
          ['color', 'background', 'width', 'height'].indexOf(key) === -1
        ) {
          this._processed = false;
        }
      }
    }

    if (newParams.segmentLength != null) {
      this._params.lengthThreshold = newParams.segmentLength;
    }
  }

  /**
   * Generates a single SVG `<path>` tag without the surrounding SVG document.
   *
   * @param {string} [fillColor] - Optional fill color overriding the configured foreground color.
   * @param {{x: number, y: number}} [scale={x: 1, y: 1}] - Scale applied to path coordinates.
   * @param {{x: number, y: number}} [trans={x: 0, y: 0}] - Translation applied to path coordinates.
   * @returns {string} SVG `<path>` tag markup.
   */
  getPathTag(
    fillColor?: string,
    scale: {x: number; y: number} = {x: 1, y: 1},
    trans: {x: number; y: number} = {x: 0, y: 0},
  ): string {
    fillColor = arguments.length === 0 ? this._params.color : fillColor;

    if (fillColor === VTrace.COLOR_AUTO) {
      fillColor = this._params.blackOnWhite ? 'black' : 'white';
    }

    return (
      '<path d="' +
      this._extractSVGPath(scale, trans) +
      '" stroke="none" fill="' +
      fillColor +
      '" fill-rule="evenodd"/>'
    );
  }

  /**
   * Returns an SVG `<symbol>` tag with a `viewBox` and no fill color.
   *
   * The fill can be supplied by a `<use>` element.
   *
   * @param {string} id - Symbol id attribute value.
   * @returns {string} SVG `<symbol>` tag markup.
   */
  getSymbol(id: string): string {
    return (
      '<symbol ' +
      'viewBox="0 0 ' +
      this._imageData.width +
      ' ' +
      this._imageData.height +
      '" ' +
      'id="' +
      id +
      '">' +
      this.getPathTag('') +
      '</symbol>'
    );
  }

  /**
   * Generates a complete SVG document string.
   *
   * @param {{x: number, y: number}} [scale] - Optional scale applied to path coordinates.
   * @returns {string} SVG document markup.
   */
  getSVG(scale?: {x: number; y: number}): string {
    const width = this._params.width || this._imageData.width;
    const height = this._params.height || this._imageData.height;
    const scale_ = scale ?? {
      x: this._params.width ? this._params.width / this._imageData.width : 1,
      y: this._params.height ? this._params.height / this._imageData.height : 1,
    };

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" ' +
      'width="' +
      width +
      '" ' +
      'height="' +
      height +
      '" ' +
      'viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '" ' +
      'version="1.1">\n' +
      (this._params.background !== VTrace.COLOR_TRANSPARENT
        ? '\t<rect x="0" y="0" width="100%" height="100%" fill="' +
          this._params.background +
          '" />\n'
        : '') +
      '\t' +
      this.getPathTag(this._params.color, scale_) +
      '\n' +
      '</svg>'
    );
  }

  /**
   * Generates SVG path data without wrapping it in a `<path>` tag.
   *
   * @param {{x: number, y: number}} [scale] - Optional scale applied to path coordinates. Defaults to configured output scaling or `{x: 1, y: 1}`.
   * @param {{x: number, y: number}} [trans={x: 0, y: 0}] - Translation applied to path coordinates.
   * @returns {string} SVG path data.
   */
  getSVGPath(
    scale?: {x: number; y: number},
    trans: {x: number; y: number} = {x: 0, y: 0},
  ): string {
    const scale_ = scale ?? {
      x: this._params.width ? this._params.width / this._imageData.width : 1,
      y: this._params.height ? this._params.height / this._imageData.height : 1,
    };

    return this._extractSVGPath(scale_, trans);
  }

  /**
   * Generates simplified SVG path data and simplification statistics.
   *
   * @param {{x: number, y: number}} [scale] - Optional scale applied to path coordinates. Defaults to configured output scaling or `{x: 1, y: 1}`.
   * @param {{x: number, y: number}} [trans={x: 0, y: 0}] - Translation applied to path coordinates.
   * @param {SvgPathSimplifyOptions} [options={}] - Optional simplification and path cleanup settings.
   * @returns {SimplifyResult} Simplified path data and statistics.
   */
  getSimplifiedSVGPath(
    scale?: {x: number; y: number},
    trans: {x: number; y: number} = {x: 0, y: 0},
    options: SvgPathSimplifyOptions = {},
  ): SimplifyResult {
    const pathData = this.getSVGPath(scale, trans);

    return SvgPathSimplifier.simplifyPath(
      options.removeInnerSubPaths ? removeInnerSubPaths(pathData) : pathData,
      options,
    );
  }
}
