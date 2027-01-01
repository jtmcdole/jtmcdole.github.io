#version 460 core

#include <surface_math.glsl>

// Per-cluster motion lookup table (RGBA32F, width 1024; 1x1 identity when inactive).
uniform sampler2D u_motionTex;

in vec2 a_localPos;    // Logical-pixel quad vertex (Y-down)
in vec2 a_uv;          // Normalized atlas UV in [0..1]
in vec4 a_tint;        // Unpremultiplied RGBA tint/opacity
in vec4 a_clusterMeta; // (clusterIndex, pivotX, pivotY, mirrorSignX)
in vec4 a_gridCoord;   // (col, row, cols, rows) for wireframe overlay

out vec2 v_uv;
out vec2 v_localPos;
out vec3 v_normal;
out float v_curlS;
out vec4 v_grid;
flat out vec4 v_tint;

vec2 rotateAndScale2D(vec2 v, float s, float cosA, float sinA) {
  return vec2(v.x * cosA - v.y * sinA, v.x * sinA + v.y * cosA) * s;
}

void main() {
  float mirrorSignX = (a_clusterMeta.w < 0.0) ? -1.0 : 1.0;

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

  vec4 outTint = a_tint;
  if (m1.x >= 0.0) {
    outTint = vec4(a_tint.rgb * m1.rgb, a_tint.a * effectiveAlpha);
  } else {
    outTint.a = a_tint.a * effectiveAlpha;
  }

  vec2 movedLocalPos = (cScale > 1e-5 && effectiveAlpha > 1e-5)
    ? (pivot + rotateAndScale2D(a_localPos - pivot, cScale, cosR, sinR) + trans)
    : (pivot + trans);
  if (cScale <= 1e-5 || effectiveAlpha <= 1e-5) {
    outTint.a = 0.0;
  }

  SurfaceEval eval = evalSurfaceWithJacobian(movedLocalPos);
  v_uv = a_uv;
  v_localPos = movedLocalPos;
  v_normal = eval.normal;
  v_curlS = eval.curlS;
  v_grid = a_gridCoord;
  v_tint = outTint;
  gl_Position = eval.clipPos;
}
