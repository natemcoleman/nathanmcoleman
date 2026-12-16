import * as THREE from 'three';
import { DEG2RAD, RAD2DEG } from './world.js?v=20261216c';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function getSolarDeclinationDeg(dayOfYear) {
  // Axial tilt 23.44°; Day 81 (~Mar 22) is Vernal Equinox (0°)
  return 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
}

export function formatAlmanacDate(dayOfYear) {
  let d = (((Math.floor(dayOfYear) - 1) % 365) + 365) % 365 + 1;
  let m = 0;
  while (m < 11 && d > MONTH_DAYS[m]) {
    d -= MONTH_DAYS[m];
    m++;
  }
  const dec = getSolarDeclinationDeg(dayOfYear);
  const hemi = dec >= 0 ? 'N' : 'S';
  return {
    dateStr: `${MONTH_NAMES[m]} ${d}`,
    decDeg: dec,
    decStr: `${Math.abs(dec).toFixed(1)}°${hemi}`,
    shortLabel: `${MONTH_NAMES[m]} ${d} · ${Math.abs(dec).toFixed(1)}°${hemi}`,
  };
}

export function celestialDir(latDeg, decDeg, hourAngleDeg) {
  const phi = latDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const H = hourAngleDeg * DEG2RAD;
  const east = -Math.cos(dec) * Math.sin(H);
  const north = Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(H);
  const up = Math.sin(dec) * Math.sin(phi) + Math.cos(dec) * Math.cos(phi) * Math.cos(H);
  return new THREE.Vector3(east, up, -north).normalize();
}

export function getLocalSolarHours(gmtHours, lonDeg) {
  return ((gmtHours + lonDeg / 15) % 24 + 24) % 24;
}

export function getPoleStarState(latDeg) {
  const useSouth = latDeg < 0;
  const name = useSouth ? 'Acrux (Southern Cross)' : 'Polaris (North Star)';
  const dir = celestialDir(latDeg, useSouth ? -90 : 90, 0);
  const altDeg = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * RAD2DEG;
  const azDeg = (Math.atan2(dir.x, -dir.z) * RAD2DEG + 360) % 360;
  return { name, dir, altDeg, azDeg, isSouth: useSouth };
}

export function getSunState(latDeg, lonDeg, gmtHours, dayOfYear = 280) {
  const localHours = getLocalSolarHours(gmtHours, lonDeg);
  const hourAngleDeg = (localHours - 12) * 15;
  const decDeg = getSolarDeclinationDeg(dayOfYear);
  const dir = celestialDir(latDeg, decDeg, hourAngleDeg);
  const altDeg = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * RAD2DEG;
  const azDeg = (Math.atan2(dir.x, -dir.z) * RAD2DEG + 360) % 360;
  const poleStar = getPoleStarState(latDeg);
  return { dir, altDeg, azDeg, localHours, decDeg, dayOfYear, poleStar };
}

// ---- Moon (simplified, but the sky, the almanac and the lunar-distance tables all use this
// same model, so lunars taken in the game are self-consistent) ----
// The game sky keeps the Sun at a fixed right ascension of 12h (stars use the same frame), so the
// Moon's right ascension is 12h + elongation/15. Elongation grows 12.19° a day (29.53-day cycle).
const OBLIQUITY = 23.44 * DEG2RAD;
export const MOON_DEG_PER_DAY = 360 / 29.530589;

export function getMoonElongationDeg(dayOfYear, gmtHours) {
  const t = (dayOfYear - 103) + gmtHours / 24;
  return (((70 + MOON_DEG_PER_DAY * t) % 360) + 360) % 360;
}

export function getMoonEquatorial(dayOfYear, gmtHours) {
  const elong = getMoonElongationDeg(dayOfYear, gmtHours);
  const sunLambda = (360 * (dayOfYear + gmtHours / 24 - 81)) / 365;
  const lam = (sunLambda + elong) * DEG2RAD;
  // Ecliptic declination plus the Moon's ±5.1° orbital tilt (draconic month ≈ 27.2 days)
  const node = ((dayOfYear + gmtHours / 24) * (360 / 27.2122) + 40) * DEG2RAD;
  const decDeg = Math.asin(Math.sin(OBLIQUITY) * Math.sin(lam)) * RAD2DEG + 5.1 * Math.sin(node);
  const raHours = (((12 + elong / 15) % 24) + 24) % 24;
  return { elong, raHours, decDeg };
}

export function getMoonState(latDeg, lonDeg, gmtHours, dayOfYear) {
  const eq = getMoonEquatorial(dayOfYear, gmtHours);
  const localHours = getLocalSolarHours(gmtHours, lonDeg);
  const dir = celestialDir(latDeg, eq.decDeg, (localHours - eq.raHours) * 15);
  const altDeg = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * RAD2DEG;
  const azDeg = (Math.atan2(dir.x, -dir.z) * RAD2DEG + 360) % 360;
  const illum = (1 - Math.cos(eq.elong * DEG2RAD)) / 2;
  return { ...eq, dir, altDeg, azDeg, illum };
}

// Bright stars near the Moon's path, used for night-time lunar distances (as in the 1767 Almanac).
export const LUNAR_STARS = [
  { name: 'Hamal', ra: 2.12, dec: 23.5 },
  { name: 'Aldebaran', ra: 4.60, dec: 16.5 },
  { name: 'Pollux', ra: 7.76, dec: 28.0 },
  { name: 'Regulus', ra: 10.14, dec: 12.0 },
  { name: 'Spica', ra: 13.42, dec: -11.2 },
  { name: 'Antares', ra: 16.49, dec: -26.4 },
  { name: 'Altair', ra: 19.85, dec: 8.9 },
  { name: 'Fomalhaut', ra: 22.96, dec: -29.6 },
];

const NAMED_STARS = [
  { name: 'Acrux', ra: 12.44, dec: -63.1 },
  { name: 'Mimosa', ra: 12.79, dec: -59.7 },
  { name: 'Gacrux', ra: 12.52, dec: -57.1 },
  { name: 'Imai', ra: 12.25, dec: -58.7 },
  { name: 'Alpha Cen', ra: 14.66, dec: -60.8 },
  { name: 'Hadar', ra: 14.06, dec: -60.4 },
  { name: 'Canopus', ra: 6.40, dec: -52.7 },
  { name: 'Sirius', ra: 6.75, dec: -16.7 },
  { name: 'Polaris', ra: 2.53, dec: 89.26 },
  ...LUNAR_STARS,
];

export function createSky(scene) {
  const group = new THREE.Group();
  const domeUniforms = {
    uZenith: { value: new THREE.Color(0x1b4c82) },
    uHorizon: { value: new THREE.Color(0x9bc4dd) },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(11000, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: domeUniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uZenith; uniform vec3 uHorizon; varying vec3 vDir; void main(){ float t = pow(max(vDir.y, 0.0), 0.55); gl_FragColor = vec4(mix(uHorizon, uZenith, t), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  );
  dome.renderOrder = -10; // drawn first, so terrain farther than the dome still shows in front of it
  group.add(dome);

  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(260, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
  group.add(sunMesh);

  // Moon: a sphere lit from the Sun's direction, so it shows its real phase.
  const moonUniforms = { uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 } };
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(230, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: moonUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uSunDir; uniform float uDay; varying vec3 vN; void main(){
        float lit = smoothstep(-0.04, 0.08, dot(normalize(vN), uSunDir));
        vec3 col = mix(vec3(0.05, 0.07, 0.10), vec3(0.93, 0.92, 0.86), lit);
        float a = mix(lit * 0.92 + 0.02, max(lit, 0.85), 1.0 - uDay);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  );
  moonMesh.renderOrder = 2;
  group.add(moonMesh);

  const starsData = [...NAMED_STARS];
  let seed = 1769;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 650; i++) {
    const u = rand() * 2 - 1;
    starsData.push({ ra: rand() * 24, dec: Math.asin(u) * RAD2DEG });
  }
  const starPos = new Float32Array(starsData.length * 3);
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xeaf4ff, size: 44, sizeAttenuation: true, transparent: true, opacity: 0, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  const sunLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
  const hemiLight = new THREE.HemisphereLight(0x9bc4dd, 0x102840, 0.95);
  scene.add(group, sunLight, hemiLight);

  const colors = {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    sun: new THREE.Color(),
    waterDeep: new THREE.Color(),
    waterShallow: new THREE.Color(),
  };

  return {
    // Keep the dome, Sun, Moon and stars around a camera that has left the ship (Go Ashore).
    setCenter(x, z) { group.position.set(x, 0, z); },
    // overcast 0..1: a storm's cloud. Greys the sky and hides the Sun, Moon and stars.
    update(latDeg, lonDeg, gmtHours, dayOfYear = 280, overcast = 0) {
      const sun = getSunState(latDeg, lonDeg, gmtHours, dayOfYear);
      const moon = getMoonState(latDeg, lonDeg, gmtHours, dayOfYear);
      sunMesh.position.copy(sun.dir).multiplyScalar(9800);
      moonMesh.position.copy(moon.dir).multiplyScalar(9500);
      moonMesh.visible = moon.altDeg > -3 && overcast < 0.5;
      sunMesh.visible = overcast < 0.5;
      moonUniforms.uSunDir.value.copy(sun.dir);
      sunLight.position.copy(sun.dir).multiplyScalar(500);

      const day = THREE.MathUtils.smoothstep(sun.dir.y, -0.08, 0.25);
      const dusk = Math.exp(-Math.pow((sun.dir.y - 0.04) * 7.5, 2));

      colors.zenith.setHex(0x050b18).lerp(new THREE.Color(0x1f5690), day);
      colors.horizon.setHex(0x0b1628).lerp(new THREE.Color(0x9bc4dd), day).lerp(new THREE.Color(0xd98b5f), dusk * 0.65);
      colors.sun.setHex(0xffb470).lerp(new THREE.Color(0xfff5db), THREE.MathUtils.smoothstep(sun.dir.y, 0.05, 0.35));
      colors.waterDeep.setHex(0x030c18).lerp(new THREE.Color(0x072844), day);
      colors.waterShallow.setHex(0x071a2d).lerp(new THREE.Color(0x155b82), day);

      if (overcast > 0) {
        const grey = new THREE.Color(0x3a4048).lerp(new THREE.Color(0x0a0c10), 1 - day);
        const k = Math.min(1, overcast * 1.2);
        colors.zenith.lerp(grey, k);
        colors.horizon.lerp(grey.clone().multiplyScalar(1.25), k);
        colors.sun.lerp(new THREE.Color(0x8a9099), k);
        colors.waterDeep.lerp(new THREE.Color(0x0b1418), k * 0.8);
        colors.waterShallow.lerp(new THREE.Color(0x1c2a30), k * 0.8);
      }
      domeUniforms.uZenith.value.copy(colors.zenith);
      domeUniforms.uHorizon.value.copy(colors.horizon);
      sunLight.color.copy(colors.sun);
      sunLight.intensity = (0.25 + day * 2.2) * (1 - overcast * 0.75);
      hemiLight.intensity = (0.4 + day * 0.7) * (1 - overcast * 0.3);

      moonUniforms.uDay.value = day;
      starMat.opacity = THREE.MathUtils.clamp(1.0 - day * 1.4, 0, 0.95) * (overcast >= 0.5 ? 0 : 1);
      if (starMat.opacity > 0.02) {
        const arr = starGeo.attributes.position.array;
        for (let i = 0; i < starsData.length; i++) {
          const s = starsData[i];
          const H = (sun.localHours - s.ra) * 15;
          const v = celestialDir(latDeg, s.dec, H);
          arr[i * 3] = v.x * 10200;
          arr[i * 3 + 1] = v.y * 10200;
          arr[i * 3 + 2] = v.z * 10200;
        }
        starGeo.attributes.position.needsUpdate = true;
      }
      return { sun, moon, colors };
    },
  };
}