// Shared surface deformation and analytic screen-space Jacobian math for
// flutter_slug vertex shaders (slug_text.vert, emoji_sprite.vert,
// sheet_surface.vert, decor_quad.vert).
//
// Deformer kind dispatch (u_vert.u_deformerHeader.x):
//   0.0 = SlugFlatDeformer          (LOD0 1x1 quad)
//   1.0 = SlugPlanar3DDeformer      (LOD0 1x1 quad, projective Matrix4 homography)
//   2.0 = SlugCylinderFoldDeformer  (LOD1 4x1 strip, cylindrical fold + flap)
//   3.0 = SlugCurvedSurfaceDeformer (LOD1 4x1 strip, concave/convex XR panel)
//   4.0 = SlugWaveRibbonDeformer    (LOD1 4x2 grid, traveling sinusoidal ribbon)

const float PI = 3.14159265358979323846;

uniform VertUniforms {
  mat4 u_planarTransform; // bytes   0..63: 4x4 projective transform (kind == 1)
  vec4 u_viewportAndFb;   // bytes  64..79: (logicalW, logicalH, physW, physH)
  vec4 u_deformerHeader;  // bytes  80..95: (kind, auxFlag, waveZMult, reserved)
  vec4 u_deformerParams;  // bytes  96..111: deformer-specific parameters
  vec4 u_deformerExtra;   // bytes 112..127: fold (originX, originY, dirX, dirY)
  vec4 u_sheetRect;       // bytes 128..143: (rectX, rectY, rectW, rectH)
  vec4 u_motionHeader;    // bytes 144..159: (baseCluster, clusterCount, 0.0, camDist)
  vec4 u_camera;          // bytes 160..175: (camCenterX, camCenterY, zoom, reserved)
} u_vert;

struct SurfaceEval {
  vec4 clipPos;
  vec3 normal;
  vec2 dPixDx; // Physical screen-pixel derivative w.r.t. localPos.x
  vec2 dPixDy; // Physical screen-pixel derivative w.r.t. localPos.y
  float curlS; // Signed distance along fold axis (0.0 for non-cylinder)
};

// Projects a homogeneous logical-pixel point into clip space while preserving
// perspective w for hardware perspective-correct varying interpolation.
vec4 projectHomogeneousLogical(vec4 h) {
  vec2 viewport = max(u_vert.u_viewportAndFb.xy, vec2(1.0));
  vec2 camCenter = u_vert.u_camera.xy;
  float zoom = max(u_vert.u_camera.z + u_vert.u_camera.w * 0.0, 1e-4);
  float w = max(h.w, 1e-3);
  vec2 rel = h.xy - camCenter * w;
  float clipX = (rel.x * zoom) / (0.5 * viewport.x);
  float clipY = -(rel.y * zoom) / (0.5 * viewport.y);
  float ndcZ = clamp(0.5 + (h.z / w) * 0.0005, 0.01, 0.99);
  return vec4(clipX, clipY, ndcZ * w, w);
}

// Projects a 3D logical-space point pos3 (origin top-left, Y-down, +Z toward
// viewer) through a centered perspective camera at distance camDist, together
// with the exact quotient-rule physical screen-pixel Jacobian.
SurfaceEval projectSurfacePos3WithJacobian(
  vec3 pos3,
  vec3 dPosX,
  vec3 dPosY,
  vec3 normal,
  float curlS,
  vec2 viewport,
  vec2 dpr,
  float camDist
) {
  vec2 camCenter = u_vert.u_camera.xy;
  float zoom = max(u_vert.u_camera.z + u_vert.u_camera.w * 0.0, 1e-4);
  vec2 relXY = pos3.xy - camCenter;
  float d = max(camDist, 200.0);
  float rawW = (d - pos3.z) / d;
  float w = max(rawW, 0.15);
  float invW = 1.0 / w;
  float zPerspFactor = (rawW > 0.15) ? (invW / d) : 0.0;

  vec2 ndcXY = vec2(
    (relXY.x * zoom) / (0.5 * viewport.x),
    -(relXY.y * zoom) / (0.5 * viewport.y)
  );
  float ndcZ = clamp(0.5 - pos3.z * 0.0004, 0.01, 0.99);

  vec2 scaleXY = (dpr * zoom) * invW;
  vec2 dPixDx = scaleXY * (dPosX.xy + relXY * (dPosX.z * zPerspFactor));
  vec2 dPixDy = scaleXY * (dPosY.xy + relXY * (dPosY.z * zPerspFactor));

  SurfaceEval outEval;
  outEval.clipPos = vec4(ndcXY, ndcZ * w, w);
  outEval.normal = normal;
  outEval.dPixDx = dPixDx;
  outEval.dPixDy = dPixDy;
  outEval.curlS = curlS;
  return outEval;
}

// Evaluates surface position, normal, and closed-form screen-pixel Jacobian
// for a 2D logical-pixel point localPos (origin top-left, Y-down).
SurfaceEval evalSurfaceWithJacobian(vec2 localPos) {
  vec2 viewport = max(u_vert.u_viewportAndFb.xy, vec2(1.0));
  vec2 fbSize = max(u_vert.u_viewportAndFb.zw, vec2(1.0));
  vec2 dpr = fbSize / viewport;
  float zoom = max(u_vert.u_camera.z + u_vert.u_camera.w * 0.0, 1e-4);
  float kind = u_vert.u_deformerHeader.x;
  float camDist = u_vert.u_motionHeader.w;

  SurfaceEval result;
  if (kind < 0.5) {
    // SlugFlatDeformer fast path: identity 2D surface.
    vec4 h = vec4(localPos.x, localPos.y, 0.0, 1.0);
    result.clipPos = projectHomogeneousLogical(h);
    result.normal = vec3(0.0, 0.0, 1.0);
    result.dPixDx = vec2(dpr.x * zoom, 0.0);
    result.dPixDy = vec2(0.0, dpr.y * zoom);
    result.curlS = 0.0;
  } else if (kind < 1.5) {
    // SlugPlanar3DDeformer: exact projective homography + analytic quotient-rule
    // screen-pixel Jacobian for 0.75px outward dilation at grazing angles.
    vec4 h = u_vert.u_planarTransform * vec4(localPos.x, localPos.y, 0.0, 1.0);
    vec4 c0 = u_vert.u_planarTransform[0];
    vec4 c1 = u_vert.u_planarTransform[1];
    float w = max(h.w, 1e-3);
    float invW = 1.0 / w;
    vec3 p3 = h.xyz * invW;

    vec2 dLogDx = (c0.xy - p3.xy * c0.w) * invW;
    vec2 dLogDy = (c1.xy - p3.xy * c1.w) * invW;

    vec3 dp3Dx = (c0.xyz - p3 * c0.w) * invW;
    vec3 dp3Dy = (c1.xyz - p3 * c1.w) * invW;
    vec3 rawNormal = cross(dp3Dx, dp3Dy);
    float nLen = length(rawNormal);

    result.clipPos = projectHomogeneousLogical(h);
    result.normal = (nLen > 1e-6) ? (rawNormal / nLen) : vec3(0.0, 0.0, 1.0);
    result.dPixDx = dLogDx * (dpr * zoom);
    result.dPixDy = dLogDy * (dpr * zoom);
    result.curlS = 0.0;
  } else if (kind < 2.5) {
    // SlugCylinderFoldDeformer: piecewise C1 cylindrical roll + overturned flap.
    float R = max(u_vert.u_deformerParams.x, 1.0);
    float curlActive = u_vert.u_deformerParams.y;
    vec2 foldOrigin = u_vert.u_deformerExtra.xy;
    vec2 foldDir = u_vert.u_deformerExtra.zw;
    float s = dot(localPos - foldOrigin, foldDir);
    float piR = PI * R;

    vec3 pos3;
    vec3 normal;
    vec3 dPosX;
    vec3 dPosY;
    if (curlActive < 0.5 || s <= 0.0) {
      pos3 = vec3(localPos, 0.0);
      normal = vec3(0.0, 0.0, 1.0);
      dPosX = vec3(1.0, 0.0, 0.0);
      dPosY = vec3(0.0, 1.0, 0.0);
    } else if (s < piR) {
      float theta = s / R;
      float sinT = sin(theta);
      float cosT = cos(theta);
      vec2 xy = localPos + (R * sinT - s) * foldDir;
      float z = R * (1.0 - cosT);
      pos3 = vec3(xy, z);
      normal = vec3(-sinT * foldDir, cosT);
      float cMinus1 = cosT - 1.0;
      dPosX = vec3(vec2(1.0, 0.0) + (cMinus1 * foldDir.x) * foldDir, sinT * foldDir.x);
      dPosY = vec3(vec2(0.0, 1.0) + (cMinus1 * foldDir.y) * foldDir, sinT * foldDir.y);
    } else {
      vec2 xy = localPos - (2.0 * s - piR) * foldDir;
      pos3 = vec3(xy, 2.0 * R);
      normal = vec3(0.0, 0.0, -1.0);
      dPosX = vec3(vec2(1.0, 0.0) - (2.0 * foldDir.x) * foldDir, 0.0);
      dPosY = vec3(vec2(0.0, 1.0) - (2.0 * foldDir.y) * foldDir, 0.0);
    }

    result = projectSurfacePos3WithJacobian(
      pos3,
      dPosX,
      dPosY,
      normal,
      s,
      viewport,
      dpr,
      camDist
    );
  } else if (kind < 3.5) {
    // SlugCurvedSurfaceDeformer: concave/convex cylindrical or toroidal XR panel.
    float arcX = u_vert.u_deformerParams.y;
    float vertCurv = u_vert.u_deformerParams.z;
    float depthOff = u_vert.u_deformerParams.w;
    vec2 rectSpan = max(u_vert.u_sheetRect.zw, vec2(1.0));
    vec2 rectCenter = u_vert.u_sheetRect.xy + rectSpan * 0.5;
    float u = localPos.x - rectCenter.x;
    float v = localPos.y - rectCenter.y;

    float px = localPos.x;
    float zx = 0.0;
    float cosPhi = 1.0;
    float sinPhi = 0.0;
    if (abs(arcX) > 1e-4) {
      float phi = (u / rectSpan.x) * arcX;
      sinPhi = sin(phi);
      cosPhi = cos(phi);
      float invK = rectSpan.x / arcX;
      px = rectCenter.x + invK * sinPhi;
      zx = invK * (1.0 - cosPhi);
    }

    float arcY = clamp(vertCurv * 2.5, -PI, PI);
    float py = localPos.y;
    float zy = 0.0;
    float cosPsi = 1.0;
    float sinPsi = 0.0;
    if (abs(arcY) > 1e-4) {
      float psi = (v / rectSpan.y) * arcY;
      sinPsi = sin(psi);
      cosPsi = cos(psi);
      float invKy = rectSpan.y / arcY;
      py = rectCenter.y + invKy * sinPsi;
      zy = invKy * (1.0 - cosPsi);
    }

    vec3 pos3 = vec3(px, py, depthOff + zx + zy);
    vec3 dPosX = vec3(cosPhi, 0.0, sinPhi);
    vec3 dPosY = vec3(0.0, cosPsi, sinPsi);
    vec3 rawNormal = vec3(
      -sinPhi * cosPsi,
      -cosPhi * sinPsi,
      cosPhi * cosPsi
    );
    float nLen = length(rawNormal);
    vec3 normal = (nLen > 1e-6) ? (rawNormal / nLen) : vec3(0.0, 0.0, 1.0);

    result = projectSurfacePos3WithJacobian(
      pos3,
      dPosX,
      dPosY,
      normal,
      0.0,
      viewport,
      dpr,
      camDist
    );
  } else {
    // SlugWaveRibbonDeformer: traveling sinusoidal ribbon with analytic slope
    // derivative k*A*cos(k*u + phase) and exact orthogonal surface normal.
    float amp = u_vert.u_deformerParams.x;
    float wavelength = max(u_vert.u_deformerParams.y, 1.0);
    float phase = u_vert.u_deformerParams.z;
    float angle = u_vert.u_deformerParams.w;
    float zMult = u_vert.u_deformerHeader.z;
    vec2 rectSpan = max(u_vert.u_sheetRect.zw, vec2(1.0));
    vec2 rectCenter = u_vert.u_sheetRect.xy + rectSpan * 0.5;

    vec2 wDir = vec2(cos(angle), sin(angle));
    vec2 wPerp = vec2(-wDir.y, wDir.x);
    float uCoord = dot(localPos - rectCenter, wDir);
    float k = (2.0 * PI) / wavelength;
    float eta = k * uCoord + phase;
    float sinE = sin(eta);
    float cosE = cos(eta);

    float ampZ = amp * zMult;
    vec2 xy = localPos + (amp * sinE) * wPerp;
    float z = ampZ * sinE;
    float g = k * amp * cosE;
    float gz = k * ampZ * cosE;

    vec3 dPosX = vec3(vec2(1.0, 0.0) + (g * wDir.x) * wPerp, gz * wDir.x);
    vec3 dPosY = vec3(vec2(0.0, 1.0) + (g * wDir.y) * wPerp, gz * wDir.y);
    vec3 normal = normalize(vec3(-gz * wDir, 1.0));

    result = projectSurfacePos3WithJacobian(
      vec3(xy, z),
      dPosX,
      dPosY,
      normal,
      0.0,
      viewport,
      dpr,
      camDist
    );
  }
  return result;
}
