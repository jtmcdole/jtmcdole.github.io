#version 460 core

#include <surface_math.glsl>

in vec2 a_uv; // Unit sheet UV in [0..1] x [0..1]

out vec2 v_localPos;
out vec3 v_normal;
out float v_curlS;

void main() {
  vec2 localPos = u_vert.u_sheetRect.xy + a_uv * u_vert.u_sheetRect.zw;
  SurfaceEval eval = evalSurfaceWithJacobian(localPos);
  v_localPos = localPos;
  v_normal = eval.normal;
  v_curlS = eval.curlS;
  gl_Position = eval.clipPos;
}
