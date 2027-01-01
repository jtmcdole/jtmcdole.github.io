#version 460 core

#include <surface_math.glsl>

// Per-cluster motion lookup table (RGBA32F, width 1024; 1x1 identity when inactive).
// Each cluster occupies 2 consecutive texels:
//   texel 0: (tx, ty, scale, rotationRadians)
//   texel 1: (tintR_or_neg1, tintG, tintB, effectiveAlpha)
uniform sampler2D u_motionTex;

in vec2 a_localPos;      // Logical-pixel quad vertex (Y-down)
in vec2 a_emCoord;       // Glyph-local em-space coordinate (Y-up)
in vec2 a_dilateDir;     // Outward dilation signs (-1/0/+1, -1/0/+1) in glyph em-space
in vec4 a_emBasis;       // (dLocalX/dEmX, dLocalY/dEmX, dLocalX/dEmY, dLocalY/dEmY)
in vec4 a_bandTransform; // (bandScaleX, bandScaleY, bandOffsetX, bandOffsetY)
in vec4 a_bandMeta;      // (bandOriginX, bandOriginY, bandCount, opticalBoostEligible)
in vec4 a_color;         // Unpremultiplied RGBA (or (1,1,1,groupOpacity) for gradients)
in vec2 a_paintCoord;    // Emoji-local em-space coordinate (Y-up) for COLRv1 gradients
in vec4 a_paintMeta;     // (paintKind, descTexelOffset, extendMode, signedInvFontSize)
in vec4 a_clusterMeta;   // (clusterIndex, pivotX, pivotY, reserved)
in vec4 a_gridCoord;     // (col, row, cols, rows) for wireframe cell overlay

out vec2 v_emCoord;
out vec2 v_paintCoord;
out vec2 v_localPos;
out vec3 v_normal;
out float v_curlS;
out vec4 v_grid;
flat out vec4 v_bandTransform;
flat out vec4 v_bandMeta;
flat out vec4 v_color;
flat out vec4 v_paintMeta;

vec2 rotateAndScale2D(vec2 v, float s, float cosA, float sinA) {
  return vec2(v.x * cosA - v.y * sinA, v.x * sinA + v.y * cosA) * s;
}

void main() {
  float invFontSize = abs(a_paintMeta.w);
  float mirrorSignX = (a_paintMeta.w < 0.0) ? -1.0 : 1.0;

  // Orthogonal per-cluster motion evaluated BEFORE surface deformation so
  // animations run at 60-120 FPS with zero mesh buffer rebuilds.
  vec4 m0 = vec4(0.0, 0.0, 1.0, 0.0);
  vec4 m1 = vec4(-1.0, 1.0, 1.0, 1.0);
  int motionCount = int(round(u_vert.u_motionHeader.y));
  if (motionCount > 0) {
    int cIdx = int(round(a_clusterMeta.x));
    if (cIdx >= 0 && cIdx < motionCount) {
      int baseCluster = int(round(u_vert.u_motionHeader.x));
      int texelIdx = (baseCluster + cIdx) * 2;
      m0 = texelFetch(u_motionTex, ivec2(texelIdx & 1023, texelIdx >> 10), 0);
      m1 = texelFetch(
        u_motionTex,
        ivec2((texelIdx + 1) & 1023, (texelIdx + 1) >> 10),
        0
      );
    }
  }

  vec2 pivot = a_clusterMeta.yz;
  vec2 trans = vec2(m0.x * mirrorSignX, m0.y);
  float cScale = max(m0.z, 0.0);
  float cRot = m0.w * mirrorSignX;
  float cosR = cos(cRot);
  float sinR = sin(cRot);
  float effectiveAlpha = clamp(m1.w, 0.0, 1.0);

  vec4 outColor = a_color;
  if (m1.x >= 0.0) {
    if (a_paintMeta.x < 0.5 && a_bandMeta.w > 0.5) {
      // Monochrome text: replace ink RGB with tintOverride and apply alpha.
      outColor = vec4(m1.rgb, effectiveAlpha);
    } else {
      // Color emojis (COLRv0, COLRv1 solid & gradients): tint multiplicatively.
      outColor = vec4(a_color.rgb * m1.rgb, a_color.a * effectiveAlpha);
    }
  } else {
    outColor.a = a_color.a * effectiveAlpha;
  }

  vec2 movedLocalPos = pivot + rotateAndScale2D(a_localPos - pivot, cScale, cosR, sinR) + trans;
  vec2 uLocal = rotateAndScale2D(a_emBasis.xy, cScale, cosR, sinR);
  vec2 vLocal = rotateAndScale2D(a_emBasis.zw, cScale, cosR, sinR);

  vec2 dilatedLocal = movedLocalPos;
  vec2 dilatedEm = a_emCoord;
  vec2 dilatedPaint = a_paintCoord;

  if (cScale > 1e-5 && effectiveAlpha > 1e-5) {
    SurfaceEval baseEval = evalSurfaceWithJacobian(movedLocalPos);

    // Analytic screen-space pixel density along the cluster-transformed em axes.
    vec2 dPixEmX = baseEval.dPixDx * uLocal.x + baseEval.dPixDy * uLocal.y;
    vec2 dPixEmY = baseEval.dPixDx * vLocal.x + baseEval.dPixDy * vLocal.y;
    float pxPerEmX = max(length(dPixEmX), 0.05);
    float pxPerEmY = max(length(dPixEmY), 0.05);

    // 0.75 physical-pixel outward dilation clamped to 2.5 logical px per axis
    // so grazing-angle glyphs never clip or blow up at the cylinder horizon.
    // Interior LOD1 seam vertices carry a_dilateDir == 0.0 so seams stay exact.
    float maxEmStepX = 2.5 / max(length(uLocal), 1.0);
    float maxEmStepY = 2.5 / max(length(vLocal), 1.0);
    vec2 dEm = a_dilateDir * vec2(
      clamp(0.75 / pxPerEmX, 0.0, maxEmStepX),
      clamp(0.75 / pxPerEmY, 0.0, maxEmStepY)
    );

    vec2 dLocalMoved = uLocal * dEm.x + vLocal * dEm.y;
    vec2 dLocalUnmoved = a_emBasis.xy * dEm.x + a_emBasis.zw * dEm.y;
    dilatedLocal = movedLocalPos + dLocalMoved;
    dilatedEm = a_emCoord + dEm;
    dilatedPaint = a_paintCoord + vec2(dLocalUnmoved.x * mirrorSignX, -dLocalUnmoved.y) * invFontSize;
  } else {
    // Collapse hidden/zero-scale clusters cleanly to pivot without NaNs.
    dilatedLocal = pivot + trans;
    outColor.a = 0.0;
  }

  SurfaceEval finalEval = evalSurfaceWithJacobian(dilatedLocal);

  v_emCoord = dilatedEm;
  v_paintCoord = dilatedPaint;
  v_localPos = dilatedLocal;
  v_normal = finalEval.normal;
  v_curlS = finalEval.curlS;
  v_grid = a_gridCoord;
  v_bandTransform = a_bandTransform;
  v_bandMeta = a_bandMeta;
  v_color = outColor;
  v_paintMeta = a_paintMeta;

  gl_Position = finalEval.clipPos;
}
