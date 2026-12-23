const int CLOUD_OCTAVES = 4;
const float CLOUD_LACUNARITY = 2.08;
const float CLOUD_GAIN = 0.5;
const float TIME_SCALE = 0.045;

float cloud(vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < CLOUD_OCTAVES; i++) {
    value += amplitude * noise(p);
    p *= CLOUD_LACUNARITY;
    amplitude *= CLOUD_GAIN;
  }
  return value;
}

void main() {
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * WIDESCREEN_RATIO, uv.y);
  float t = uTimeFast * TIME_SCALE;
  mat2 rotation = audioRot(audioGate(uFlow * 0.45));
  vec2 q = rotation * (p - 0.5) + 0.5;
  vec2 drift = vec2(t, -t * 0.65);

  float n1 = cloud(q * 1.25 + drift);
  float n2 = cloud(q * 1.85 - drift * 1.25 + vec2(4.2, 1.7));
  float n3 = cloud(q * 2.45 + vec2(-1.8, 3.1) + drift * 0.55);

  vec3 slate = vec3(0.065, 0.095, 0.175);
  vec3 teal = vec3(0.045, 0.145, 0.165);
  vec3 violet = vec3(0.125, 0.075, 0.185);
  vec3 rose = vec3(0.22, 0.10, 0.13);
  vec3 sky = vec3(0.17, 0.27, 0.34);

  vec3 color = mix(slate, teal, smoothstep(0.30, 0.72, n1));
  color = mix(color, violet, smoothstep(0.32, 0.78, n2) * 0.85);
  color = mix(color, rose, smoothstep(0.52, 0.88, n3) * 0.38);
  color = mix(color, sky, smoothstep(0.58, 0.92, n1 * 0.6 + n2 * 0.4) * 0.38);

  float glow = smoothstep(0.55, 0.95, n1 * n2 * 2.4) * 0.16;
  color += vec3(0.10, 0.22, 0.26) * glow;
  color *= audioMul(1.0 + uEnergy * 0.10);
  color = clamp(color, vec3(0.0), vec3(0.55));

  gl_FragColor = vec4(linearToSRGB(color), 1.0);
}
