#version 460 core

const float PI = 3.14159265358979323846;

uniform SheetFragUniforms {
  vec4 u_sheetColor;   // (r, g, b, a) unpremultiplied base sheet color
  vec4 u_borderColor;  // (r, g, b, a) unpremultiplied border color
  vec4 u_sheetRect;    // (rectX, rectY, rectW, rectH)
  vec4 u_sheetStyle;   // (cornerRadius, borderWidth, shadingStrength, specularIntensity)
  vec4 u_curlGeom;     // (foldOriginX, foldOriginY, dirX, dirY)
  vec4 u_curlParams;   // (radius, curlActive, layerMode, maxCurlS)
  vec4 u_spreadParams; // (spineX, gutterStrength, landingBlend, paperGrainIntensity)
} u_sheetFrag;

in vec2 v_localPos;
in vec3 v_normal;
in float v_curlS;

out vec4 frag_color;

float paperHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float smoothPaperNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = paperHash(i);
  float b = paperHash(i + vec2(1.0, 0.0));
  float c = paperHash(i + vec2(0.0, 1.0));
  float d = paperHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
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

void main() {
  // Hoist screen-space derivatives to top of main() before any conditional discard.
  vec2 localFw = fwidth(v_localPos);
  float pxPerPage = 1.0 / max(max(localFw.x, localFw.y), 1e-4);

  vec2 halfSize = max(u_sheetFrag.u_sheetRect.zw * 0.5, vec2(0.5));
  vec2 center = u_sheetFrag.u_sheetRect.xy + halfSize;
  float maxCorner = min(halfSize.x, halfSize.y);
  float cornerR = clamp(u_sheetFrag.u_sheetStyle.x, 0.0, maxCorner);
  vec2 q = abs(v_localPos - center) - (halfSize - vec2(cornerR));
  float sdf = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - cornerR;

  float R = max(u_sheetFrag.u_curlParams.x, 1.0);
  float curlActive = u_sheetFrag.u_curlParams.y;
  float layerMode = u_sheetFrag.u_curlParams.z;
  float maxCurlS = u_sheetFrag.u_curlParams.w;
  float horizonS = 0.5 * PI * R;

  if (sdf > 0.0) {
    discard;
  }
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

  vec3 baseRgb = u_sheetFrag.u_sheetColor.rgb;
  float baseAlpha = u_sheetFrag.u_sheetColor.a;
  float borderW = max(u_sheetFrag.u_sheetStyle.y, 0.0);
  float shadingStrength = clamp(u_sheetFrag.u_sheetStyle.z, 0.0, 1.0);
  float specularIntensity = clamp(u_sheetFrag.u_sheetStyle.w, 0.0, 1.0);

  float spineX = u_sheetFrag.u_spreadParams.x;
  float gutterStrength = clamp(u_sheetFrag.u_spreadParams.y, 0.0, 1.0);
  float landingBlend = clamp(u_sheetFrag.u_spreadParams.z, 0.0, 1.0);
  float paperGrainIntensity = clamp(u_sheetFrag.u_spreadParams.w, 0.0, 1.0);

  if (paperGrainIntensity > 0.001) {
    // Smooth Hermite bilinear 2-octave paper fiber grain anchored to sheet
    // coordinates: coarse weave stays block-free at 1x..6x; fine paper tooth
    // fades in only when zoomed so 1x curls remain shimmer-free.
    vec2 sheetPos = v_localPos - u_sheetFrag.u_sheetRect.xy;
    float coarseGrain = smoothPaperNoise(sheetPos * 0.45);
    float fineWeight = smoothstep(1.2, 4.0, pxPerPage);
    float fineGrain = (fineWeight > 0.001)
      ? smoothPaperNoise(sheetPos * 2.2)
      : 0.5;
    float grain = mix(coarseGrain, fineGrain, 0.45 * fineWeight);
    baseRgb *= mix(1.0, 0.992 + 0.016 * grain, paperGrainIntensity);
  }

  if (borderW > 0.001 && u_sheetFrag.u_borderColor.a > 0.001) {
    float edgePx = max(max(localFw.x, localFw.y), 0.5);
    float borderMask = smoothstep(-borderW - edgePx, -borderW + edgePx * 0.25, sdf);
    baseRgb = mix(
      baseRgb,
      u_sheetFrag.u_borderColor.rgb,
      borderMask * u_sheetFrag.u_borderColor.a
    );
  }

  float sheetW = max(u_sheetFrag.u_sheetRect.z, 1.0);
  float spineT = clamp(abs(v_localPos.x - spineX) / (sheetW * 0.09), 0.0, 1.0);
  float spineAO = mix(1.0 - 0.14 * gutterStrength, 1.0, spineT * spineT * (3.0 - 2.0 * spineT));

  vec3 litRgb = baseRgb;
  if (maxCurlS > 0.5 || gutterStrength > 0.001) {
    vec3 N = normalize(v_normal);
    if (layerMode > 1.5) {
      N = -N;
    }
    vec3 L = normalize(vec3(0.06, -0.14, 0.988));
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float diffuse = 0.74 + 0.26 * ndotl;
    float shadow = computeCurlShadow(
      v_localPos,
      u_sheetFrag.u_curlGeom,
      u_sheetFrag.u_curlParams,
      landingBlend
    );
    float versoFactor = (layerMode > 1.5 && gutterStrength > 0.001)
      ? mix(0.94, 1.0, landingBlend)
      : 1.0;

    float ridgeSheen = 0.0;
    if (curlActive > 0.5 && layerMode > 1.5 && v_curlS < PI * R) {
      float theta = clamp(v_curlS / R, 0.5 * PI, PI);
      float crest = sin((theta - 0.5 * PI) * 2.0);
      ridgeSheen = max(crest, 0.0) * 0.038 * (1.0 - landingBlend);
    }

    float edgeShade = (borderW <= 0.001)
      ? mix(0.93, 1.0, smoothstep(0.0, 2.5, -sdf))
      : 1.0;

    litRgb = clamp(
      baseRgb * (diffuse * spineAO * versoFactor * shadow + ridgeSheen) * edgeShade,
      0.0,
      1.0
    );
  } else if (shadingStrength > 0.001 || specularIntensity > 0.001) {
    vec3 N = normalize(v_normal);
    if (N.z < 0.0) {
      N = -N;
    }
    vec3 L = normalize(vec3(-0.28, -0.35, 0.89));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float spec = pow(max(dot(N, H), 0.0), 24.0) * specularIntensity;
    litRgb = clamp(
      baseRgb * mix(1.0, 0.72 + 0.34 * ndotl, shadingStrength) + vec3(spec * 0.26),
      0.0,
      1.0
    );
  }

  frag_color = vec4(litRgb * baseAlpha, baseAlpha);
}
