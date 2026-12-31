// Lightweight HarfBuzz WASM bridge for gpu_text (Flutter Web).
// Wraps official harfbuzzjs (MIT) with flat typed-array shaping and quadratic
// Bezier outline extraction matching desktop harfbuzz_ffi.

import createHarfBuzz from './harfbuzz.js';

const HB_MEMORY_MODE_READONLY = 1;
const CUBIC_TOLERANCE = 1e-3;
const MAX_CUBIC_DEPTH = 8;
const utf8Encoder = new TextEncoder();

class WasmFontEngine {
  constructor(module, fontBytes) {
    this._module = module;
    this._exports = module.wasmExports;
    this._disposed = false;

    const byteLen = fontBytes.byteLength;
    const dataPtr = this._exports.malloc(byteLen);
    if (!dataPtr) {
      throw new Error('HarfBuzz WASM malloc failed for font buffer.');
    }
    this._fontDataPtr = dataPtr;
    this._module.HEAPU8.set(fontBytes, dataPtr);
    this._blob = this._exports.hb_blob_create(
      dataPtr,
      byteLen,
      HB_MEMORY_MODE_READONLY,
      0,
      0,
    );

    if (!this._blob) {
      this._exports.free(dataPtr);
      throw new Error('HarfBuzz WASM failed to create blob from font bytes.');
    }

    this._face = this._exports.hb_face_create(this._blob, 0);
    if (!this._face) {
      this._exports.hb_blob_destroy(this._blob);
      this._exports.free(dataPtr);
      throw new Error('HarfBuzz WASM failed to create face from blob.');
    }

    const upem = this._exports.hb_face_get_upem(this._face);
    if (upem <= 0) {
      this._exports.hb_face_destroy(this._face);
      this._exports.hb_blob_destroy(this._blob);
      this._exports.free(dataPtr);
      throw new Error(`Invalid font UPEM: ${upem}`);
    }

    this._font = this._exports.hb_font_create(this._face);
    if (!this._font) {
      this._exports.hb_face_destroy(this._face);
      this._exports.hb_blob_destroy(this._blob);
      this._exports.free(dataPtr);
      throw new Error('HarfBuzz WASM failed to create font from face.');
    }

    this._exports.hb_font_set_scale(this._font, upem, upem);
    this._invUpem = 1.0 / upem;

    let ascender = 0.85;
    let descender = -0.25;
    let lineGap = 0.1;
    const sp = this._module.stackSave();
    try {
      const extPtr = this._module.stackAlloc(48);
      if (this._exports.hb_font_get_h_extents(this._font, extPtr)) {
        const base = extPtr >> 2;
        ascender = this._module.HEAP32[base] * this._invUpem;
        descender = this._module.HEAP32[base + 1] * this._invUpem;
        lineGap = this._module.HEAP32[base + 2] * this._invUpem;
      }
    } finally {
      this._module.stackRestore(sp);
    }

    this.metrics = new Float64Array([upem, ascender, descender, lineGap]);

    this._buffer = this._exports.hb_buffer_create();
    this._drawFuncs = this._exports.hb_draw_funcs_create();
    this._activeCurves = null;
    this._curX = 0.0;
    this._curY = 0.0;
    this._startX = 0.0;
    this._startY = 0.0;
    this._pathOpen = false;

    this._moveToPtr = this._module.addFunction(
      (_dfuncs, _drawData, _st, toX, toY, _userData) => {
        this._startX = toX * this._invUpem;
        this._startY = toY * this._invUpem;
        this._curX = this._startX;
        this._curY = this._startY;
        this._pathOpen = true;
      },
      'viiiffi',
    );
    this._lineToPtr = this._module.addFunction(
      (_dfuncs, _drawData, _st, toX, toY, _userData) => {
        const nx = toX * this._invUpem;
        const ny = toY * this._invUpem;
        this._emitLine(this._curX, this._curY, nx, ny);
        this._curX = nx;
        this._curY = ny;
      },
      'viiiffi',
    );
    this._quadToPtr = this._module.addFunction(
      (_dfuncs, _drawData, _st, cxRaw, cyRaw, txRaw, tyRaw, _userData) => {
        const cx = cxRaw * this._invUpem;
        const cy = cyRaw * this._invUpem;
        const nx = txRaw * this._invUpem;
        const ny = tyRaw * this._invUpem;
        if (
          Math.abs(nx - this._curX) > 1e-9 ||
          Math.abs(ny - this._curY) > 1e-9 ||
          Math.abs(cx - this._curX) > 1e-9 ||
          Math.abs(cy - this._curY) > 1e-9
        ) {
          this._activeCurves.push(this._curX, this._curY, cx, cy, nx, ny);
        }
        this._curX = nx;
        this._curY = ny;
      },
      'viiiffffi',
    );
    this._cubicToPtr = this._module.addFunction(
      (
        _dfuncs,
        _drawData,
        _st,
        c1xRaw,
        c1yRaw,
        c2xRaw,
        c2yRaw,
        txRaw,
        tyRaw,
        _userData,
      ) => {
        const x1 = c1xRaw * this._invUpem;
        const y1 = c1yRaw * this._invUpem;
        const x2 = c2xRaw * this._invUpem;
        const y2 = c2yRaw * this._invUpem;
        const x3 = txRaw * this._invUpem;
        const y3 = tyRaw * this._invUpem;
        this._subdivideCubic(this._curX, this._curY, x1, y1, x2, y2, x3, y3, 0);
        this._curX = x3;
        this._curY = y3;
      },
      'viiiffffffi',
    );
    this._closePathPtr = this._module.addFunction(
      (_dfuncs, _drawData, _st, _userData) => {
        if (this._pathOpen) {
          this._emitLine(this._curX, this._curY, this._startX, this._startY);
          this._curX = this._startX;
          this._curY = this._startY;
          this._pathOpen = false;
        }
      },
      'viiii',
    );

    this._exports.hb_draw_funcs_set_move_to_func(
      this._drawFuncs,
      this._moveToPtr,
      0,
      0,
    );
    this._exports.hb_draw_funcs_set_line_to_func(
      this._drawFuncs,
      this._lineToPtr,
      0,
      0,
    );
    this._exports.hb_draw_funcs_set_quadratic_to_func(
      this._drawFuncs,
      this._quadToPtr,
      0,
      0,
    );
    this._exports.hb_draw_funcs_set_cubic_to_func(
      this._drawFuncs,
      this._cubicToPtr,
      0,
      0,
    );
    this._exports.hb_draw_funcs_set_close_path_func(
      this._drawFuncs,
      this._closePathPtr,
      0,
      0,
    );
  }

  shape(text) {
    if (this._disposed) {
      throw new Error('WasmFontEngine has already been disposed.');
    }
    if (!text || text.length === 0) {
      return new Float64Array(0);
    }

    const exports = this._exports;
    exports.hb_buffer_clear_contents(this._buffer);

    const utf8 = utf8Encoder.encode(text);
    const textPtr = exports.malloc(utf8.byteLength);
    if (!textPtr) {
      throw new Error('HarfBuzz WASM malloc failed for UTF-8 text.');
    }
    try {
      this._module.HEAPU8.set(utf8, textPtr);
      exports.hb_buffer_add_utf8(
        this._buffer,
        textPtr,
        utf8.byteLength,
        0,
        utf8.byteLength,
      );
      exports.hb_buffer_guess_segment_properties(this._buffer);
      exports.hb_shape(this._font, this._buffer, 0, 0);
    } finally {
      exports.free(textPtr);
    }

    const count = exports.hb_buffer_get_length(this._buffer);
    if (count === 0) {
      return new Float64Array(0);
    }

    const infoPtr = exports.hb_buffer_get_glyph_infos(this._buffer, 0);
    const posPtr = exports.hb_buffer_get_glyph_positions(this._buffer, 0);
    const heapU32 = this._module.HEAPU32;
    const heap32 = this._module.HEAP32;
    const invUpem = this._invUpem;

    // Each hb_glyph_info_t and hb_glyph_position_t is 5 uint32/int32 words (20 bytes).
    const out = new Float64Array(count * 6);
    let infoIdx = infoPtr >> 2;
    let posIdx = posPtr >> 2;
    for (let i = 0; i < count; i++) {
      const dst = i * 6;
      out[dst] = heapU32[infoIdx]; // codepoint (glyphId)
      out[dst + 1] = heapU32[infoIdx + 2]; // cluster
      out[dst + 2] = heap32[posIdx] * invUpem; // x_advance
      out[dst + 3] = heap32[posIdx + 1] * invUpem; // y_advance
      out[dst + 4] = heap32[posIdx + 2] * invUpem; // x_offset
      out[dst + 5] = heap32[posIdx + 3] * invUpem; // y_offset
      infoIdx += 5;
      posIdx += 5;
    }
    return out;
  }

  extractOutline(glyphId) {
    if (this._disposed) {
      throw new Error('WasmFontEngine has already been disposed.');
    }
    const curves = [];
    this._activeCurves = curves;
    this._curX = 0.0;
    this._curY = 0.0;
    this._startX = 0.0;
    this._startY = 0.0;
    this._pathOpen = false;
    try {
      this._exports.hb_font_draw_glyph(this._font, glyphId, this._drawFuncs, 0);
    } finally {
      this._activeCurves = null;
      this._pathOpen = false;
    }
    return Float64Array.from(curves);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const exports = this._exports;
    exports.hb_buffer_destroy(this._buffer);
    exports.hb_draw_funcs_destroy(this._drawFuncs);
    exports.hb_font_destroy(this._font);
    exports.hb_face_destroy(this._face);
    exports.hb_blob_destroy(this._blob);
    exports.free(this._fontDataPtr);
    this._module.removeFunction(this._moveToPtr);
    this._module.removeFunction(this._lineToPtr);
    this._module.removeFunction(this._quadToPtr);
    this._module.removeFunction(this._cubicToPtr);
    this._module.removeFunction(this._closePathPtr);
  }

  _emitLine(x0, y0, x1, y1) {
    if (Math.abs(x1 - x0) < 1e-7 && Math.abs(y1 - y0) < 1e-7) {
      return;
    }
    const mx = 0.5 * (x0 + x1);
    const my = 0.5 * (y0 + y1);
    this._activeCurves.push(x0, y0, mx, my, x1, y1);
  }

  _subdivideCubic(x0, y0, x1, y1, x2, y2, x3, y3, depth) {
    const dx = x3 - 3.0 * x2 + 3.0 * x1 - x0;
    const dy = y3 - 3.0 * y2 + 3.0 * y1 - y0;
    const err = Math.hypot(dx, dy) * 0.04811252243246881;
    if (err <= CUBIC_TOLERANCE || depth >= MAX_CUBIC_DEPTH) {
      const qx = 0.75 * (x1 + x2) - 0.25 * (x0 + x3);
      const qy = 0.75 * (y1 + y2) - 0.25 * (y0 + y3);
      this._activeCurves.push(x0, y0, qx, qy, x3, y3);
      return;
    }

    const x01 = 0.5 * (x0 + x1);
    const y01 = 0.5 * (y0 + y1);
    const x12 = 0.5 * (x1 + x2);
    const y12 = 0.5 * (y1 + y2);
    const x23 = 0.5 * (x2 + x3);
    const y23 = 0.5 * (y2 + y3);

    const x012 = 0.5 * (x01 + x12);
    const y012 = 0.5 * (y01 + y12);
    const x123 = 0.5 * (x12 + x23);
    const y123 = 0.5 * (y12 + y23);

    const xm = 0.5 * (x012 + x123);
    const ym = 0.5 * (y012 + y123);

    this._subdivideCubic(x0, y0, x01, y01, x012, y012, xm, ym, depth + 1);
    this._subdivideCubic(xm, ym, x123, y123, x23, y23, x3, y3, depth + 1);
  }
}

const wasmUrl = new URL('./harfbuzz.wasm', import.meta.url).href;

globalThis.__gpuTextHbReady = createHarfBuzz({
  locateFile: () => wasmUrl,
}).then((module) => ({
  createFont(fontBytes) {
    return new WasmFontEngine(module, fontBytes);
  },
}));
