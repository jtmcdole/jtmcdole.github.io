#version 460 core

#include <surface_math.glsl>

in vec2 a_localPos; // Logical-pixel vertex on the surface (Y-down)
in vec4 a_color;    // Unpremultiplied RGBA decoration color

out vec2 v_localPos;
out vec3 v_normal;
out float v_curlS;
flat out vec4 v_color;

void main() {
  SurfaceEval eval = evalSurfaceWithJacobian(a_localPos);
  v_localPos = a_localPos;
  v_normal = eval.normal;
  v_curlS = eval.curlS;
  v_color = a_color;
  gl_Position = eval.clipPos;
}
