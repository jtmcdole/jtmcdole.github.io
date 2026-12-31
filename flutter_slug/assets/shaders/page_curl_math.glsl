// Shared 3D cylindrical page-curl deformation, perspective projection,
// and analytical shadow math for paper_sheet and slug_text shaders.

const float PI = 3.14159265358979323846;

uniform FrameUniforms {
  vec4 u_viewportAndZoom; // (viewportW, viewportH, zoom, camDist)
  vec4 u_camAndFb;        // (camCenterX, camCenterY, fbWidth, fbHeight)
  vec4 u_curlGeom;        // (curlOriginX, curlOriginY, curlDirX, curlDirY)
  vec4 u_curlParams;      // (curlRadius, curlActive, layerMode, maxCurlS)
  vec4 u_pageRect;        // (pageOffsetX, pageOffsetY, pageWidth, pageHeight)
  vec4 u_inkColor;        // (r, g, b, a)
  vec4 u_paperColor;      // (r, g, b, opticalBoost)
  vec4 u_spreadParams;    // (spineOnRight, landingBlend, 0.0, 0.0)
} u_frame;

struct CurlSample {
  vec3 pos3;
  vec3 normal;
  float s;
};

// Deforms a 2D page-space coordinate onto the 3D page-curl cylinder.
// pagePos is in page-local logical pixels [0..pageWidth, 0..pageHeight] (Y-down).
CurlSample deformPagePoint(vec2 pagePos, float curlActive) {
  vec2 curlOrigin = u_frame.u_curlGeom.xy;
  vec2 curlDir = u_frame.u_curlGeom.zw;
  float R = max(u_frame.u_curlParams.x, 1.0);
  float s = dot(pagePos - curlOrigin, curlDir);

  CurlSample outSample;
  outSample.s = s;

  if (curlActive < 0.5 || s <= 0.0) {
    outSample.pos3 = vec3(pagePos, 0.0);
    outSample.normal = vec3(0.0, 0.0, 1.0);
    return outSample;
  }

  float piR = PI * R;
  if (s < piR) {
    float theta = s / R;
    float sinT = sin(theta);
    float cosT = cos(theta);
    vec2 xy = pagePos - s * curlDir + (R * sinT) * curlDir;
    float z = R * (1.0 - cosT);
    outSample.pos3 = vec3(xy, z);
    outSample.normal = vec3(-sinT * curlDir, cosT);
    return outSample;
  }

  vec2 xy = pagePos - (2.0 * s - piR) * curlDir;
  outSample.pos3 = vec3(xy, 2.0 * R);
  outSample.normal = vec3(0.0, 0.0, -1.0);
  return outSample;
}

struct CurlJacobian {
  CurlSample sample3d;
  vec2 pxPerPage; // (|dPix/dPageX|, |dPix/dPageY|)
};

// Evaluates 3D cylinder deformation once along with the closed-form local
// screen-pixel Jacobian, replacing 4x finite-difference vertex evaluations.
CurlJacobian evalCurlWithJacobian(vec2 pagePos, float curlActive) {
  vec2 curlOrigin = u_frame.u_curlGeom.xy;
  vec2 curlDir = u_frame.u_curlGeom.zw;
  float R = max(u_frame.u_curlParams.x, 1.0);
  float s = dot(pagePos - curlOrigin, curlDir);

  vec2 viewportSize = max(u_frame.u_viewportAndZoom.xy, vec2(1.0));
  vec2 fbSize = max(u_frame.u_camAndFb.zw, vec2(1.0));
  float zoom = u_frame.u_viewportAndZoom.z;

  CurlJacobian outJac;
  outJac.sample3d.s = s;

  // Fast path for planar sheets (Layer 1 background or uncurled Layer 2):
  // pos3.z == 0, w == 1, zero trig calls.
  if (curlActive < 0.5) {
    outJac.sample3d.pos3 = vec3(pagePos, 0.0);
    outJac.sample3d.normal = vec3(0.0, 0.0, 1.0);
    outJac.pxPerPage = zoom * (fbSize / viewportSize);
    return outJac;
  }

  vec3 dPosX;
  vec3 dPosY;
  float piR = PI * R;

  if (s <= 0.0) {
    outJac.sample3d.pos3 = vec3(pagePos, 0.0);
    outJac.sample3d.normal = vec3(0.0, 0.0, 1.0);
    dPosX = vec3(1.0, 0.0, 0.0);
    dPosY = vec3(0.0, 1.0, 0.0);
  } else if (s < piR) {
    float theta = s / R;
    float sinT = sin(theta);
    float cosT = cos(theta);
    vec2 xy = pagePos + (R * sinT - s) * curlDir;
    float z = R * (1.0 - cosT);
    outJac.sample3d.pos3 = vec3(xy, z);
    outJac.sample3d.normal = vec3(-sinT * curlDir, cosT);
    float cMinus1 = cosT - 1.0;
    dPosX = vec3(vec2(1.0, 0.0) + (cMinus1 * curlDir.x) * curlDir, sinT * curlDir.x);
    dPosY = vec3(vec2(0.0, 1.0) + (cMinus1 * curlDir.y) * curlDir, sinT * curlDir.y);
  } else {
    vec2 xy = pagePos - (2.0 * s - piR) * curlDir;
    outJac.sample3d.pos3 = vec3(xy, 2.0 * R);
    outJac.sample3d.normal = vec3(0.0, 0.0, -1.0);
    dPosX = vec3(vec2(1.0, 0.0) - (2.0 * curlDir.x) * curlDir, 0.0);
    dPosY = vec3(vec2(0.0, 1.0) - (2.0 * curlDir.y) * curlDir, 0.0);
  }

  float camDist = max(u_frame.u_viewportAndZoom.w, 200.0);
  vec2 relXY = u_frame.u_pageRect.xy + outJac.sample3d.pos3.xy - u_frame.u_camAndFb.xy;
  float rawW = (camDist - outJac.sample3d.pos3.z) / camDist;
  float w = max(rawW, 0.15);
  float invW = 1.0 / w;
  float zPerspFactor = (rawW > 0.15) ? (invW / camDist) : 0.0;

  vec2 scaleXY = vec2(
    (zoom * fbSize.x * invW) / viewportSize.x,
    -(zoom * fbSize.y * invW) / viewportSize.y
  );
  vec2 dPixX = scaleXY * (dPosX.xy + relXY * (dPosX.z * zPerspFactor));
  vec2 dPixY = scaleXY * (dPosY.xy + relXY * (dPosY.z * zPerspFactor));
  outJac.pxPerPage = vec2(length(dPixX), length(dPixY));
  return outJac;
}

// Projects a 3D page-space point into clip space with perspective foreshortening
// and Crispness Inspector zoom centered around u_camCenter.
vec4 projectPagePos3(vec3 pos3) {
  vec2 pageOffset = u_frame.u_pageRect.xy;
  vec2 viewportSize = max(u_frame.u_viewportAndZoom.xy, vec2(1.0));
  float zoom = u_frame.u_viewportAndZoom.z;
  float camDist = max(u_frame.u_viewportAndZoom.w, 200.0);
  vec2 camCenter = u_frame.u_camAndFb.xy;

  vec2 worldXY = pageOffset + pos3.xy;
  vec2 relXY = worldXY - camCenter;
  float w = max((camDist - pos3.z) / camDist, 0.15);

  vec2 ndcXY = vec2(
    (relXY.x * zoom) / (0.5 * viewportSize.x),
    -(relXY.y * zoom) / (0.5 * viewportSize.y)
  );
  float depth = clamp(0.85 - pos3.z * 0.001, 0.01, 0.99);
  return vec4(ndcXY, depth * w, w);
}

// Computes continuous analytical drop-shadow & crease ambient occlusion in [0.48..1.0].
float computeCurlShadow(vec2 pagePos, float layerMode) {
  float R = max(u_frame.u_curlParams.x, 1.0);
  float maxCurlS = u_frame.u_curlParams.w;
  if (maxCurlS <= 0.5) {
    return 1.0;
  }

  vec2 curlOrigin = u_frame.u_curlGeom.xy;
  vec2 curlDir = u_frame.u_curlGeom.zw;
  float s = dot(pagePos - curlOrigin, curlDir);
  float liftStrength = clamp(maxCurlS / (R * 1.25), 0.0, 1.0);

  if (layerMode < 0.5) {
    // Layer 1: Background revealed page N+1 underneath the curling cylinder.
    float shadowSpan = R * 1.65;
    float d = max(s - R * 0.35, 0.0);
    float t = clamp(d / max(shadowSpan, 1.0), 0.0, 1.0);
    float smoothFalloff = t * t * (3.0 - 2.0 * t);
    return mix(1.0 - 0.38 * liftStrength, 1.0, smoothFalloff);
  }

  if (layerMode < 1.5) {
    // Layer 2: Foreground page N front face (s <= pi*R/2).
    // Continuous across s = 0: flat region receives flap + crease shadow,
    // and inner curling tunnel (s > 0) darkens further under the fold.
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

    if (s <= 0.0 || u_frame.u_curlParams.y < 0.5) {
      return baseShadow;
    }

    // Inner curl pocket (0 < s <= pi*R/2): curls into shadow beneath the fold.
    float u = clamp(s / (0.5 * PI * R), 0.0, 1.0);
    return mix(baseShadow, baseShadow * 0.68, u * u);
  }

  // Layer 3: Overturned verso flap (s > pi*R/2).
  // Gently darker along the outer cylinder roll, settling smoothly to full
  // flat illumination as landingBlend -> 1 in 2-up spread mode.
  float piR = PI * R;
  float rollT = clamp((s - 0.5 * piR) / max(0.5 * piR, 1e-4), 0.0, 1.0);
  float rollShadow = mix(0.76, 0.92, rollT * (2.0 - rollT));
  float landingBlend = clamp(u_frame.u_spreadParams.y, 0.0, 1.0);
  return mix(rollShadow, 1.0, landingBlend);
}

// Computes matte book-paper lighting (overhead reading lamp + spine AO + curl shadow).
float computePaperLighting(vec2 pagePos, vec3 normal, float layerMode) {
  vec3 N = normalize(normal);
  if (layerMode > 1.5) {
    // Layer 3 views the back/verso side of the turning leaf.
    N = -N;
  }

  // Overhead reading light slightly tilted from upper-front so curling away
  // into the fold naturally darkens rather than creating a bright hot spot.
  vec3 lightDir = normalize(vec3(0.06, -0.14, 0.988));
  float ndotl = clamp(dot(N, lightDir), 0.0, 1.0);
  float diffuse = 0.74 + 0.26 * ndotl;

  // Book-spine gutter shading along the bound edge (left edge for right-hand
  // pages, right edge for left-hand pages).
  float pageW = max(u_frame.u_pageRect.z, 1.0);
  float spineDist = (u_frame.u_spreadParams.x > 0.5)
      ? (pageW - pagePos.x)
      : pagePos.x;
  float spineT = clamp(spineDist / (pageW * 0.09), 0.0, 1.0);
  float spineAO = mix(0.86, 1.0, spineT * spineT * (3.0 - 2.0 * spineT));

  // Layer 3 verso side sits slightly warmer/dimmer mid-turn, easing to 1.0
  // as it settles flat onto the opposite half of a 2-up spread.
  float landingBlend = clamp(u_frame.u_spreadParams.y, 0.0, 1.0);
  float versoFactor = (layerMode > 1.5) ? mix(0.94, 1.0, landingBlend) : 1.0;
  float shadow = computeCurlShadow(pagePos, layerMode);

  return diffuse * spineAO * versoFactor * shadow;
}
