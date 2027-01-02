#version 460 core

const float PI = 3.14159265358979323846;

uniform SlugFragUniforms {
  vec4 u_renderParams; // (opticalStemBoost, specularIntensity, debugOverlay, shadingStrength)
  vec4 u_curlGeom;     // (foldOriginX, foldOriginY, dirX, dirY)
  vec4 u_curlParams;   // (radius, curlActive, layerMode, maxCurlS)
  vec4 u_spreadParams; // (spineX, invSpineBand, gutterStrength, landingBlend)
} u_frag;

uniform sampler2D u_curveTex; // RGBA32F, width 4096
uniform sampler2D u_bandTex;  // RGBA8 UNorm, width 4096
uniform sampler2D u_paintTex; // RGBA32F, width 1024 (COLRv1 gradient table)

in vec2 v_emCoord;
in vec2 v_paintCoord;
in vec2 v_localPos;
in vec3 v_normal;
in float v_curlS;
in vec4 v_grid;
flat in vec4 v_bandTransform;
flat in vec4 v_bandMeta;
flat in vec4 v_color;
flat in vec4 v_paintMeta;

out vec4 frag_color;

ivec2 calcBandLoc(ivec2 origin, uint offset) {
  ivec2 loc = ivec2(origin.x + int(offset), origin.y);
  loc.y += loc.x >> 12;
  loc.x &= 4095;
  return loc;
}

uvec2 fetchBand(ivec2 loc) {
  uvec4 raw = uvec4(round(texelFetch(u_bandTex, loc, 0) * 255.0));
  return uvec2(raw.r | (raw.g << 8u), raw.b | (raw.a << 8u));
}

vec4 fetchPaint(int idx) {
  return texelFetch(u_paintTex, ivec2(idx & 1023, idx >> 10), 0);
}

// Lengyel's 0x2E74 root eligibility lookup table.
// Bit 0 => root 1 ((b - sqrt(d)) / a) eligible.
// Bit 1 => root 2 ((b + sqrt(d)) / a) eligible.
uint calcRootCode(float y1, float y2, float y3) {
  uint shift = (y1 > 0.0 ? 2u : 0u) |
               (y2 > 0.0 ? 4u : 0u) |
               (y3 > 0.0 ? 8u : 0u);
  return (0x2E74u >> shift) & 3u;
}

vec2 solveHorizPoly(vec4 p12, vec2 p3) {
  vec2 a = p12.xy - p12.zw * 2.0 + p3;
  vec2 b = p12.xy - p12.zw;

  float t1;
  float t2;
  if (abs(a.y) < 1.0 / 65536.0) {
    float t = (abs(b.y) > 1e-12) ? (p12.y / (2.0 * b.y)) : 0.0;
    t1 = t;
    t2 = t;
  } else {
    float d = sqrt(max(b.y * b.y - a.y * p12.y, 0.0));
    float ra = 1.0 / a.y;
    t1 = (b.y - d) * ra;
    t2 = (b.y + d) * ra;
  }

  return vec2(
    (a.x * t1 - 2.0 * b.x) * t1 + p12.x,
    (a.x * t2 - 2.0 * b.x) * t2 + p12.x
  );
}

vec2 solveVertPoly(vec4 p12, vec2 p3) {
  vec2 a = p12.xy - p12.zw * 2.0 + p3;
  vec2 b = p12.xy - p12.zw;

  float t1;
  float t2;
  if (abs(a.x) < 1.0 / 65536.0) {
    float t = (abs(b.x) > 1e-12) ? (p12.x / (2.0 * b.x)) : 0.0;
    t1 = t;
    t2 = t;
  } else {
    float d = sqrt(max(b.x * b.x - a.x * p12.x, 0.0));
    float ra = 1.0 / a.x;
    t1 = (b.x - d) * ra;
    t2 = (b.x + d) * ra;
  }

  return vec2(
    (a.y * t1 - 2.0 * b.y) * t1 + p12.y,
    (a.y * t2 - 2.0 * b.y) * t2 + p12.y
  );
}

float calcCoverage(float xcov, float ycov, float xwgt, float ywgt) {
  float weighted = abs(xcov * xwgt + ycov * ywgt) / max(xwgt + ywgt, 1.0 / 65536.0);
  float interior = min(abs(xcov), abs(ycov));
  return clamp(max(weighted, interior), 0.0, 1.0);
}

float applyExtend(float t, int extendMode) {
  float res;
  if (extendMode == 1) {
    res = fract(t);
  } else if (extendMode == 2) {
    res = 1.0 - abs(mod(abs(t), 2.0) - 1.0);
  } else {
    res = clamp(t, 0.0, 1.0);
  }
  return res;
}

vec4 sampleColorLine(int stopsBase, int stopCount, float t) {
  vec4 prevCol = fetchPaint(stopsBase);
  float prevOff = fetchPaint(stopsBase + 1).x;
  vec4 result = prevCol;
  bool found = (t <= prevOff || stopCount <= 1);

  for (int i = 1; i < 64; ++i) {
    if (i >= stopCount) {
      break;
    }
    vec4 curCol = fetchPaint(stopsBase + i * 2);
    float curOff = fetchPaint(stopsBase + i * 2 + 1).x;
    if (!found && t <= curOff) {
      float span = curOff - prevOff;
      float f = (span > 1e-6) ? clamp((t - prevOff) / span, 0.0, 1.0) : 1.0;
      result = mix(prevCol, curCol, f);
      found = true;
    }
    prevCol = curCol;
    prevOff = curOff;
  }

  if (!found) {
    result = prevCol;
  }
  return result;
}

vec4 evalGradientPaint(int paintKind, int descBase, int extendMode, vec2 emojiCoord) {
  vec4 t0 = fetchPaint(descBase);
  vec4 t1 = fetchPaint(descBase + 1);
  vec4 t2 = fetchPaint(descBase + 2);
  vec4 t3 = fetchPaint(descBase + 3);

  int stopCount = clamp(int(round(t0.w)), 1, 64);
  vec2 p = vec2(
    t0.x * emojiCoord.x + t0.y * emojiCoord.y + t0.z,
    t1.x * emojiCoord.x + t1.y * emojiCoord.y + t1.z
  );

  float t = 0.0;
  bool valid = true;

  if (paintKind == 1) {
    // OpenType COLRv1 linear gradient (p0, p1, p2).
    vec2 p0 = t2.xy;
    vec2 p1 = t2.zw;
    vec2 p2 = t3.xy;
    vec2 v1 = p1 - p0;
    vec2 v2 = p2 - p0;
    vec2 n = (dot(v2, v2) > 1e-10) ? vec2(-v2.y, v2.x) : v1;
    float denom = dot(v1, n);
    t = (abs(denom) > 1e-10) ? (dot(p - p0, n) / denom) : 0.0;
    t = applyExtend(t, extendMode);
  } else if (paintKind == 2) {
    // OpenType COLRv1 two-point conical/radial gradient (c0, r0, c1, r1).
    vec2 c0 = t2.xy;
    float r0 = t2.z;
    float r1 = t2.w;
    vec2 c1 = t3.xy;
    vec2 cd = c1 - c0;
    float rd = r1 - r0;
    vec2 dp = p - c0;

    if (dot(cd, cd) < 1e-10) {
      if (abs(rd) > 1e-7) {
        t = (length(dp) - r0) / rd;
        if (extendMode == 0 && r0 + clamp(t, 0.0, 1.0) * rd < 0.0) {
          valid = false;
        }
      } else {
        t = 0.0;
      }
    } else {
      float A = dot(cd, cd) - rd * rd;
      float B = dot(dp, cd) + r0 * rd;
      float C = dot(dp, dp) - r0 * r0;
      if (abs(A) < 1e-7) {
        if (abs(B) > 1e-9) {
          t = C / (2.0 * B);
          if (r0 + t * rd < 0.0) {
            valid = false;
          }
        } else {
          valid = false;
        }
      } else {
        float disc = B * B - A * C;
        if (disc < 0.0) {
          valid = false;
        } else {
          float sq = sqrt(disc);
          float s = (A >= 0.0) ? sq : -sq;
          float tHi = (B + s) / A;
          float tLo = (B - s) / A;
          if (r0 + tHi * rd >= 0.0) {
            t = tHi;
          } else if (r0 + tLo * rd >= 0.0) {
            t = tLo;
          } else {
            valid = false;
          }
        }
      }
    }
    if (valid) {
      t = applyExtend(t, extendMode);
    }
  } else {
    // OpenType COLRv1 sweep (conic) gradient.
    vec2 center = t2.xy;
    float startA = t2.z;
    float endA = t2.w;
    float span = endA - startA;
    float angle = atan(p.y - center.y, p.x - center.x);
    if (angle < 0.0) {
      angle += 2.0 * PI;
    }
    if (abs(span) < 1e-6) {
      t = 0.0;
    } else {
      float twoPi = 2.0 * PI;
      float diff = angle - startA;
      diff = diff - twoPi * floor(diff / twoPi);
      if (span < 0.0) {
        diff = twoPi - diff;
        span = -span;
      }
      if (extendMode == 0) {
        if (diff <= span) {
          t = diff / span;
        } else {
          float gapMid = span + 0.5 * (twoPi - span);
          t = (diff < gapMid) ? 1.0 : 0.0;
        }
      } else {
        t = applyExtend(diff / span, extendMode);
      }
    }
  }

  vec4 gradColor = vec4(0.0);
  if (valid) {
    gradColor = sampleColorLine(descBase + 4, stopCount, t);
  }
  return gradColor;
}

float computeCurlShadow(
  vec2 localPos,
  vec4 curlGeom,
  vec4 curlParams,
  float landingBlend
) {
  float R = max(curlParams.x, 1.0);
  float curlActive = curlParams.y;
  float layerMode = curlParams.z;
  float maxCurlS = curlParams.w;
  float result = 1.0;

  if (maxCurlS > 0.5) {
    vec2 foldOrigin = curlGeom.xy;
    vec2 foldDir = curlGeom.zw;
    float s = dot(localPos - foldOrigin, foldDir);
    float liftStrength = clamp(maxCurlS / (R * 1.25), 0.0, 1.0);

    if (layerMode < 0.5) {
      float shadowSpan = R * 1.65;
      float d = max(s - R * 0.35, 0.0);
      float t = clamp(d / max(shadowSpan, 1.0), 0.0, 1.0);
      float smoothFalloff = t * t * (3.0 - 2.0 * t);
      result = mix(1.0 - 0.38 * liftStrength, 1.0, smoothFalloff);
    } else if (layerMode < 1.5) {
      float piR = PI * R;
      float flapReach = max(maxCurlS - piR, 0.0);
      float flapStrength = clamp(flapReach / (R * 0.8), 0.0, 1.0);
      float softW = max(R * 0.75, 16.0);

      float sClamped = min(s, 0.0);
      float creaseT = smoothstep(-R * 1.6, 0.0, sClamped);
      float creaseShade = 0.14 * liftStrength * creaseT;

      float flapMask = smoothstep(-flapReach - softW, -flapReach + softW * 0.4, sClamped);
      float flapShade = 0.16 * flapStrength * flapMask;
      float baseShadow = 1.0 - (creaseShade + flapShade);

      if (s > 0.0 && curlActive > 0.5) {
        float u = clamp(s / (0.5 * PI * R), 0.0, 1.0);
        result = mix(baseShadow, baseShadow * 0.68, u * u);
      } else {
        result = baseShadow;
      }
    } else {
      float piR = PI * R;
      float rollT = clamp((s - 0.5 * piR) / max(0.5 * piR, 1e-4), 0.0, 1.0);
      float rollShadow = mix(0.76, 0.94, rollT * (2.0 - rollT));
      result = mix(rollShadow, 1.0, landingBlend);
    }
  }
  return result;
}

// Cool-to-hot diagnostic ramp mapping actual curve loop iterations:
//   0      -> dark navy
//   1..2   -> deep blue
//   3..5   -> cyan -> emerald green
//   6..9   -> warm yellow -> orange
//   10+    -> bright crimson red
vec3 bandHeatmapColor(float evalCount) {
  vec3 cNavy = vec3(0.06, 0.10, 0.28);
  vec3 cBlue = vec3(0.11, 0.30, 0.86);
  vec3 cCyan = vec3(0.05, 0.76, 0.74);
  vec3 cGreen = vec3(0.22, 0.84, 0.34);
  vec3 cYellow = vec3(0.98, 0.86, 0.14);
  vec3 cOrange = vec3(0.99, 0.46, 0.08);
  vec3 cRed = vec3(0.96, 0.12, 0.16);

  vec3 res;
  if (evalCount <= 1.0) {
    res = mix(cNavy, cBlue, clamp(evalCount, 0.0, 1.0));
  } else if (evalCount <= 3.0) {
    res = mix(cBlue, cCyan, (evalCount - 1.0) * 0.5);
  } else if (evalCount <= 5.0) {
    res = mix(cCyan, cGreen, (evalCount - 3.0) * 0.5);
  } else if (evalCount <= 7.0) {
    res = mix(cGreen, cYellow, (evalCount - 5.0) * 0.5);
  } else if (evalCount <= 10.0) {
    res = mix(cYellow, cOrange, (evalCount - 7.0) / 3.0);
  } else {
    res = mix(cOrange, cRed, clamp((evalCount - 10.0) / 4.0, 0.0, 1.0));
  }
  return res;
}

void main() {
  // HARDWARE INVARIANT #1: Hoist fwidth(v_emCoord) to line 1 of main(), above
  // every if/branch/discard, and NEVER use early return statements in main().
  vec2 emsPerPixel = max(fwidth(v_emCoord), vec2(1e-5));
  vec2 gridFw = max(fwidth(v_grid.xy), vec2(1e-4));
  vec2 pixelsPerEm = 1.0 / emsPerPixel;

  float R = max(u_frag.u_curlParams.x, 1.0);
  float curlActive = u_frag.u_curlParams.y;
  float layerMode = u_frag.u_curlParams.z;
  float maxCurlS = u_frag.u_curlParams.w;
  float horizonS = 0.5 * PI * R;

  if (curlActive > 0.5) {
    if (layerMode > 0.5 && layerMode < 1.5) {
      if (v_curlS > horizonS) {
        discard;
      }
    } else if (layerMode > 1.5) {
      if (v_curlS <= horizonS) {
        discard;
      }
    }
  }

  int bandCount = max(int(round(v_bandMeta.z)), 1);
  ivec2 glyphLoc = ivec2(int(round(v_bandMeta.x)), int(round(v_bandMeta.y)));

  int hBandIndex = clamp(
    int(floor(v_emCoord.y * v_bandTransform.y + v_bandTransform.w)),
    0,
    bandCount - 1
  );
  int vBandIndex = clamp(
    int(floor(v_emCoord.x * v_bandTransform.x + v_bandTransform.z)),
    0,
    bandCount - 1
  );

  uint curveIters = 0u;

  // 1. Horizontal (+X) raycast
  float xcov = 0.0;
  float xwgt = 0.0;

  uvec2 hBand = fetchBand(calcBandLoc(glyphLoc, uint(hBandIndex)));
  uint hCount = min(hBand.x, 256u);
  ivec2 hListLoc = calcBandLoc(glyphLoc, hBand.y);

  for (uint i = 0u; i < hCount; ++i) {
    curveIters += 1u;
    uvec2 curveLoc = fetchBand(calcBandLoc(hListLoc, i));
    ivec2 cLoc = ivec2(int(curveLoc.x), int(curveLoc.y));
    vec4 p12 = texelFetch(u_curveTex, cLoc, 0) - vec4(v_emCoord, v_emCoord);
    vec2 p3 = texelFetch(u_curveTex, ivec2(cLoc.x + 1, cLoc.y), 0).xy - v_emCoord;

    if (max(max(p12.x, p12.z), p3.x) * pixelsPerEm.x < -0.5) {
      break;
    }

    uint code = calcRootCode(p12.y, p12.w, p3.y);
    if (code != 0u) {
      vec2 r = solveHorizPoly(p12, p3);
      if ((code & 1u) != 0u) {
        float sx = r.x * pixelsPerEm.x;
        xcov += clamp(sx + 0.5, 0.0, 1.0);
        xwgt = max(xwgt, clamp(1.0 - abs(sx) * 2.0, 0.0, 1.0));
      }
      if ((code & 2u) != 0u) {
        float sx = r.y * pixelsPerEm.x;
        xcov -= clamp(sx + 0.5, 0.0, 1.0);
        xwgt = max(xwgt, clamp(1.0 - abs(sx) * 2.0, 0.0, 1.0));
      }
    }
  }

  // 2. Vertical (+Y) raycast
  float ycov = 0.0;
  float ywgt = 0.0;

  uvec2 vBand = fetchBand(calcBandLoc(glyphLoc, uint(bandCount + vBandIndex)));
  uint vCount = min(vBand.x, 256u);
  ivec2 vListLoc = calcBandLoc(glyphLoc, vBand.y);

  for (uint i = 0u; i < vCount; ++i) {
    curveIters += 1u;
    uvec2 curveLoc = fetchBand(calcBandLoc(vListLoc, i));
    ivec2 cLoc = ivec2(int(curveLoc.x), int(curveLoc.y));
    vec4 p12 = texelFetch(u_curveTex, cLoc, 0) - vec4(v_emCoord, v_emCoord);
    vec2 p3 = texelFetch(u_curveTex, ivec2(cLoc.x + 1, cLoc.y), 0).xy - v_emCoord;

    if (max(max(p12.y, p12.w), p3.y) * pixelsPerEm.y < -0.5) {
      break;
    }

    uint code = calcRootCode(p12.x, p12.z, p3.x);
    if (code != 0u) {
      vec2 r = solveVertPoly(p12, p3);
      if ((code & 1u) != 0u) {
        float sy = r.x * pixelsPerEm.y;
        ycov -= clamp(sy + 0.5, 0.0, 1.0);
        ywgt = max(ywgt, clamp(1.0 - abs(sy) * 2.0, 0.0, 1.0));
      }
      if ((code & 2u) != 0u) {
        float sy = r.y * pixelsPerEm.y;
        ycov += clamp(sy + 0.5, 0.0, 1.0);
        ywgt = max(ywgt, clamp(1.0 - abs(sy) * 2.0, 0.0, 1.0));
      }
    }
  }

  float cov = calcCoverage(xcov, ycov, xwgt, ywgt);
  int paintKind = int(round(v_paintMeta.x));
  float opticalBoostFlag = u_frag.u_renderParams.x;
  float specularIntensity = clamp(u_frag.u_renderParams.y, 0.0, 1.0);
  int debugMode = int(round(u_frag.u_renderParams.z));
  float shadingStrength = clamp(u_frag.u_renderParams.w, 0.0, 1.0);

  float spineX = u_frag.u_spreadParams.x;
  float invSpineBand = u_frag.u_spreadParams.y;
  float gutterStrength = clamp(u_frag.u_spreadParams.z, 0.0, 1.0);
  float landingBlend = clamp(u_frag.u_spreadParams.w, 0.0, 1.0);
  float spineT = clamp(abs(v_localPos.x - spineX) * invSpineBand, 0.0, 1.0);
  float spineAO = mix(1.0 - 0.14 * gutterStrength, 1.0, spineT * spineT * (3.0 - 2.0 * spineT));

  // Use if/else rather than early return so SPIRV-Cross never wraps main()
  // in a do { ... break; } while (false) loop (preserves ANGLE/D3D11 fwidth).
  if (debugMode == 2) {
    // SlugDebugOverlayMode.bandHeatmap: visualize executed curve iterations
    // across the bounding quad with a crisp glyph ink contour highlight.
    vec3 heatRgb = bandHeatmapColor(float(curveIters));
    float contour = 4.0 * cov * (1.0 - cov);
    vec3 finalRgb = clamp(
      mix(heatRgb * 0.72, heatRgb * 1.08 + vec3(0.10), cov) + vec3(contour * 0.55),
      0.0,
      1.0
    );
    float alpha = mix(0.56, 0.96, cov);
    frag_color = vec4(finalRgb * alpha, alpha);
  } else if (debugMode == 3) {
    // SlugDebugOverlayMode.overdraw: additive fragment touch counter
    // (blend equation ONE + ONE set by engine). Single quad = cool crimson,
    // multi-layer COLRv0/COLRv1 stacks heat up through orange to gold/white.
    vec3 quantumRgb = vec3(0.18, 0.055, 0.02) + vec3(0.05, 0.03, 0.02) * cov;
    float quantumA = 0.22 + 0.06 * cov;
    frag_color = vec4(quantumRgb, quantumA);
  } else {
    vec4 inkOut = vec4(0.0);
    if (cov > 0.001) {
      // Optical stem contrast boost applies only to monochrome text glyphs,
      // never to layered COLRv0/COLRv1 color emojis.
      if (opticalBoostFlag > 0.5 && v_bandMeta.w > 0.5) {
        cov = mix(cov, sqrt(cov), 0.22);
      }

      vec4 paintPremul;
      if (paintKind == 0) {
        paintPremul = vec4(v_color.rgb * v_color.a, v_color.a);
      } else {
        int descBase = int(round(v_paintMeta.y));
        int extendMode = int(round(v_paintMeta.z));
        vec4 gradPremul = evalGradientPaint(paintKind, descBase, extendMode, v_paintCoord);
        paintPremul = vec4(
          gradPremul.rgb * v_color.rgb * v_color.a,
          gradPremul.a * v_color.a
        );
      }

      if (paintPremul.a > 1e-5) {
        if (maxCurlS > 0.5 || gutterStrength > 0.001) {
          vec3 baseRgb = paintPremul.rgb / paintPremul.a;
          vec3 N = normalize(v_normal);
          if (layerMode > 1.5) {
            N = -N;
          }
          vec3 L = normalize(vec3(0.06, -0.14, 0.988));
          float ndotl = clamp(dot(N, L), 0.0, 1.0);
          float diffuse = 0.74 + 0.26 * ndotl;
          float shadow = computeCurlShadow(
            v_localPos,
            u_frag.u_curlGeom,
            u_frag.u_curlParams,
            landingBlend
          );
          float versoFactor = (layerMode > 1.5 && gutterStrength > 0.001)
            ? mix(0.94, 1.0, landingBlend)
            : 1.0;
          float light = diffuse * spineAO * versoFactor * shadow;
          vec3 litRgb = clamp(baseRgb * mix(0.62, 1.0, light), 0.0, 1.0);
          paintPremul.rgb = litRgb * paintPremul.a;
        } else if (specularIntensity > 0.001 || shadingStrength > 0.001) {
          vec3 baseRgb = paintPremul.rgb / paintPremul.a;
          vec3 N = normalize(v_normal);
          if (N.z < 0.0) {
            N = -N;
          }
          vec3 L = normalize(vec3(-0.25, -0.35, 0.90));
          vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
          float ndotl = clamp(dot(N, L), 0.0, 1.0);
          float spec = pow(max(dot(N, H), 0.0), 24.0) * specularIntensity;
          float shadeMix = max(specularIntensity, shadingStrength);
          vec3 litRgb = clamp(
            baseRgb * mix(1.0, 0.80 + 0.20 * ndotl, shadeMix) + vec3(spec * 0.40),
            0.0,
            1.0
          );
          paintPremul.rgb = litRgb * paintPremul.a;
        }
        if (debugMode == 4) {
          // Direct engine call cacheStatus hint (liveVector = warm amber).
          vec3 baseRgb = paintPremul.rgb / paintPremul.a;
          vec3 amberRgb = mix(baseRgb, vec3(0.96, 0.62, 0.04), 0.40);
          paintPremul.rgb = amberRgb * paintPremul.a;
        }
      }

      inkOut = paintPremul * cov;
    }

    if (debugMode == 1) {
      // SlugDebugOverlayMode.wireframe: render crisp outer 0.75px dilated quad
      // bounds (cyan), interior LOD1 4x1/4x2 subdivision seams (amber), and
      // faint cell diagonals over dimmed glyph ink.
      vec2 distToOuter = min(v_grid.xy, v_grid.zw - v_grid.xy) / gridFw;
      float outerEdge = 1.0 - smoothstep(0.65, 1.45, min(distToOuter.x, distToOuter.y));

      vec2 fracG = fract(v_grid.xy);
      vec2 distToCell = min(fracG, 1.0 - fracG) / gridFw;
      float cellEdge = (1.0 - smoothstep(0.50, 1.25, min(distToCell.x, distToCell.y))) *
                       (1.0 - outerEdge);

      float diagDist = abs(fracG.x + fracG.y - 1.0) / max(gridFw.x + gridFw.y, 1e-4);
      float diagEdge = (1.0 - smoothstep(0.30, 0.95, diagDist)) *
                       (1.0 - max(outerEdge, cellEdge));

      vec4 dimmedInk = inkOut * 0.55;
      vec3 wireRgb = vec3(0.0, 0.90, 1.0) * outerEdge +
                     vec3(1.0, 0.62, 0.11) * cellEdge +
                     vec3(0.35, 0.85, 1.0) * (diagEdge * 0.28);
      float wireA = clamp(outerEdge * 0.95 + cellEdge * 0.90 + diagEdge * 0.24, 0.0, 1.0);
      vec4 wirePremul = vec4(wireRgb * wireA, wireA);
      // Composite wireframe over dimmed ink in premultiplied alpha space.
      frag_color = wirePremul + dimmedInk * (1.0 - wirePremul.a);
    } else {
      frag_color = inkOut;
    }
  }
}
