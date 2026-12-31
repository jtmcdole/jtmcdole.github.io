#version 460 core

#include <page_curl_math.glsl>

in vec2 v_pagePos;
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

void main() {
  // Compute page-space derivative at top level before conditional discard.
  vec2 pageFwidth = fwidth(v_pagePos);
  float pxPerPage = 1.0 / max(max(pageFwidth.x, pageFwidth.y), 1e-4);

  float R = max(u_frame.u_curlParams.x, 1.0);
  float curlActive = u_frame.u_curlParams.y;
  float layerMode = u_frame.u_curlParams.z;
  float horizonS = 0.5 * PI * R;

  if (curlActive > 0.5) {
    if (layerMode > 0.5 && layerMode < 1.5) {
      // Layer 2: foreground front face of turning page.
      if (v_curlS > horizonS) {
        discard;
      }
    } else if (layerMode > 1.5) {
      // Layer 3: overturned back/verso flap of turning page.
      if (v_curlS <= horizonS) {
        discard;
      }
    }
  }

  vec3 basePaper = u_frame.u_paperColor.rgb;

  // Smooth bilinear 2-octave paper fiber grain anchored to page coordinates:
  // coarse weave stays block-free at 1x..6x; fine paper tooth fades in only
  // when zoomed so 1x curls stay shimmer-free.
  float coarseGrain = smoothPaperNoise(v_pagePos * 0.45);
  float fineWeight = smoothstep(1.2, 4.0, pxPerPage);
  float fineGrain = (fineWeight > 0.001)
      ? smoothPaperNoise(v_pagePos * 2.2)
      : 0.5;
  float grain = mix(coarseGrain, fineGrain, 0.45 * fineWeight);
  basePaper *= (0.992 + 0.016 * grain);

  float light = computePaperLighting(v_pagePos, v_normal, layerMode);

  // Subtle matte-satin ridge lift strictly on the curved outer cylinder crest
  // of Layer 3 (fades out as the page settles flat in 2-up spread mode).
  float ridgeSheen = 0.0;
  float landingBlend = clamp(u_frame.u_spreadParams.y, 0.0, 1.0);
  if (curlActive > 0.5 && layerMode > 1.5 && v_curlS < PI * R) {
    float theta = clamp(v_curlS / R, 0.5 * PI, PI);
    float crest = sin((theta - 0.5 * PI) * 2.0); // peaks gently mid-roll, 0 at ends
    ridgeSheen = max(crest, 0.0) * 0.022 * (1.0 - landingBlend);
  }

  // Crisp subtle paper border vignette (1.5px edge bevel).
  vec2 pageSize = max(u_frame.u_pageRect.zw, vec2(1.0));
  float edgeDist = min(
    min(v_pagePos.x, pageSize.x - v_pagePos.x),
    min(v_pagePos.y, pageSize.y - v_pagePos.y)
  );
  float edgeShade = mix(0.92, 1.0, smoothstep(0.0, 2.5, edgeDist));

  vec3 color = clamp(basePaper * (light + ridgeSheen) * edgeShade, 0.0, 1.0);
  frag_color = vec4(color, 1.0);
}
