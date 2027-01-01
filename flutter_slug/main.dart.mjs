// Compiles a dart2wasm-generated main module from `source` which can then
// be instantiated via the `instantiate` method.
//
// `source` needs to be a `Response` object (or promise thereof) e.g. created
// via the `fetch()` JS API.
export async function compileStreaming(source) {
  const builtins = {builtins: ['js-string'], importedStringConstants: ''};
  return new CompiledApp(
      await _compileStreaming(source, builtins), builtins);
}

// Compiles a dart2wasm-generated wasm module from `bytes` which is then
// instantiable via the `instantiate` method.
export async function compile(bytes) {
  const builtins = {builtins: ['js-string'], importedStringConstants: ''};
  return new CompiledApp(await WebAssembly.compile(bytes, builtins), builtins);
}

let _isCompileStreamingSupported;
async function _compileStreaming(source, builtins) {
  _isCompileStreamingSupported ??= WebAssembly.compileStreaming(
    new Response(
      new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,2,23,1,14,119,97,115,109,58,106,115,45,115,116,114,105,110,103,4,99,97,115,116,0,0]),
      {headers: {'Content-Type': 'application/wasm'}},
    ),
    builtins,
  ).then(() => false, (e) => e instanceof WebAssembly.CompileError);
  if (await _isCompileStreamingSupported) {
    return WebAssembly.compileStreaming(source, builtins);
  }
  return WebAssembly.compile(await (await source).arrayBuffer(), builtins);
}

class CompiledApp {
  constructor(module, builtins) {
    this.module = module;
    this.builtins = builtins;
  }

  // The second argument is an options object containing:
  // `loadDeferredModules` is a JS function that takes an array of module names
  //   matching wasm files produced by the dart2wasm compiler. It also takes a
  //   callback that should be invoked for each loaded module with 2 arguments:
  //   (1) the module name, (2) the loaded module in a format supported by
  //   `WebAssembly.compile` or `WebAssembly.compileStreaming`. The callback
  //   returns a Promise that resolves when the module is instantiated.
  //   loadDeferredModules should return a Promise that resolves when all the
  //   modules have been loaded and the callback promises have resolved.
  // `loadDeferredId` is a JS function that takes load ID produced by the
  //   compiler when the `use-load-ids` option is passed. Each load ID maps to
  //   one or more wasm files as specified in the emitted JSON file. It also
  //   takes a callback that should be invoked for each loaded module with 2
  //   arguments: (1) the module name, (2) the loaded module in a format
  //   supported by `WebAssembly.compile` or `WebAssembly.compileStreaming`.
  //   The callback returns a Promise that resolves when the module is
  //   instantiated.
  //   loadDeferredId should return a Promise that resolves when all the
  //   modules have been loaded and the callback promises have resolved.
  async instantiate(additionalImports, {loadDeferredModules, loadDeferredId} = {}) {
    let dartInstance;

    // Prints to the console
    function printToConsole(value) {
      if (typeof dartPrint == "function") {
        dartPrint(value);
        return;
      }
      if (typeof console == "object" && typeof console.log != "undefined") {
        console.log(value);
        return;
      }
      if (typeof print == "function") {
        print(value);
        return;
      }

      throw "Unable to print message: " + value;
    }

    // A special symbol attached to functions that wrap Dart functions.
    const jsWrappedDartFunctionSymbol = Symbol("JSWrappedDartFunction");

    function finalizeWrapper(dartFunction, wrapped) {
      wrapped.dartFunction = dartFunction;
      wrapped[jsWrappedDartFunctionSymbol] = true;
      return wrapped;
    }

    // Imports
    const dart2wasm = {
            AB: x0 => new Int16Array(x0),
      AC: (o, start, length) => new Uint8ClampedArray(o.buffer, o.byteOffset + start, length),
      AD: (x0,x1,x2) => x0.addEventListener(x1,x2),
      AE: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      AF: x0 => x0.touches,
      AG: x0 => x0.hash,
      AH: (x0,x1,x2,x3) => x0.initEvent(x1,x2,x3),
      AI: (o, offsetInBytes, lengthInBytes) => {
        var dst = new ArrayBuffer(lengthInBytes);
        new Uint8Array(dst).set(new Uint8Array(o, offsetInBytes, lengthInBytes));
        return new DataView(dst);
      },
      AJ: (x0,x1,x2,x3,x4) => x0.clearColor(x1,x2,x3,x4),
      AK: (x0,x1,x2,x3) => x0.texParameteri(x1,x2,x3),
      AL: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_linear_gradient_func(x1,x2,x3,x4),
      AM: (x0,x1) => { x0.disabled = x1 },
      B: s => printToConsole(s),
      BB: x0 => new Uint16Array(x0),
      BC: (o, start, length) => new Uint8Array(o.buffer, o.byteOffset + start, length),
      BD: (x0,x1,x2) => x0.setAttribute(x1,x2),
      BE: (p, s, f) => p.then(s, (e) => f(e, e === undefined)),
      BF: x0 => x0.pressure,
      BG: x0 => x0.state,
      BH: x0 => x0.readText(),
      BI: (a, s, e) => a.slice(s, e),
      BJ: (x0,x1) => x0.clear(x1),
      BK: (x0,x1,x2,x3) => x0.bindBufferBase(x1,x2,x3),
      BL: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_radial_gradient_func(x1,x2,x3,x4),
      BM: x0 => x0.debugSkipFontRetryDelay,
      C: Function.prototype.call.bind(Number.prototype.toString),
      CB: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmI16ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      CC: (o, start, length) => new Int8Array(o.buffer, o.byteOffset + start, length),
      CD: (x0,x1) => x0.closest(x1),
      CE: (o, i) => o[i],
      CF: x0 => x0.tiltY,
      CG: (x0,x1) => x0.go(x1),
      CH: x0 => x0.clipboard,
      CI: (x0,x1) => x0.activeTexture(x1),
      CJ: (x0,x1,x2) => x0.bindBuffer(x1,x2),
      CK: x0 => x0.createProgram(),
      CL: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_sweep_gradient_func(x1,x2,x3,x4),
      CM: (x0,x1,x2) => x0.set(x1,x2),
      D: Function.prototype.call.bind(BigInt.prototype.toString),
      DB: x0 => new Int32Array(x0),
      DC: (x0,x1) => x0.querySelector(x1),
      DD: (ms, c) =>
      setTimeout(() => dartInstance.exports.$invokeCallback(c),ms),
      DE: o => o.length,
      DF: x0 => x0.tiltX,
      DG: (x0,x1) => x0.querySelectorAll(x1),
      DH: (x0,x1) => x0.writeText(x1),
      DI: (x0,x1,x2) => x0.bindTexture(x1,x2),
      DJ: (x0,x1,x2,x3) => x0.bufferSubData(x1,x2,x3),
      DK: (x0,x1) => x0.deleteShader(x1),
      DL: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_group_func(x1,x2,x3,x4),
      DM: x0 => x0.fontFallbackBaseUrl,
      E: (exn) => {
        let stackString = exn.toString();
        let frames = stackString.split('\n');
        let drop = 4;
        if (frames[0].startsWith('Error')) {
            drop += 1;
        }
        return frames.slice(drop).join('\n');
      },
      EB: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmI32ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      EC: (x0,x1) => x0.item(x1),
      ED: (handle) => clearTimeout(handle),
      EE: o => {
        if (o === undefined) return 1;
        var type = typeof o;
        if (type === 'boolean') return 2;
        if (type === 'number') return 3;
        if (type === 'string') return 4;
        if (o instanceof Array) return 5;
        if (ArrayBuffer.isView(o)) {
          if (o instanceof Int8Array) return 6;
          if (o instanceof Uint8Array) return 7;
          if (o instanceof Uint8ClampedArray) return 8;
          if (o instanceof Int16Array) return 9;
          if (o instanceof Uint16Array) return 10;
          if (o instanceof Int32Array) return 11;
          if (o instanceof Uint32Array) return 12;
          if (o instanceof Float32Array) return 13;
          if (o instanceof Float64Array) return 14;
          if (o instanceof DataView) return 15;
        }
        if (o instanceof ArrayBuffer) return 16;
        // Feature check for `SharedArrayBuffer` before doing a type-check.
        if (globalThis.SharedArrayBuffer !== undefined &&
            o instanceof SharedArrayBuffer) {
            return 17;
        }
        if (o instanceof Promise) return 18;
        return 19;
      },
      EF: x0 => x0.pointerType,
      EG: (x0,x1) => x0.requestAnimationFrame(x1),
      EH: x0 => x0.unlock(),
      EI: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.texImage2D(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      EJ: (x0,x1) => x0.disable(x1),
      EK: (x0,x1,x2) => x0.attachShader(x1,x2),
      EL: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_group_func(x1,x2,x3,x4),
      EM: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.drawImage(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      F: () => new Error().stack,
      FB: x0 => new Uint32Array(x0),
      FC: x0 => x0.length,
      FD: x0 => x0.maxTouchPoints,
      FE: x0 => x0.language,
      FF: x0 => x0.pointerId,
      FG: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      FH: (x0,x1) => x0.lock(x1),
      FI: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.texSubImage2D(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      FJ: (x0,x1) => x0.enable(x1),
      FK: (x0,x1,x2,x3) => x0.bindAttribLocation(x1,x2,x3),
      FL: (x0,x1) => x0.hb_color_line_get_extend(x1),
      FM: (x0,x1) => x0.getContext(x1),
      G: s => JSON.stringify(s),
      GB: x0 => new Float32Array(x0),
      GC: (x0,x1) => x0.querySelectorAll(x1),
      GD: x0 => x0.platform,
      GE: (x0,x1,x2,x3) => x0.register(x1,x2,x3),
      GF: x0 => x0.getCoalescedEvents(),
      GG: x0 => x0.now(),
      GH: x0 => x0.orientation,
      GI: x0 => x0.isContextLost(),
      GJ: (x0,x1,x2,x3,x4) => x0.blendFuncSeparate(x1,x2,x3,x4),
      GK: (x0,x1) => x0.linkProgram(x1),
      GL: (x0,x1,x2,x3,x4) => x0.hb_color_line_get_color_stops(x1,x2,x3,x4),
      GM: (x0,x1) => { x0.height = x1 },
      H: Function.prototype.call.bind(Number.prototype.toString),
      HB: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmF32ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      HC: (x0,x1) => x0.getAttribute(x1),
      HD: s => new Date(s * 1000).getTimezoneOffset() * 60,
      HE: () => globalThis.window.FinalizationRegistry,
      HF: s => s.trimLeft(),
      HG: x0 => x0.performance,
      HH: (x0,x1) => x0.querySelector(x1),
      HI: (x0,x1) => x0.deleteVertexArray(x1),
      HJ: (x0,x1) => x0.useProgram(x1),
      HK: (x0,x1,x2) => x0.getProgramParameter(x1,x2),
      HL: x0 => new WebAssembly.Module(x0),
      HM: (x0,x1) => { x0.width = x1 },
      I: Function.prototype.call.bind(String.prototype.indexOf),
      IB: x0 => new Float64Array(x0),
      IC: x0 => x0.remove(),
      ID: Date.now,
      IE: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      IF: s => s.toUpperCase(),
      IG: (d, digits) => d.toFixed(digits),
      IH: (x0,x1) => { x0.title = x1 },
      II: (x0,x1) => x0.deleteBuffer(x1),
      IJ: (x0,x1) => x0.bindVertexArray(x1),
      IK: (x0,x1) => x0.getProgramInfoLog(x1),
      IL: (x0,x1) => new WebAssembly.Instance(x0,x1),
      IM: (x0,x1) => x0.transferFromImageBitmap(x1),
      J: (s, p, i) => s.lastIndexOf(p, i),
      JB: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmF64ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      JC: (x0,x1) => x0.appendChild(x1),
      JD: (x0,x1) => x0.contains(x1),
      JE: x0 => new window.FinalizationRegistry(x0),
      JF: (x0,x1) => x0.test(x1),
      JG: x0 => x0.maxHeight,
      JH: (x0,x1) => x0.vibrate(x1),
      JI: x0 => x0.clearMarks(),
      JJ: (x0,x1,x2,x3,x4) => x0.drawElements(x1,x2,x3,x4),
      JK: (x0,x1,x2) => x0.getUniformBlockIndex(x1,x2),
      JL: (x0,x1) => x0.grow(x1),
      JM: x0 => x0.rasterEndMilliseconds,
      K: (exn) => {
        if (exn instanceof Error) {
          return exn.stack;
        } else {
          return null;
        }
      },
      KB: x0 => new ArrayBuffer(x0),
      KC: (x0,x1) => x0.append(x1),
      KD: (decoder, codeUnits) => decoder.decode(codeUnits),
      KE: (x0,x1) => x0.unregister(x1),
      KF: (x0,x1) => x0[x1],
      KG: x0 => x0.maxWidth,
      KH: x0 => x0.arrayBuffer(),
      KI: x0 => x0.clearMeasures(),
      KJ: (x0,x1,x2,x3) => x0.bufferData(x1,x2,x3),
      KK: (x0,x1,x2,x3) => x0.uniformBlockBinding(x1,x2,x3),
      KL: (x0,x1,x2) => x0.set(x1,x2),
      KM: x0 => x0.rasterStartMilliseconds,
      L: o => o === undefined,
      LB: (x0,x1,x2) => new Uint8Array(x0,x1,x2),
      LC: (x0,x1,x2,x3) => x0.setProperty(x1,x2,x3),
      LD: () => new TextDecoder("utf-8", {fatal: true}),
      LE: x0 => x0.preventDefault(),
      LF: x0 => x0.length,
      LG: x0 => x0.minHeight,
      LH: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof ArrayBuffer) return 1;
        if (globalThis.SharedArrayBuffer !== undefined &&
            o instanceof SharedArrayBuffer) {
          return 2;
        }
        return 3;
      },
      LI: (x0,x1) => x0.parse(x1),
      LJ: (x0,x1,x2,x3) => x0.stencilFunc(x1,x2,x3),
      LK: (x0,x1) => x0.createShader(x1),
      LL: x0 => x0.__indirect_function_table,
      LM: x0 => x0.imageBitmaps,
      M: o => String(o),
      MB: (x0,x1,x2) => new DataView(x0,x1,x2),
      MC: x0 => x0.style,
      MD: () => new TextDecoder("utf-8", {fatal: false}),
      ME: x0 => x0.parent,
      MF: (x0,x1) => x0.exec(x1),
      MG: x0 => x0.minWidth,
      MH: x0 => x0.status,
      MI: (x0,x1,x2) => x0.mark(x1,x2),
      MJ: (x0,x1,x2,x3) => x0.stencilOp(x1,x2,x3),
      MK: (x0,x1,x2) => x0.shaderSource(x1,x2),
      ML: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5) }),
      MM: x0 => x0.canvasKitMaximumSurfaces,
      N: (c) =>
      queueMicrotask(() => dartInstance.exports.$invokeCallback(c)),
      NB: (o, p) => o[p],
      NC: x0 => x0.debugShowSemanticsNodes,
      ND: (a, i, v) => a[i] = v,
      NE: x0 => x0.timeStamp,
      NF: x0 => x0.index,
      NG: (x0,x1) => x0.removeProperty(x1),
      NH: (x0,x1) => x0.fetch(x1),
      NI: (x0,x1,x2,x3) => x0.measure(x1,x2,x3),
      NJ: x0 => x0.createVertexArray(),
      NK: (x0,x1) => x0.compileShader(x1),
      NL: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5) }),
      NM: x0 => x0.hostElement,
      O: (x0,x1) => x0.didCreateEngineInitializer(x1),
      OB: (o) => new DataView(o.buffer, o.byteOffset, o.byteLength),
      OC: o => o,
      OD: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmI8ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      OE: (x0,x1) => x0.hasAttribute(x1),
      OF: x0 => x0.flags,
      OG: (x0,x1) => x0.add(x1),
      OH: x0 => x0.content,
      OI: (o) => {
        const typeofValue = typeof o;
        return (typeofValue === 'object') ||
            typeofValue === 'function';
      },
      OJ: x0 => x0.createBuffer(),
      OK: (x0,x1,x2) => x0.getShaderParameter(x1,x2),
      OL: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7) }),
      OM: x0 => x0.location,
      P: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      PB: Function.prototype.call.bind(Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength').get),
      PC: o => {
        if (o === undefined || o === null) return 0;
        if (typeof o === 'boolean') return 1;
        return 2;
      },
      PD: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmI16ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      PE: x0 => x0.type,
      PF: (a, s) => a.join(s),
      PG: x0 => x0.data,
      PH: x0 => x0.document,
      PI: () => globalThis.JSON,
      PJ: (x0,x1) => x0.enableVertexAttribArray(x1),
      PK: (x0,x1) => x0.getShaderInfoLog(x1),
      PL: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      PM: (x0,x1) => x0.getModifierState(x1),
      Q: (wasmFunction,f) => finalizeWrapper(f, function() { return wasmFunction(f,arguments.length) }),
      QB: o => o.byteOffset,
      QC: (x0,x1) => x0.warn(x1),
      QD: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmI32ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      QE: (x0,x1) => x0.getModifierState(x1),
      QF: (x0,x1) => x0.error(x1),
      QG: (x0,x1) => x0.removeAttribute(x1),
      QH: () => typeof dartUseDateNowForTicks !== "undefined",
      QI: x0 => x0.clearMarks,
      QJ: (x0,x1,x2,x3,x4,x5,x6) => x0.vertexAttribPointer(x1,x2,x3,x4,x5,x6),
      QK: x0 => x0.preventDefault(),
      QL: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3) { return wasmFunction(f,arguments.length,x0,x1,x2,x3) }),
      QM: x0 => x0.metaKey,
      R: (x0,x1) => ({initializeEngine: x0,autoStart: x1}),
      RB: o => o.buffer,
      RC: x0 => x0.console,
      RD: (s) => +s,
      RE: x0 => x0.buttons,
      RF: () => globalThis.console,
      RG: (x0,x1) => { x0.value = x1 },
      RH: () => Date.now(),
      RI: x0 => x0.clearMeasures,
      RJ: x0 => x0.createQuery(),
      RK: x0 => x0.pop(),
      RL: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_move_to_func(x1,x2,x3,x4),
      RM: x0 => x0.altKey,
      S: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      SB: Function.prototype.call.bind(DataView.prototype.getUint8),
      SC: () => globalThis.window,
      SD: s => {
        if (!/^\s*[+-]?(?:Infinity|NaN|(?:\.\d+|\d+(?:\.\d*)?)(?:[eE][+-]?\d+)?)\s*$/.test(s)) {
          return NaN;
        }
        return parseFloat(s);
      },
      SE: x0 => x0.ctrlKey,
      SF: s => s.trimRight(),
      SG: (x0,x1) => { x0.value = x1 },
      SH: () => 1000 * performance.now(),
      SI: x0 => x0.mark,
      SJ: (x0,x1,x2) => x0.beginQuery(x1,x2),
      SK: (x0,x1,x2,x3,x4,x5) => x0.hb_blob_create(x1,x2,x3,x4,x5),
      SL: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_line_to_func(x1,x2,x3,x4),
      SM: x0 => x0.ctrlKey,
      T: x0 => new Promise(x0),
      TB: (b, o) => new DataView(b, o),
      TC: (o, c) => o instanceof c,
      TD: s => s.trim(),
      TE: x0 => x0.getBoundingClientRect(),
      TF: x0 => x0.blur(),
      TG: x0 => x0.value,
      TH: x0 => new Uint8Array(x0),
      TI: x0 => x0.measure,
      TJ: (x0,x1,x2) => x0.getQueryParameter(x1,x2),
      TK: (x0,x1,x2) => x0.hb_face_create(x1,x2),
      TL: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_quadratic_to_func(x1,x2,x3,x4),
      TM: x0 => x0.isComposing,
      U: (x0,x1,x2) => x0.call(x1,x2),
      UB: (b, o, l) => new DataView(b, o, l),
      UC: (string, token) => string.split(token),
      UD: x0 => x0.classList,
      UE: x0 => x0.y,
      UF: x0 => x0.button,
      UG: x0 => x0.selectionDirection,
      UH: (x0,x1,x2) => x0.slice(x1,x2),
      UI: () => globalThis.performance,
      UJ: (x0,x1) => x0.getParameter(x1),
      UK: (x0,x1) => x0.hb_face_get_upem(x1),
      UL: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_cubic_to_func(x1,x2,x3,x4),
      UM: x0 => x0.code,
      V: (constructor, args) => {
        const factoryFunction = constructor.bind.apply(
            constructor, [null, ...args]);
        return new factoryFunction();
      },
      VB: Function.prototype.call.bind(DataView.prototype.getFloat64),
      VC: o => o instanceof Array,
      VD: x0 => x0.relatedTarget,
      VE: x0 => x0.x,
      VF: (x0,x1) => x0.prepend(x1),
      VG: x0 => x0.selectionStart,
      VH: (x0,x1) => x0.decode(x1),
      VI: (x0,x1,x2,x3,x4) => x0.hb_font_draw_glyph(x1,x2,x3,x4),
      VJ: (o, t) => typeof o === t,
      VK: (x0,x1) => x0.hb_ot_color_has_paint(x1),
      VL: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_close_path_func(x1,x2,x3,x4),
      VM: x0 => x0.repeat,
      W: x0 => new Array(x0),
      WB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Float64Array) return 1;
        return 2;
      },
      WC: (a, i) => a[i],
      WD: x0 => x0.hasFocus(),
      WE: x0 => x0.top,
      WF: x0 => x0.parentElement,
      WG: x0 => x0.selectionEnd,
      WH: (x0,x1) => x0.adoptText(x1),
      WI: (x0,x1,x2) => x0.hb_ot_color_glyph_reference_png(x1,x2),
      WJ: (x0,x1,x2,x3,x4,x5,x6) => x0.hb_ot_layout_get_ligature_carets(x1,x2,x3,x4,x5,x6),
      WK: (x0,x1) => x0.hb_ot_color_has_layers(x1),
      WL: x0 => x0.exports,
      WM: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      X: o => [o],
      XB: Function.prototype.call.bind(DataView.prototype.setFloat64),
      XC: a => a.length,
      XD: x0 => x0.shiftKey,
      XE: x0 => x0.left,
      XF: x0 => x0.innerHeight,
      XG: x0 => x0.value,
      XH: x0 => x0.first(),
      XI: (x0,x1) => x0.malloc(x1),
      XJ: (x0,x1) => x0.hb_buffer_clear_contents(x1),
      XK: (x0,x1) => x0.hb_ot_color_has_png(x1),
      XL: x0 => x0.instance,
      XM: x0 => x0.extraAssets,
      Y: (o0, o1) => [o0, o1],
      YB: (t, s) => t.set(s),
      YC: x0 => x0.userAgent,
      YD: x0 => x0.body,
      YE: x0 => x0.scrollTop,
      YF: x0 => x0.innerWidth,
      YG: x0 => x0.selectionDirection,
      YH: x0 => x0.next(),
      YI: (x0,x1,x2) => x0.hb_blob_get_data(x1,x2),
      YJ: (x0,x1,x2) => x0.hb_buffer_set_cluster_level(x1,x2),
      YK: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      YL: (x0,x1) => x0.grow(x1),
      YM: x0 => x0.fontManifest,
      Z: (o0, o1, o2) => [o0, o1, o2],
      ZB: Function.prototype.call.bind(DataView.prototype.setFloat32),
      ZC: x0 => x0.navigator,
      ZD: x0 => x0.visibilityState,
      ZE: x0 => x0.offsetTop,
      ZF: x0 => x0.height,
      ZG: x0 => x0.selectionStart,
      ZH: x0 => x0.current(),
      ZI: (x0,x1,x2,x3) => x0.hb_font_get_glyph_extents(x1,x2,x3),
      ZJ: (x0,x1,x2,x3,x4,x5) => x0.hb_buffer_add_utf8(x1,x2,x3,x4,x5),
      ZK: (wasmFunction,f) => finalizeWrapper(f, function() { return wasmFunction(f,arguments.length) }),
      ZL: (o, p, v) => o[p] = v,
      ZM: x0 => x0.assetManifest,
      a: (o0, o1, o2, o3) => [o0, o1, o2, o3],
      aB: Function.prototype.call.bind(DataView.prototype.getFloat32),
      aC: Function.prototype.call.bind(String.prototype.toLowerCase),
      aD: (x0,x1,x2) => x0.removeEventListener(x1,x2),
      aE: x0 => x0.scrollLeft,
      aF: x0 => x0.width,
      aG: x0 => x0.selectionEnd,
      aH: (x0,x1) => new Intl.v8BreakIterator(x0,x1),
      aI: (x0,x1) => x0.free(x1),
      aJ: (x0,x1,x2) => x0.hb_buffer_set_direction(x1,x2),
      aK: (wasmFunction,f) => finalizeWrapper(f, function() { return wasmFunction(f,arguments.length) }),
      aL: () => new AbortController(),
      aM: x0 => x0.buildConfig,
      b: (x0,x1,x2) => { x0[x1] = x2 },
      bB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Float32Array) return 1;
        return 2;
      },
      bC: Object.is,
      bD: (a, l) => a.length = l,
      bE: x0 => x0.offsetLeft,
      bF: x0 => x0.clientHeight,
      bG: (x0,x1) => { x0.name = x1 },
      bH: x0 => x0.v8BreakIterator,
      bI: (x0,x1) => x0.hb_blob_destroy(x1),
      bJ: (x0,x1) => x0.hb_buffer_guess_segment_properties(x1),
      bK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      bL: x0 => ({signal: x0}),
      bM: x0 => x0.length,
      c: o => o,
      cB: Function.prototype.call.bind(DataView.prototype.getUint32),
      cC: x0 => x0.vendor,
      cD: x0 => x0.disconnect(),
      cE: x0 => x0.offsetParent,
      cF: x0 => x0.clientWidth,
      cG: (x0,x1) => { x0.placeholder = x1 },
      cH: () => globalThis.Intl,
      cI: x0 => x0.buffer,
      cJ: (x0,x1,x2,x3,x4) => x0.hb_shape(x1,x2,x3,x4),
      cK: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      cL: (x0,x1,x2) => x0.fetch(x1,x2),
      cM: x0 => x0.getReader(),
      d: (o, p) => o[p],
      dB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Uint32Array) return 1;
        return 2;
      },
      dC: (x0,x1) => x0.createTextNode(x1),
      dD: x0 => new Intl.Locale(x0),
      dE: x0 => x0.offsetY,
      dF: x0 => x0.isConnected,
      dG: (x0,x1) => { x0.autocomplete = x1 },
      dH: (x0,x1) => x0.segment(x1),
      dI: x0 => x0.memory,
      dJ: (x0,x1) => x0.hb_buffer_get_length(x1),
      dK: (x0,x1) => globalThis.WebAssembly.instantiate(x0,x1),
      dL: x0 => x0.arrayBuffer(),
      dM: x0 => x0.value,
      e: () => globalThis,
      eB: Function.prototype.call.bind(DataView.prototype.getInt32),
      eC: (x0,x1) => { x0.id = x1 },
      eD: x0 => x0.region,
      eE: x0 => x0.offsetX,
      eF: x0 => x0.head,
      eG: (x0,x1) => { x0.type = x1 },
      eH: x0 => x0.index,
      eI: (x0,x1,x2,x3,x4,x5) => x0.hb_ot_color_glyph_get_layers(x1,x2,x3,x4,x5),
      eJ: (x0,x1,x2) => x0.hb_buffer_get_glyph_infos(x1,x2),
      eK: x0 => x0.__wasm_call_ctors(),
      eL: x0 => x0.status,
      eM: x0 => x0.done,
      f: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      fB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Int32Array) return 1;
        return 2;
      },
      fC: (x0,x1) => { x0.nonce = x1 },
      fD: x0 => x0.script,
      fE: (o, p, r) => o.replace(p, () => r),
      fF: (x0,x1) => { x0.content = x1 },
      fG: (x0,x1) => { x0.name = x1 },
      fH: x0 => x0.next(),
      fI: (x0,x1,x2,x3,x4,x5) => x0.hb_ot_color_palette_get_colors(x1,x2,x3,x4,x5),
      fJ: (x0,x1,x2) => x0.hb_buffer_get_glyph_positions(x1,x2),
      fK: x0 => x0.hb_draw_funcs_create(),
      fL: x0 => x0.abort(),
      fM: x0 => x0.read(),
      g: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      gB: o => o instanceof Uint16Array,
      gC: x0 => x0.nonce,
      gD: x0 => x0.language,
      gE: (x0,x1) => { x0.lastIndex = x1 },
      gF: (x0,x1) => { x0.name = x1 },
      gG: (x0,x1) => { x0.placeholder = x1 },
      gH: x0 => x0.value,
      gI: (x0,x1,x2,x3,x4,x5,x6) => x0.hb_font_paint_glyph(x1,x2,x3,x4,x5,x6),
      gJ: (x0,x1,x2,x3,x4) => x0.hb_font_get_variation_glyph(x1,x2,x3,x4),
      gK: x0 => x0.hb_paint_funcs_create(),
      gL: x0 => x0.ok,
      gM: x0 => x0.body,
      h: (x0,x1) => ({addView: x0,removeView: x1}),
      hB: Function.prototype.call.bind(DataView.prototype.getUint16),
      hC: () => globalThis.window.flutterConfiguration,
      hD: x0 => x0.languages,
      hE: (s, m) => {
        try {
          return new RegExp(s, m);
        } catch (e) {
          return String(e);
        }
      },
      hF: (x0,x1) => x0.removeChild(x1),
      hG: (x0,x1) => { x0.scrollTop = x1 },
      hH: x0 => x0.done,
      hI: (a, l) => a.length = l,
      hJ: (x0,x1,x2,x3) => x0.hb_font_get_nominal_glyph(x1,x2,x3),
      hK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8) }),
      hL: x0 => x0.signal,
      hM: (x0,x1) => new OffscreenCanvas(x0,x1),
      i: (l, r) => l === r,
      iB: o => o instanceof Int16Array,
      iC: (x0,x1) => x0.attachShadow(x1),
      iD: (x0,x1) => x0.observe(x1),
      iE: o => o instanceof RegExp,
      iF: x0 => x0.firstChild,
      iG: (x0,x1,x2) => x0.setSelectionRange(x1,x2),
      iH: (o, m, a) => o[m].apply(o, a),
      iI: (x0,x1,x2) => x0.hb_ot_color_glyph_has_paint(x1,x2),
      iJ: (x0,x1) => x0.hb_face_destroy(x1),
      iK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      iL: () => globalThis.window,
      iM: x0 => x0.assetBase,
      j: x0 => x0.random(),
      jB: Function.prototype.call.bind(DataView.prototype.getInt16),
      jC: (x0,x1) => x0.createElement(x1),
      jD: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      jE: x0 => x0.dotAll,
      jF: x0 => x0.viewConstraints,
      jG: (x0,x1,x2) => x0.setSelectionRange(x1,x2),
      jH: x0 => x0.iterator,
      jI: (x0,x1) => x0.hb_blob_get_length(x1),
      jJ: (x0,x1) => x0.hb_font_create(x1),
      jK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      jL: (x0,x1) => new URL(x0,x1),
      jM: x0 => x0.loader,
      k: o => o,
      kB: o => o instanceof Uint8ClampedArray,
      kC: x0 => x0.scale,
      kD: x0 => new ResizeObserver(x0),
      kE: x0 => x0.unicode,
      kF: x0 => x0.hostElement,
      kG: s => {
        if (/[[\]{}()*+?.\\^$|]/.test(s)) {
            s = s.replace(/[[\]{}()*+?.\\^$|]/g, '\\$&');
        }
        return s;
      },
      kH: () => globalThis.Symbol,
      kI: (x0,x1,x2) => x0.removeEventListener(x1,x2),
      kJ: (x0,x1,x2,x3) => x0.hb_font_set_scale(x1,x2,x3),
      kK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      kL: x0 => x0.href,
      kM: () => globalThis._flutter,
      l: o => {
        if (o === undefined || o === null) return 0;
        if (typeof o === 'number') return 1;
        return 2;
      },
      lB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Uint8Array) return 1;
        return 2;
      },
      lC: x0 => x0.visualViewport,
      lD: (x0,x1) => x0.getPropertyValue(x1),
      lE: x0 => x0.ignoreCase,
      lF: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      lG: x0 => x0.keyCode,
      lH: (x0,x1) => new Intl.Segmenter(x0,x1),
      lI: (x0,x1) => x0.getExtension(x1),
      lJ: (x0,x1,x2,x3) => x0.hb_font_set_variations(x1,x2,x3),
      lK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6) }),
      lL: x0 => x0.pathname,
      m: () => globalThis.Math,
      mB: Function.prototype.call.bind(DataView.prototype.setInt32),
      mC: x0 => x0.devicePixelRatio,
      mD: x0 => globalThis.parseFloat(x0),
      mE: x0 => x0.multiline,
      mF: x0 => ({runApp: x0}),
      mG: (x0,x1) => x0.scrollIntoView(x1),
      mH: x0 => x0.Segmenter,
      mI: x0 => x0.loseContext(),
      mJ: (x0,x1,x2) => x0.hb_font_get_h_extents(x1,x2),
      mK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      mL: x0 => x0.origin,
      n: (x0,x1,x2,x3) => x0.addEventListener(x1,x2,x3),
      nB: Function.prototype.call.bind(DataView.prototype.setUint32),
      nC: x0 => x0.height,
      nD: (x0,x1) => x0.getComputedStyle(x1),
      nE: (o, p, r) => o.replaceAll(p, () => r),
      nF: o => o.byteLength,
      nG: x0 => x0.multiViewEnabled,
      nH: x0 => x0.buffer,
      nI: (x0,x1) => { x0.height = x1 },
      nJ: (x0,x1) => x0.hb_font_destroy(x1),
      nK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      nL: x0 => x0.href,
      o: b => !!b,
      oB: Function.prototype.call.bind(DataView.prototype.setInt16),
      oC: x0 => x0.width,
      oD: x0 => x0.documentElement,
      oE: x0 => x0.deltaMode,
      oF: Function.prototype.call.bind(DataView.prototype.setBigInt64),
      oG: (x0,x1) => x0.replaceWith(x1),
      oH: x0 => x0.wasmMemory,
      oI: (x0,x1) => { x0.width = x1 },
      oJ: x0 => x0.hb_buffer_create(),
      oK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      oL: x0 => x0.location,
      p: () => globalThis.document,
      pB: Function.prototype.call.bind(DataView.prototype.setUint16),
      pC: x0 => x0.screen,
      pD: x0 => x0.computedStyleMap(),
      pE: x0 => x0.deltaY,
      pF: (o, start, length) => new BigInt64Array(o.buffer, o.byteOffset + start, length),
      pG: (x0,x1) => { x0.className = x1 },
      pH: () => globalThis.window._flutter_skwasmInstance,
      pI: (x0,x1) => x0.deleteQuery(x1),
      pJ: (x0,x1) => x0.hb_buffer_destroy(x1),
      pK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      pL: (x0,x1,x2) => x0.insertBefore(x1,x2),
      q: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      qB: Function.prototype.call.bind(DataView.prototype.setUint8),
      qC: (string, times) => string.repeat(times),
      qD: (x0,x1) => x0.get(x1),
      qE: x0 => x0.deltaX,
      qF: Function.prototype.call.bind(DataView.prototype.getBigInt64),
      qG: (x0,x1) => { x0.tabIndex = x1 },
      qH: () => new TextDecoder(),
      qI: (x0,x1) => x0.deleteTexture(x1),
      qJ: (x0,x1) => new OffscreenCanvas(x0,x1),
      qK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7) }),
      qL: x0 => x0.id,
      r: (x0,x1) => x0.focus(x1),
      rB: Function.prototype.call.bind(DataView.prototype.setInt8),
      rC: o => {
        if (o === null || o === undefined) return 0;
        if (typeof(o) === 'string') return 1;
        return 2;
      },
      rD: (o, p) => p in o,
      rE: x0 => x0.wheelDeltaY,
      rF: (x0,x1,x2,x3) => x0.pushState(x1,x2,x3),
      rG: (x0,x1) => { x0.action = x1 },
      rH: (map, o, v) => map.set(o, v),
      rI: (x0,x1) => x0.deleteProgram(x1),
      rJ: (x0,x1,x2,x3,x4,x5,x6) => ({alpha: x0,depth: x1,stencil: x2,antialias: x3,premultipliedAlpha: x4,preserveDrawingBuffer: x5,powerPreference: x6}),
      rK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      rL: x0 => x0.offsetHeight,
      s: () => ({}),
      sB: Function.prototype.call.bind(DataView.prototype.getInt8),
      sC: x0 => x0.tabIndex,
      sD: (x0,x1) => { x0.textContent = x1 },
      sE: x0 => x0.wheelDeltaX,
      sF: x0 => x0.history,
      sG: (x0,x1) => { x0.method = x1 },
      sH: (map, o) => map.get(o),
      sI: x0 => x0.transferToImageBitmap(),
      sJ: (x0,x1,x2) => x0.getContext(x1,x2),
      sK: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3) { return wasmFunction(f,arguments.length,x0,x1,x2,x3) }),
      sL: x0 => x0.offsetWidth,
      t: (o, p, v) => o[p] = v,
      tB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Int8Array) return 1;
        return 2;
      },
      tC: (x0,x1) => x0.contains(x1),
      tD: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      tE: x0 => x0.bottom,
      tF: x0 => x0.search,
      tG: (x0,x1) => { x0.noValidate = x1 },
      tH: () => new WeakMap(),
      tI: x0 => x0.close(),
      tJ: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      tK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_transform_func(x1,x2,x3,x4),
      tL: x0 => x0.stopPropagation(),
      u: () => [],
      uB: (o, start, length) => new Float64Array(o.buffer, o.byteOffset + start, length),
      uC: x0 => x0.activeElement,
      uD: x0 => x0.matches,
      uE: x0 => x0.right,
      uF: x0 => x0.location,
      uG: x0 => x0.click(),
      uH: x0 => new WeakRef(x0),
      uI: x0 => x0.height,
      uJ: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      uK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_transform_func(x1,x2,x3,x4),
      uL: x0 => x0.disabled,
      v: (a, i) => a.push(i),
      vB: (o, start, length) => new Float32Array(o.buffer, o.byteOffset + start, length),
      vC: x0 => x0.parentNode,
      vD: (x0,x1) => x0.matchMedia(x1),
      vE: x0 => x0.clientY,
      vF: x0 => x0.pathname,
      vG: (x0,x1) => x0.getElementsByClassName(x1),
      vH: x0 => x0.deref(),
      vI: x0 => x0.width,
      vJ: (x0,x1,x2) => x0.addEventListener(x1,x2),
      vK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_color_glyph_func(x1,x2,x3,x4),
      vL: (x0,x1) => { x0.min = x1 },
      w: x0 => new Int8Array(x0),
      wB: (o, start, length) => new Uint32Array(o.buffer, o.byteOffset + start, length),
      wC: x0 => x0.tagName,
      wD: x0 => x0.matches,
      wE: x0 => x0.clientX,
      wF: (x0,x1,x2,x3) => x0.replaceState(x1,x2,x3),
      wG: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmF32ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      wH: () => globalThis.WeakRef,
      wI: (x0,x1) => x0.endQuery(x1),
      wJ: (x0,x1,x2) => x0.pixelStorei(x1,x2),
      wK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_clip_glyph_func(x1,x2,x3,x4),
      wL: (x0,x1) => { x0.max = x1 },
      x: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmI8ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      xB: (o, start, length) => new Int32Array(o.buffer, o.byteOffset + start, length),
      xC: x0 => x0.target,
      xD: o => typeof o === 'function' && o[jsWrappedDartFunctionSymbol] === true,
      xE: x0 => x0.changedTouches,
      xF: o => {
        const proto = Object.getPrototypeOf(o);
        return proto === Object.prototype || proto === null;
      },
      xG: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmF64ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      xH: x0 => x0.close(),
      xI: (x0,x1,x2,x3,x4) => x0.viewport(x1,x2,x3,x4),
      xJ: (x0,x1,x2) => x0.getUniformLocation(x1,x2),
      xK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_clip_rectangle_func(x1,x2,x3,x4),
      xL: (x0,x1) => { x0.disabled = x1 },
      y: x0 => new Uint8Array(x0),
      yB: (o, start, length) => new Uint16Array(o.buffer, o.byteOffset + start, length),
      yC: x0 => x0.clientY,
      yD: f => f.dartFunction,
      yE: x0 => x0.key,
      yF: o => Object.keys(o),
      yG: (x0,x1) => x0.dispatchEvent(x1),
      yH: (a, i) => a.splice(i, 1),
      yI: (x0,x1) => x0.stencilMask(x1),
      yJ: (x0,x1,x2) => x0.uniform1i(x1,x2),
      yK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_clip_func(x1,x2,x3,x4),
      yL: (x0,x1) => { x0.scrollLeft = x1 },
      z: x0 => new Uint8ClampedArray(x0),
      zB: (o, start, length) => new Int16Array(o.buffer, o.byteOffset + start, length),
      zC: x0 => x0.clientX,
      zD: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      zE: x0 => x0.identifier,
      zF: x0 => x0.state,
      zG: (x0,x1) => x0.createEvent(x1),
      zH: a => a.pop(),
      zI: (x0,x1) => x0.clearStencil(x1),
      zJ: x0 => x0.createTexture(),
      zK: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_color_func(x1,x2,x3,x4),
      zL: (x0,x1) => { x0.spellcheck = x1 },

    };

    const baseImports = {
      _: dart2wasm,
      Math: Math,
      Date: Date,
      Object: Object,
      Array: Array,
      Reflect: Reflect,
      WebAssembly: {
        JSTag: WebAssembly.JSTag,
      },
      "": new Proxy({}, { get(_, prop) { return prop; } }),

    };

    

    dartInstance = await WebAssembly.instantiate(this.module, {
      ...baseImports,
      ...additionalImports,
      
    });

    return new InstantiatedApp(this, dartInstance);
  }
}

class InstantiatedApp {
  constructor(compiledApp, instantiatedModule) {
    this.compiledApp = compiledApp;
    this.instantiatedModule = instantiatedModule;
  }

  // Call the main function with the given arguments.
  invokeMain(...args) {
    this.instantiatedModule.exports.$invokeMain(args);
  }
}
