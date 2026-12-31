#version 460 core

#include <page_curl_math.glsl>

uniform sampler2D u_curveTex;
uniform sampler2D u_bandTex;

in vec2 v_emCoord;
flat in vec4 v_bandTransform;
flat in vec4 v_bandMeta;
in float v_curlS;
in vec3 v_normal;
in vec2 v_pagePos;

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

void main() {
  // Compute exact anisotropic screen-space pixel density at top level before
  // any conditional discard or branch so quad derivatives stay well-defined
  // across GLES/ANGLE/D3D11, Metal, and Vulkan.
  vec2 emsPerPixel = max(fwidth(v_emCoord), vec2(1e-5));
  vec2 pixelsPerEm = 1.0 / emsPerPixel;

  float R = max(u_frame.u_curlParams.x, 1.0);
  float curlActive = u_frame.u_curlParams.y;
  float layerMode = u_frame.u_curlParams.z;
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

  // 1. Horizontal (+X) raycast
  float xcov = 0.0;
  float xwgt = 0.0;

  uvec2 hBand = fetchBand(calcBandLoc(glyphLoc, uint(hBandIndex)));
  uint hCount = min(hBand.x, 256u);
  ivec2 hListLoc = calcBandLoc(glyphLoc, hBand.y);

  for (uint i = 0u; i < hCount; ++i) {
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
  vec4 ink = u_frame.u_inkColor;

  // Skip optical boost and lighting/shadow ALU on transparent exterior pixels
  // (~65% of glyph bounding-box area). Use if/else rather than early return so
  // SPIRV-Cross does not wrap main() (and fwidth) in a do { ... } while(false)
  // loop, which breaks quad derivatives on ANGLE/D3D11.
  if (cov <= 0.001 || ink.a <= 0.001) {
    frag_color = vec4(0.0);
  } else {
    // Optional subtle optical stem boost for crisp dark-on-light serif printing.
    if (u_frame.u_paperColor.w > 0.5) {
      cov = mix(cov, sqrt(cov), 0.22);
    }

    float light = computePaperLighting(v_pagePos, v_normal, layerMode);
    vec3 litInk = ink.rgb * mix(0.65, 1.0, light);

    float alpha = ink.a * cov;

    // Premultiplied alpha output for Flutter ui.Image compositing.
    frag_color = vec4(litInk * alpha, alpha);
  }
}
