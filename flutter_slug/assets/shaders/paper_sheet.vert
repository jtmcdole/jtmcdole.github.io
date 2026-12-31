#version 460 core

#include <page_curl_math.glsl>

in vec2 a_uv;

out vec2 v_pagePos;
out vec3 v_normal;
out float v_curlS;

void main() {
  vec2 pageSize = u_frame.u_pageRect.zw;
  vec2 pagePos = a_uv * pageSize;

  float curlActive = u_frame.u_curlParams.y;
  CurlSample sample3d = deformPagePoint(pagePos, curlActive);

  v_pagePos = pagePos;
  v_normal = sample3d.normal;
  v_curlS = sample3d.s;

  gl_Position = projectPagePos3(sample3d.pos3);
}
