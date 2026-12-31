#version 460 core

#include <page_curl_math.glsl>

in vec2 a_pagePos;
in vec2 a_emCoord;
in vec2 a_dilateDir;
in vec2 a_glyphMetrics;  // (fontSizePx, mirrorSign: +1 normal, -1 verso)
in vec4 a_bandTransform; // (bandScaleX, bandScaleY, bandOffsetX, bandOffsetY)
in vec4 a_bandMeta;      // (bandOriginX, bandOriginY, bandCount, flags)

out vec2 v_emCoord;
flat out vec4 v_bandTransform;
flat out vec4 v_bandMeta;
out float v_curlS;
out vec3 v_normal;
out vec2 v_pagePos;

void main() {
  float curlActive = u_frame.u_curlParams.y;
  float fontSizePx = max(a_glyphMetrics.x, 1.0);
  float mirrorSign = (a_glyphMetrics.y < 0.0) ? -1.0 : 1.0;

  // Closed-form local projected Jacobian for ~0.75 device-pixel outward
  // dilation so grazing-angle glyphs on the curl horizon never clip.
  CurlJacobian jac = evalCurlWithJacobian(a_pagePos, curlActive);
  float pxPerPageX = max(jac.pxPerPage.x, 0.2);
  float pxPerPageY = max(jac.pxPerPage.y, 0.2);

  // Outward dilation in logical page pixels (clamped to prevent horizon blowup).
  float dilatePageX = (a_dilateDir.x * mirrorSign) * clamp(0.75 / pxPerPageX, 0.0, 2.5);
  // emY is Y-up while pageY is Y-down, so negate a_dilateDir.y for pageY.
  float dilatePageY = -a_dilateDir.y * clamp(0.75 / pxPerPageY, 0.0, 2.5);

  vec2 dilatedPagePos = a_pagePos + vec2(dilatePageX, dilatePageY);
  vec2 dilatedEmCoord = a_emCoord + vec2(dilatePageX * mirrorSign, -dilatePageY) / fontSizePx;

  CurlSample finalSample;
  if (curlActive < 0.5) {
    finalSample.pos3 = vec3(dilatedPagePos, 0.0);
    finalSample.normal = vec3(0.0, 0.0, 1.0);
    finalSample.s = dot(dilatedPagePos - u_frame.u_curlGeom.xy, u_frame.u_curlGeom.zw);
  } else {
    finalSample = deformPagePoint(dilatedPagePos, curlActive);
  }

  v_emCoord = dilatedEmCoord;
  v_bandTransform = a_bandTransform;
  v_bandMeta = a_bandMeta;
  v_curlS = finalSample.s;
  v_normal = finalSample.normal;
  v_pagePos = dilatedPagePos;

  gl_Position = projectPagePos3(finalSample.pos3);
}
