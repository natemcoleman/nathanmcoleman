import * as THREE from 'three';

const WAVES = [
  { dx: 0.82, dz: 0.57, amp: 0.65, freq: 0.045, speed: 1.15 },
  { dx: -0.45, dz: 0.89, amp: 0.38, freq: 0.082, speed: 1.55 },
  { dx: 0.25, dz: -0.97, amp: 0.22, freq: 0.140, speed: 2.05 },
];

export function sampleWaveHeight(wx, wz, time) {
  let y = 0;
  for (const w of WAVES) y += Math.sin((wx * w.dx + wz * w.dz) * w.freq + time * w.speed) * w.amp;
  return y;
}

export function sampleWaveSlope(wx, wz, time) {
  let dydx = 0, dydz = 0;
  for (const w of WAVES) {
    const c = Math.cos((wx * w.dx + wz * w.dz) * w.freq + time * w.speed) * w.amp * w.freq;
    dydx += c * w.dx;
    dydz += c * w.dz;
  }
  return { dydx, dydz };
}

export function createOcean() {
  const geo = new THREE.PlaneGeometry(14000, 14000, 140, 140);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uOffset: { value: new THREE.Vector2(0, 0) },
    uSunDir: { value: new THREE.Vector3(0, 0.7, -0.7) },
    uSunColor: { value: new THREE.Color(0xfff1d0) },
    uDeepColor: { value: new THREE.Color(0x07243d) },
    uShallowColor: { value: new THREE.Color(0x13547a) },
    uFogColor: { value: new THREE.Color(0x88aec9) },
    uFogRange: { value: new THREE.Vector2(3200, 6800) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime; uniform vec2 uOffset;
      varying vec3 vWorldPos; varying vec3 vNormal; varying float vCrest;
      void main() {
        vec3 p = position;
        float wx = p.x + uOffset.x; float wz = p.z + uOffset.y;
        float ph1 = (wx * 0.82 + wz * 0.57) * 0.045 + uTime * 1.15;
        float ph2 = (wx * -0.45 + wz * 0.89) * 0.082 + uTime * 1.55;
        float ph3 = (wx * 0.25 + wz * -0.97) * 0.140 + uTime * 2.05;
        float distFade = smoothstep(4500.0, 400.0, length(p.xz));
        float h = (sin(ph1) * 0.65 + sin(ph2) * 0.38 + sin(ph3) * 0.22) * distFade;
        p.y += h;
        float dydx = (cos(ph1) * 0.65 * 0.045 * 0.82 + cos(ph2) * 0.38 * 0.082 * -0.45 + cos(ph3) * 0.22 * 0.14 * 0.25) * distFade;
        float dydz = (cos(ph1) * 0.65 * 0.045 * 0.57 + cos(ph2) * 0.38 * 0.082 * 0.89 + cos(ph3) * 0.22 * 0.14 * -0.97) * distFade;
        vNormal = normalize(vec3(-dydx, 1.0, -dydz));
        vCrest = smoothstep(0.65, 1.25, h);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uDeepColor; uniform vec3 uShallowColor; uniform vec3 uFogColor; uniform vec2 uFogRange;
      varying vec3 vWorldPos; varying vec3 vNormal; varying float vCrest;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.5);
        float diffuse = max(dot(N, L), 0.0);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0) * smoothstep(-0.05, 0.15, L.y);
        vec3 base = mix(uDeepColor, uShallowColor, 0.35 + diffuse * 0.55);
        vec3 col = mix(base, uFogColor * 1.15, fresnel * 0.55);
        col += uSunColor * spec * 1.15;
        col = mix(col, vec3(0.88, 0.94, 0.98), vCrest * 0.25);
        float fog = smoothstep(uFogRange.x, uFogRange.y, length(vWorldPos.xz - cameraPosition.xz));
        gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // A flat skirt of the same sea out to the horizon (the wave plane is only 14 km across),
  // a little lower so wave troughs never show it.
  const skirtGeo = new THREE.PlaneGeometry(90000, 90000, 6, 6);
  skirtGeo.rotateX(-Math.PI / 2);
  const skirt = new THREE.Mesh(skirtGeo, mat);
  skirt.position.y = -2;
  skirt.frustumCulled = false;
  mesh.add(skirt);

  return {
    mesh,
    uniforms,
    update(time, worldOffsetX, worldOffsetZ, sunVec, skyColors) {
      uniforms.uTime.value = time;
      uniforms.uOffset.value.set(worldOffsetX, worldOffsetZ);
      uniforms.uSunDir.value.copy(sunVec);
      uniforms.uSunColor.value.copy(skyColors.sun);
      uniforms.uFogColor.value.copy(skyColors.horizon);
      uniforms.uDeepColor.value.copy(skyColors.waterDeep);
      uniforms.uShallowColor.value.copy(skyColors.waterShallow);
    },
  };
}