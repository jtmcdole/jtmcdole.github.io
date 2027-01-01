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
      AF: s => s.toUpperCase(),
      AG: x0 => x0.state,
      AH: x0 => x0.readText(),
      AI: a => a.pop(),
      AJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_clip_func(x1,x2,x3,x4),
      AK: x0 => x0.arrayBuffer(),
      AL: (x0,x1) => x0.deleteTexture(x1),
      AM: (x0,x1) => x0.linkProgram(x1),
      AN: x0 => x0.assetBase,
      B: s => printToConsole(s),
      BB: x0 => new Uint16Array(x0),
      BC: (o, start, length) => new Uint8Array(o.buffer, o.byteOffset + start, length),
      BD: (x0,x1,x2) => x0.setAttribute(x1,x2),
      BE: (p, s, f) => p.then(s, (e) => f(e, e === undefined)),
      BF: (x0,x1) => x0.test(x1),
      BG: (x0,x1) => x0.go(x1),
      BH: x0 => x0.clipboard,
      BI: x0 => x0.close(),
      BJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_color_func(x1,x2,x3,x4),
      BK: x0 => x0.name,
      BL: (x0,x1) => x0.deleteProgram(x1),
      BM: (x0,x1,x2) => x0.getProgramParameter(x1,x2),
      BN: x0 => x0.loader,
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
      CF: (x0,x1) => x0[x1],
      CG: (x0,x1) => x0.querySelectorAll(x1),
      CH: (x0,x1) => x0.writeText(x1),
      CI: x0 => new WeakRef(x0),
      CJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_linear_gradient_func(x1,x2,x3,x4),
      CK: x0 => x0.length,
      CL: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      CM: (x0,x1) => x0.getProgramInfoLog(x1),
      CN: () => globalThis._flutter,
      D: Function.prototype.call.bind(BigInt.prototype.toString),
      DB: x0 => new Int32Array(x0),
      DC: (x0,x1) => x0.querySelector(x1),
      DD: (ms, c) =>
      setTimeout(() => dartInstance.exports.$invokeCallback(c),ms),
      DE: o => o.length,
      DF: x0 => x0.length,
      DG: (x0,x1) => x0.requestAnimationFrame(x1),
      DH: x0 => x0.unlock(),
      DI: x0 => x0.deref(),
      DJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_radial_gradient_func(x1,x2,x3,x4),
      DK: x0 => x0.files,
      DL: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      DM: (x0,x1,x2) => x0.getUniformBlockIndex(x1,x2),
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
      EF: (x0,x1) => x0.exec(x1),
      EG: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      EH: (x0,x1) => x0.lock(x1),
      EI: () => globalThis.WeakRef,
      EJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_sweep_gradient_func(x1,x2,x3,x4),
      EK: (x0,x1) => { x0.accept = x1 },
      EL: x0 => x0.preventDefault(),
      EM: (x0,x1,x2,x3) => x0.uniformBlockBinding(x1,x2,x3),
      F: () => new Error().stack,
      FB: x0 => new Uint32Array(x0),
      FC: x0 => x0.length,
      FD: x0 => x0.maxTouchPoints,
      FE: x0 => x0.language,
      FF: x0 => x0.flags,
      FG: x0 => x0.now(),
      FH: x0 => x0.orientation,
      FI: (o, offsetInBytes, lengthInBytes) => {
        var dst = new ArrayBuffer(lengthInBytes);
        new Uint8Array(dst).set(new Uint8Array(o, offsetInBytes, lengthInBytes));
        return new DataView(dst);
      },
      FJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_group_func(x1,x2,x3,x4),
      FK: (x0,x1) => { x0.type = x1 },
      FL: x0 => x0.files,
      FM: (x0,x1) => x0.createShader(x1),
      G: s => JSON.stringify(s),
      GB: x0 => new Float32Array(x0),
      GC: (x0,x1) => x0.querySelectorAll(x1),
      GD: x0 => x0.platform,
      GE: (x0,x1,x2,x3) => x0.register(x1,x2,x3),
      GF: (s, m) => {
        try {
          return new RegExp(s, m);
        } catch (e) {
          return String(e);
        }
      },
      GG: x0 => x0.performance,
      GH: (x0,x1) => x0.querySelector(x1),
      GI: (a, s, e) => a.slice(s, e),
      GJ: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_group_func(x1,x2,x3,x4),
      GK: () => globalThis.document,
      GL: x0 => x0.dataTransfer,
      GM: (x0,x1,x2) => x0.shaderSource(x1,x2),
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
      HF: o => o instanceof RegExp,
      HG: (d, digits) => d.toFixed(digits),
      HH: (x0,x1) => { x0.title = x1 },
      HI: (x0,x1) => x0.hb_buffer_destroy(x1),
      HJ: (a, l) => a.length = l,
      HK: (x0,x1) => x0.activeTexture(x1),
      HL: x0 => x0.transferToImageBitmap(),
      HM: (x0,x1) => x0.compileShader(x1),
      I: Function.prototype.call.bind(String.prototype.indexOf),
      IB: x0 => new Float64Array(x0),
      IC: x0 => x0.remove(),
      ID: Date.now,
      IE: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      IF: (a, s) => a.join(s),
      IG: x0 => x0.maxHeight,
      IH: (x0,x1) => x0.vibrate(x1),
      II: (x0,x1) => x0.hb_font_destroy(x1),
      IJ: (x0,x1) => x0.hb_color_line_get_extend(x1),
      IK: (x0,x1,x2) => x0.bindTexture(x1,x2),
      IL: x0 => x0.close(),
      IM: (x0,x1,x2) => x0.getShaderParameter(x1,x2),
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
      JF: (x0,x1) => x0.error(x1),
      JG: x0 => x0.maxWidth,
      JH: x0 => x0.arrayBuffer(),
      JI: (x0,x1) => x0.hb_face_destroy(x1),
      JJ: (x0,x1,x2,x3,x4) => x0.hb_color_line_get_color_stops(x1,x2,x3,x4),
      JK: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.texImage2D(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      JL: x0 => x0.height,
      JM: (x0,x1) => x0.getShaderInfoLog(x1),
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
      KF: () => globalThis.console,
      KG: x0 => x0.minHeight,
      KH: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof ArrayBuffer) return 1;
        if (globalThis.SharedArrayBuffer !== undefined &&
            o instanceof SharedArrayBuffer) {
          return 2;
        }
        return 3;
      },
      KI: (x0,x1) => x0.hb_blob_destroy(x1),
      KJ: x0 => new WebAssembly.Module(x0),
      KK: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.texSubImage2D(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      KL: x0 => x0.width,
      KM: (x0,x1,x2) => x0.insertBefore(x1,x2),
      L: o => o === undefined,
      LB: (x0,x1,x2) => new Uint8Array(x0,x1,x2),
      LC: (x0,x1,x2,x3) => x0.setProperty(x1,x2,x3),
      LD: () => new TextDecoder("utf-8", {fatal: true}),
      LE: x0 => x0.preventDefault(),
      LF: s => s.trimRight(),
      LG: x0 => x0.minWidth,
      LH: x0 => x0.status,
      LI: (x0,x1) => x0.free(x1),
      LJ: (x0,x1) => new WebAssembly.Instance(x0,x1),
      LK: x0 => x0.isContextLost(),
      LL: (x0,x1) => x0.endQuery(x1),
      LM: x0 => x0.id,
      M: o => String(o),
      MB: (x0,x1,x2) => new DataView(x0,x1,x2),
      MC: x0 => x0.style,
      MD: () => new TextDecoder("utf-8", {fatal: false}),
      ME: x0 => x0.parent,
      MF: x0 => x0.blur(),
      MG: (x0,x1) => x0.removeProperty(x1),
      MH: (x0,x1) => x0.fetch(x1),
      MI: (x0,x1) => x0.malloc(x1),
      MJ: (x0,x1) => x0.grow(x1),
      MK: (x0,x1) => x0.deleteVertexArray(x1),
      ML: (x0,x1,x2,x3,x4) => x0.viewport(x1,x2,x3,x4),
      MM: x0 => x0.offsetHeight,
      N: (c) =>
      queueMicrotask(() => dartInstance.exports.$invokeCallback(c)),
      NB: (o, p) => o[p],
      NC: x0 => x0.debugShowSemanticsNodes,
      ND: (a, i, v) => a[i] = v,
      NE: x0 => x0.timeStamp,
      NF: x0 => x0.button,
      NG: (x0,x1) => x0.add(x1),
      NH: x0 => x0.content,
      NI: (x0,x1,x2,x3,x4,x5) => x0.hb_blob_create(x1,x2,x3,x4,x5),
      NJ: (x0,x1,x2) => x0.set(x1,x2),
      NK: (x0,x1) => x0.deleteBuffer(x1),
      NL: (x0,x1) => x0.stencilMask(x1),
      NM: x0 => x0.offsetWidth,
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
      OF: (x0,x1) => x0.prepend(x1),
      OG: x0 => x0.data,
      OH: x0 => x0.document,
      OI: (x0,x1,x2) => x0.hb_face_create(x1,x2),
      OJ: x0 => x0.__indirect_function_table,
      OK: x0 => x0.clearMarks(),
      OL: (x0,x1) => x0.clearStencil(x1),
      OM: x0 => x0.stopPropagation(),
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
      PF: x0 => x0.parentElement,
      PG: (x0,x1) => x0.removeAttribute(x1),
      PH: () => typeof dartUseDateNowForTicks !== "undefined",
      PI: (x0,x1) => x0.hb_face_get_upem(x1),
      PJ: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5) }),
      PK: x0 => x0.clearMeasures(),
      PL: (x0,x1,x2,x3,x4) => x0.clearColor(x1,x2,x3,x4),
      PM: x0 => x0.disabled,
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
      QF: x0 => x0.innerHeight,
      QG: (x0,x1) => { x0.value = x1 },
      QH: () => Date.now(),
      QI: (x0,x1) => x0.hb_ot_color_has_paint(x1),
      QJ: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5) }),
      QK: (x0,x1) => x0.parse(x1),
      QL: (x0,x1) => x0.clear(x1),
      QM: (x0,x1) => { x0.min = x1 },
      R: (x0,x1) => ({initializeEngine: x0,autoStart: x1}),
      RB: o => o.buffer,
      RC: x0 => x0.console,
      RD: (s) => +s,
      RE: x0 => x0.buttons,
      RF: x0 => x0.innerWidth,
      RG: (x0,x1) => { x0.value = x1 },
      RH: () => 1000 * performance.now(),
      RI: (x0,x1) => x0.hb_ot_color_has_layers(x1),
      RJ: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7) }),
      RK: (x0,x1,x2) => x0.mark(x1,x2),
      RL: (x0,x1,x2) => x0.bindBuffer(x1,x2),
      RM: (x0,x1) => { x0.max = x1 },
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
      SF: x0 => x0.height,
      SG: x0 => x0.value,
      SH: x0 => new Uint8Array(x0),
      SI: (x0,x1) => x0.hb_ot_color_has_png(x1),
      SJ: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      SK: (x0,x1,x2,x3) => x0.measure(x1,x2,x3),
      SL: (x0,x1,x2,x3) => x0.bufferSubData(x1,x2,x3),
      SM: (x0,x1) => { x0.disabled = x1 },
      T: x0 => new Promise(x0),
      TB: (b, o) => new DataView(b, o),
      TC: (o, c) => o instanceof c,
      TD: s => s.trim(),
      TE: x0 => x0.getBoundingClientRect(),
      TF: x0 => x0.width,
      TG: x0 => x0.selectionDirection,
      TH: (x0,x1,x2) => x0.slice(x1,x2),
      TI: (x0,x1) => x0.hb_font_create(x1),
      TJ: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3) { return wasmFunction(f,arguments.length,x0,x1,x2,x3) }),
      TK: (o) => {
        const typeofValue = typeof o;
        return (typeofValue === 'object') ||
            typeofValue === 'function';
      },
      TL: (x0,x1) => x0.disable(x1),
      TM: (x0,x1) => { x0.scrollLeft = x1 },
      U: (x0,x1,x2) => x0.call(x1,x2),
      UB: (b, o, l) => new DataView(b, o, l),
      UC: (string, token) => string.split(token),
      UD: x0 => x0.classList,
      UE: x0 => x0.y,
      UF: x0 => x0.clientHeight,
      UG: x0 => x0.selectionStart,
      UH: (x0,x1) => x0.decode(x1),
      UI: (x0,x1,x2,x3) => x0.hb_font_set_scale(x1,x2,x3),
      UJ: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_move_to_func(x1,x2,x3,x4),
      UK: () => globalThis.JSON,
      UL: (x0,x1) => x0.enable(x1),
      UM: (x0,x1) => { x0.spellcheck = x1 },
      V: (constructor, args) => {
        const factoryFunction = constructor.bind.apply(
            constructor, [null, ...args]);
        return new factoryFunction();
      },
      VB: Function.prototype.call.bind(DataView.prototype.getFloat64),
      VC: o => o instanceof Array,
      VD: x0 => x0.relatedTarget,
      VE: x0 => x0.x,
      VF: x0 => x0.clientWidth,
      VG: x0 => x0.selectionEnd,
      VH: (x0,x1) => x0.adoptText(x1),
      VI: (x0,x1,x2,x3) => x0.hb_font_set_variations(x1,x2,x3),
      VJ: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_line_to_func(x1,x2,x3,x4),
      VK: x0 => x0.clearMarks,
      VL: (x0,x1,x2,x3,x4) => x0.blendFuncSeparate(x1,x2,x3,x4),
      VM: (x0,x1) => { x0.disabled = x1 },
      W: x0 => new Array(x0),
      WB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Float64Array) return 1;
        return 2;
      },
      WC: (a, i) => a[i],
      WD: x0 => x0.hasFocus(),
      WE: x0 => x0.top,
      WF: x0 => x0.isConnected,
      WG: x0 => x0.value,
      WH: x0 => x0.first(),
      WI: (x0,x1,x2) => x0.hb_font_get_h_extents(x1,x2),
      WJ: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_quadratic_to_func(x1,x2,x3,x4),
      WK: x0 => x0.clearMeasures,
      WL: (x0,x1) => x0.useProgram(x1),
      WM: (x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) => x0.drawImage(x1,x2,x3,x4,x5,x6,x7,x8,x9),
      X: o => [o],
      XB: Function.prototype.call.bind(DataView.prototype.setFloat64),
      XC: a => a.length,
      XD: x0 => x0.shiftKey,
      XE: x0 => x0.left,
      XF: x0 => x0.unicode,
      XG: x0 => x0.selectionDirection,
      XH: x0 => x0.next(),
      XI: x0 => x0.hb_buffer_create(),
      XJ: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_cubic_to_func(x1,x2,x3,x4),
      XK: x0 => x0.mark,
      XL: (x0,x1) => x0.bindVertexArray(x1),
      XM: (x0,x1) => x0.getContext(x1),
      Y: (o0, o1) => [o0, o1],
      YB: (t, s) => t.set(s),
      YC: x0 => x0.userAgent,
      YD: x0 => x0.body,
      YE: x0 => x0.scrollTop,
      YF: x0 => x0.index,
      YG: x0 => x0.selectionStart,
      YH: x0 => x0.current(),
      YI: x0 => x0.buffer,
      YJ: (x0,x1,x2,x3,x4) => x0.hb_draw_funcs_set_close_path_func(x1,x2,x3,x4),
      YK: x0 => x0.measure,
      YL: (x0,x1,x2,x3,x4) => x0.drawElements(x1,x2,x3,x4),
      YM: (x0,x1) => { x0.height = x1 },
      Z: (o0, o1, o2) => [o0, o1, o2],
      ZB: Function.prototype.call.bind(DataView.prototype.setFloat32),
      ZC: x0 => x0.navigator,
      ZD: x0 => x0.visibilityState,
      ZE: x0 => x0.offsetTop,
      ZF: (x0,x1) => { x0.lastIndex = x1 },
      ZG: x0 => x0.selectionEnd,
      ZH: (x0,x1) => new Intl.v8BreakIterator(x0,x1),
      ZI: x0 => x0.memory,
      ZJ: x0 => x0.exports,
      ZK: () => globalThis.performance,
      ZL: (x0,x1,x2,x3) => x0.bufferData(x1,x2,x3),
      ZM: (x0,x1) => { x0.width = x1 },
      a: (o0, o1, o2, o3) => [o0, o1, o2, o3],
      aB: Function.prototype.call.bind(DataView.prototype.getFloat32),
      aC: Function.prototype.call.bind(String.prototype.toLowerCase),
      aD: (x0,x1,x2) => x0.removeEventListener(x1,x2),
      aE: x0 => x0.scrollLeft,
      aF: x0 => x0.dotAll,
      aG: (x0,x1) => { x0.name = x1 },
      aH: x0 => x0.v8BreakIterator,
      aI: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      aJ: x0 => x0.instance,
      aK: (x0,x1,x2,x3,x4) => x0.hb_font_draw_glyph(x1,x2,x3,x4),
      aL: (x0,x1,x2,x3) => x0.stencilFunc(x1,x2,x3),
      aM: (x0,x1) => x0.transferFromImageBitmap(x1),
      b: (x0,x1,x2) => { x0[x1] = x2 },
      bB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Float32Array) return 1;
        return 2;
      },
      bC: Object.is,
      bD: (a, l) => a.length = l,
      bE: x0 => x0.offsetLeft,
      bF: x0 => x0.ignoreCase,
      bG: (x0,x1) => { x0.placeholder = x1 },
      bH: () => globalThis.Intl,
      bI: (wasmFunction,f) => finalizeWrapper(f, function() { return wasmFunction(f,arguments.length) }),
      bJ: (x0,x1) => x0.grow(x1),
      bK: (x0,x1,x2) => x0.hb_ot_color_glyph_reference_png(x1,x2),
      bL: (x0,x1,x2,x3) => x0.stencilOp(x1,x2,x3),
      bM: x0 => x0.rasterEndMilliseconds,
      c: o => o,
      cB: Function.prototype.call.bind(DataView.prototype.getUint32),
      cC: x0 => x0.vendor,
      cD: x0 => x0.disconnect(),
      cE: x0 => x0.offsetParent,
      cF: x0 => x0.multiline,
      cG: (x0,x1) => { x0.autocomplete = x1 },
      cH: (x0,x1) => x0.segment(x1),
      cI: (wasmFunction,f) => finalizeWrapper(f, function() { return wasmFunction(f,arguments.length) }),
      cJ: (o, p, v) => o[p] = v,
      cK: (x0,x1,x2) => x0.hb_blob_get_data(x1,x2),
      cL: x0 => x0.createVertexArray(),
      cM: x0 => x0.rasterStartMilliseconds,
      d: (o, p) => o[p],
      dB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Uint32Array) return 1;
        return 2;
      },
      dC: (x0,x1) => x0.createTextNode(x1),
      dD: x0 => new Intl.Locale(x0),
      dE: x0 => x0.offsetY,
      dF: x0 => x0.head,
      dG: (x0,x1) => { x0.type = x1 },
      dH: x0 => x0.index,
      dI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      dJ: () => new AbortController(),
      dK: (x0,x1,x2,x3) => x0.hb_font_get_glyph_extents(x1,x2,x3),
      dL: x0 => x0.createBuffer(),
      dM: x0 => x0.imageBitmaps,
      e: () => globalThis,
      eB: Function.prototype.call.bind(DataView.prototype.getInt32),
      eC: (x0,x1) => { x0.id = x1 },
      eD: x0 => x0.region,
      eE: x0 => x0.offsetX,
      eF: (x0,x1) => { x0.content = x1 },
      eG: (x0,x1) => { x0.name = x1 },
      eH: x0 => x0.next(),
      eI: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      eJ: x0 => ({signal: x0}),
      eK: (x0,x1,x2,x3,x4,x5) => x0.hb_ot_color_glyph_get_layers(x1,x2,x3,x4,x5),
      eL: (x0,x1) => x0.enableVertexAttribArray(x1),
      eM: x0 => x0.canvasKitMaximumSurfaces,
      f: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      fB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Int32Array) return 1;
        return 2;
      },
      fC: (x0,x1) => { x0.nonce = x1 },
      fD: x0 => x0.script,
      fE: (o, p, r) => o.replaceAll(p, () => r),
      fF: (x0,x1) => { x0.name = x1 },
      fG: (x0,x1) => { x0.placeholder = x1 },
      fH: x0 => x0.value,
      fI: (x0,x1) => globalThis.WebAssembly.instantiate(x0,x1),
      fJ: (x0,x1,x2) => x0.fetch(x1,x2),
      fK: (x0,x1,x2,x3,x4,x5) => x0.hb_ot_color_palette_get_colors(x1,x2,x3,x4,x5),
      fL: (x0,x1,x2,x3,x4,x5,x6) => x0.vertexAttribPointer(x1,x2,x3,x4,x5,x6),
      fM: x0 => x0.hostElement,
      g: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      gB: o => o instanceof Uint16Array,
      gC: x0 => x0.nonce,
      gD: x0 => x0.language,
      gE: x0 => x0.deltaMode,
      gF: (x0,x1) => x0.removeChild(x1),
      gG: (x0,x1) => { x0.scrollTop = x1 },
      gH: x0 => x0.done,
      gI: x0 => x0.__wasm_call_ctors(),
      gJ: x0 => x0.arrayBuffer(),
      gK: (x0,x1,x2,x3,x4,x5,x6) => x0.hb_font_paint_glyph(x1,x2,x3,x4,x5,x6),
      gL: x0 => x0.createQuery(),
      gM: x0 => x0.location,
      h: (x0,x1) => ({addView: x0,removeView: x1}),
      hB: Function.prototype.call.bind(DataView.prototype.getUint16),
      hC: () => globalThis.window.flutterConfiguration,
      hD: x0 => x0.languages,
      hE: x0 => x0.deltaY,
      hF: x0 => x0.firstChild,
      hG: (x0,x1,x2) => x0.setSelectionRange(x1,x2),
      hH: (o, m, a) => o[m].apply(o, a),
      hI: x0 => x0.hb_draw_funcs_create(),
      hJ: x0 => x0.status,
      hK: (x0,x1,x2) => x0.hb_ot_color_glyph_has_paint(x1,x2),
      hL: (x0,x1,x2) => x0.beginQuery(x1,x2),
      hM: (x0,x1) => x0.getModifierState(x1),
      i: (l, r) => l === r,
      iB: o => o instanceof Int16Array,
      iC: (x0,x1) => x0.attachShadow(x1),
      iD: (x0,x1) => x0.observe(x1),
      iE: x0 => x0.deltaX,
      iF: x0 => x0.viewConstraints,
      iG: (x0,x1,x2) => x0.setSelectionRange(x1,x2),
      iH: x0 => x0.iterator,
      iI: x0 => x0.hb_paint_funcs_create(),
      iJ: x0 => x0.abort(),
      iK: (x0,x1) => x0.hb_blob_get_length(x1),
      iL: (x0,x1,x2) => x0.getQueryParameter(x1,x2),
      iM: x0 => x0.metaKey,
      j: x0 => x0.random(),
      jB: Function.prototype.call.bind(DataView.prototype.getInt16),
      jC: (x0,x1) => x0.createElement(x1),
      jD: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1) { return wasmFunction(f,arguments.length,x0,x1) }),
      jE: x0 => x0.wheelDeltaY,
      jF: x0 => x0.hostElement,
      jG: s => {
        if (/[[\]{}()*+?.\\^$|]/.test(s)) {
            s = s.replace(/[[\]{}()*+?.\\^$|]/g, '\\$&');
        }
        return s;
      },
      jH: () => globalThis.Symbol,
      jI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8) }),
      jJ: x0 => x0.ok,
      jK: (x0,x1,x2,x3,x4,x5,x6) => x0.hb_ot_layout_get_ligature_carets(x1,x2,x3,x4,x5,x6),
      jL: (x0,x1) => x0.getParameter(x1),
      jM: x0 => x0.altKey,
      k: o => o,
      kB: o => o instanceof Uint8ClampedArray,
      kC: x0 => x0.scale,
      kD: x0 => new ResizeObserver(x0),
      kE: x0 => x0.wheelDeltaX,
      kF: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      kG: x0 => x0.keyCode,
      kH: (x0,x1) => new Intl.Segmenter(x0,x1),
      kI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      kJ: x0 => x0.signal,
      kK: (x0,x1) => x0.hb_buffer_clear_contents(x1),
      kL: (o, t) => typeof o === t,
      kM: x0 => x0.ctrlKey,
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
      lE: x0 => x0.bottom,
      lF: x0 => ({runApp: x0}),
      lG: (x0,x1) => x0.scrollIntoView(x1),
      lH: x0 => x0.Segmenter,
      lI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      lJ: () => globalThis.window,
      lK: (x0,x1,x2) => x0.hb_buffer_set_cluster_level(x1,x2),
      lL: (x0,x1) => new OffscreenCanvas(x0,x1),
      lM: x0 => x0.isComposing,
      m: () => globalThis.Math,
      mB: Function.prototype.call.bind(DataView.prototype.setInt32),
      mC: x0 => x0.devicePixelRatio,
      mD: x0 => globalThis.parseFloat(x0),
      mE: x0 => x0.right,
      mF: o => o.byteLength,
      mG: x0 => x0.multiViewEnabled,
      mH: x0 => x0.buffer,
      mI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      mJ: (x0,x1) => new URL(x0,x1),
      mK: (x0,x1,x2,x3,x4,x5) => x0.hb_buffer_add_utf8(x1,x2,x3,x4,x5),
      mL: (x0,x1,x2,x3,x4,x5,x6) => ({alpha: x0,depth: x1,stencil: x2,antialias: x3,premultipliedAlpha: x4,preserveDrawingBuffer: x5,powerPreference: x6}),
      mM: x0 => x0.code,
      n: (x0,x1,x2,x3) => x0.addEventListener(x1,x2,x3),
      nB: Function.prototype.call.bind(DataView.prototype.setUint32),
      nC: x0 => x0.height,
      nD: (x0,x1) => x0.getComputedStyle(x1),
      nE: x0 => x0.clientY,
      nF: Function.prototype.call.bind(DataView.prototype.setBigInt64),
      nG: (x0,x1) => x0.replaceWith(x1),
      nH: x0 => x0.wasmMemory,
      nI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6) }),
      nJ: x0 => x0.href,
      nK: (x0,x1,x2) => x0.hb_buffer_set_direction(x1,x2),
      nL: (x0,x1,x2) => x0.getContext(x1,x2),
      nM: x0 => x0.repeat,
      o: b => !!b,
      oB: Function.prototype.call.bind(DataView.prototype.setInt16),
      oC: x0 => x0.width,
      oD: x0 => x0.documentElement,
      oE: x0 => x0.clientX,
      oF: (o, start, length) => new BigInt64Array(o.buffer, o.byteOffset + start, length),
      oG: (x0,x1) => { x0.className = x1 },
      oH: () => globalThis.window._flutter_skwasmInstance,
      oI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      oJ: x0 => x0.pathname,
      oK: (x0,x1) => x0.hb_buffer_guess_segment_properties(x1),
      oL: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      oM: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      p: () => globalThis.document,
      pB: Function.prototype.call.bind(DataView.prototype.setUint16),
      pC: x0 => x0.screen,
      pD: x0 => x0.computedStyleMap(),
      pE: x0 => x0.changedTouches,
      pF: Function.prototype.call.bind(DataView.prototype.getBigInt64),
      pG: (x0,x1) => { x0.tabIndex = x1 },
      pH: () => new TextDecoder(),
      pI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4) }),
      pJ: x0 => x0.origin,
      pK: (x0,x1,x2,x3,x4) => x0.hb_shape(x1,x2,x3,x4),
      pL: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      pM: x0 => x0.extraAssets,
      q: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      qB: Function.prototype.call.bind(DataView.prototype.setUint8),
      qC: (string, times) => string.repeat(times),
      qD: (x0,x1) => x0.get(x1),
      qE: x0 => x0.key,
      qF: (x0,x1,x2,x3) => x0.pushState(x1,x2,x3),
      qG: (x0,x1) => { x0.action = x1 },
      qH: (map, o, v) => map.set(o, v),
      qI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      qJ: x0 => x0.href,
      qK: (x0,x1) => x0.hb_buffer_get_length(x1),
      qL: (x0,x1,x2) => x0.pixelStorei(x1,x2),
      qM: x0 => x0.fontManifest,
      r: (x0,x1) => x0.focus(x1),
      rB: Function.prototype.call.bind(DataView.prototype.setInt8),
      rC: o => {
        if (o === null || o === undefined) return 0;
        if (typeof(o) === 'string') return 1;
        return 2;
      },
      rD: (o, p) => p in o,
      rE: x0 => x0.identifier,
      rF: x0 => x0.history,
      rG: (x0,x1) => { x0.method = x1 },
      rH: (map, o) => map.get(o),
      rI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7,x8,x9) }),
      rJ: x0 => x0.location,
      rK: (x0,x1,x2) => x0.hb_buffer_get_glyph_infos(x1,x2),
      rL: (x0,x1,x2) => x0.getUniformLocation(x1,x2),
      rM: x0 => x0.assetManifest,
      s: () => ({}),
      sB: Function.prototype.call.bind(DataView.prototype.getInt8),
      sC: x0 => x0.tabIndex,
      sD: (x0,x1) => { x0.textContent = x1 },
      sE: x0 => x0.touches,
      sF: x0 => x0.search,
      sG: (x0,x1) => { x0.noValidate = x1 },
      sH: () => new WeakMap(),
      sI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3,x4,x5,x6,x7) { return wasmFunction(f,arguments.length,x0,x1,x2,x3,x4,x5,x6,x7) }),
      sJ: (x0,x1) => x0.createElement(x1),
      sK: (x0,x1,x2) => x0.hb_buffer_get_glyph_positions(x1,x2),
      sL: (x0,x1,x2) => x0.uniform1i(x1,x2),
      sM: x0 => x0.buildConfig,
      t: (o, p, v) => o[p] = v,
      tB: o => {
        if (o === null || o === undefined) return 0;
        if (o instanceof Int8Array) return 1;
        return 2;
      },
      tC: (x0,x1) => x0.contains(x1),
      tD: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      tE: x0 => x0.pressure,
      tF: x0 => x0.location,
      tG: x0 => x0.click(),
      tH: x0 => x0.debugSkipFontRetryDelay,
      tI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2) { return wasmFunction(f,arguments.length,x0,x1,x2) }),
      tJ: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      tK: (x0,x1,x2,x3,x4) => x0.hb_font_get_variation_glyph(x1,x2,x3,x4),
      tL: x0 => x0.createTexture(),
      tM: x0 => x0.length,
      u: () => [],
      uB: (o, start, length) => new Float64Array(o.buffer, o.byteOffset + start, length),
      uC: x0 => x0.activeElement,
      uD: x0 => x0.matches,
      uE: x0 => x0.tiltY,
      uF: x0 => x0.pathname,
      uG: (x0,x1) => x0.getElementsByClassName(x1),
      uH: (x0,x1,x2) => x0.set(x1,x2),
      uI: (wasmFunction,f) => finalizeWrapper(f, function(x0,x1,x2,x3) { return wasmFunction(f,arguments.length,x0,x1,x2,x3) }),
      uJ: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      uK: (x0,x1,x2,x3) => x0.hb_font_get_nominal_glyph(x1,x2,x3),
      uL: (x0,x1,x2,x3) => x0.texParameteri(x1,x2,x3),
      uM: x0 => x0.getReader(),
      v: (a, i) => a.push(i),
      vB: (o, start, length) => new Float32Array(o.buffer, o.byteOffset + start, length),
      vC: x0 => x0.parentNode,
      vD: (x0,x1) => x0.matchMedia(x1),
      vE: x0 => x0.tiltX,
      vF: (x0,x1,x2,x3) => x0.replaceState(x1,x2,x3),
      vG: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmF32ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      vH: x0 => x0.fontFallbackBaseUrl,
      vI: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_transform_func(x1,x2,x3,x4),
      vJ: (x0,x1,x2) => x0.addEventListener(x1,x2),
      vK: (x0,x1) => x0.getExtension(x1),
      vL: (x0,x1,x2,x3) => x0.bindBufferBase(x1,x2,x3),
      vM: x0 => x0.value,
      w: x0 => new Int8Array(x0),
      wB: (o, start, length) => new Uint32Array(o.buffer, o.byteOffset + start, length),
      wC: x0 => x0.tagName,
      wD: x0 => x0.matches,
      wE: x0 => x0.pointerType,
      wF: o => {
        const proto = Object.getPrototypeOf(o);
        return proto === Object.prototype || proto === null;
      },
      wG: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const setValue = dartInstance.exports.$wasmF64ArraySet;
        for (let i = 0; i < length; i++) {
          setValue(wasmArray, wasmArrayOffset + i, jsArray[jsArrayOffset + i]);
        }
      },
      wH: (handle) => clearInterval(handle),
      wI: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_pop_transform_func(x1,x2,x3,x4),
      wJ: x0 => x0.click(),
      wK: x0 => x0.loseContext(),
      wL: x0 => x0.createProgram(),
      wM: x0 => x0.done,
      x: (jsArray, jsArrayOffset, wasmArray, wasmArrayOffset, length) => {
        const getValue = dartInstance.exports.$wasmI8ArrayGet;
        for (let i = 0; i < length; i++) {
          jsArray[jsArrayOffset + i] = getValue(wasmArray, wasmArrayOffset + i);
        }
      },
      xB: (o, start, length) => new Int32Array(o.buffer, o.byteOffset + start, length),
      xC: x0 => x0.target,
      xD: o => typeof o === 'function' && o[jsWrappedDartFunctionSymbol] === true,
      xE: x0 => x0.pointerId,
      xF: o => Object.keys(o),
      xG: (x0,x1) => x0.dispatchEvent(x1),
      xH: (ms, c) =>
      setInterval(() => dartInstance.exports.$invokeCallback(c), ms),
      xI: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_color_glyph_func(x1,x2,x3,x4),
      xJ: (x0,x1,x2) => x0.removeEventListener(x1,x2),
      xK: (x0,x1) => { x0.height = x1 },
      xL: (x0,x1) => x0.deleteShader(x1),
      xM: x0 => x0.read(),
      y: x0 => new Uint8Array(x0),
      yB: (o, start, length) => new Uint16Array(o.buffer, o.byteOffset + start, length),
      yC: x0 => x0.clientY,
      yD: f => f.dartFunction,
      yE: x0 => x0.getCoalescedEvents(),
      yF: x0 => x0.state,
      yG: (x0,x1) => x0.createEvent(x1),
      yH: () => Date.now(),
      yI: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_clip_glyph_func(x1,x2,x3,x4),
      yJ: x0 => x0.remove(),
      yK: (x0,x1) => { x0.width = x1 },
      yL: (x0,x1,x2) => x0.attachShader(x1,x2),
      yM: x0 => x0.body,
      z: x0 => new Uint8ClampedArray(x0),
      zB: (o, start, length) => new Int16Array(o.buffer, o.byteOffset + start, length),
      zC: x0 => x0.clientX,
      zD: (wasmFunction,f) => finalizeWrapper(f, function(x0) { return wasmFunction(f,arguments.length,x0) }),
      zE: s => s.trimLeft(),
      zF: x0 => x0.hash,
      zG: (x0,x1,x2,x3) => x0.initEvent(x1,x2,x3),
      zH: (a, i) => a.splice(i, 1),
      zI: (x0,x1,x2,x3,x4) => x0.hb_paint_funcs_set_push_clip_rectangle_func(x1,x2,x3,x4),
      zJ: (x0,x1) => x0.item(x1),
      zK: (x0,x1) => x0.deleteQuery(x1),
      zL: (x0,x1,x2,x3) => x0.bindAttribLocation(x1,x2,x3),
      zM: (x0,x1) => new OffscreenCanvas(x0,x1),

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
