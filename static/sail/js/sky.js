import * as THREE from 'three';
import { DEG2RAD, RAD2DEG } from './world.js';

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
      fragmentShader: `uniform vec3 uZenith; uniform vec3 uHorizon; varying vec3 vDir; void main(){ float t = pow(max(vDir.y, 0.0), 0.55); gl_FragColor = vec4(mix(uHorizon, uZenith, t), 1.0); }`,
    })
  );
  group.add(dome);

  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(260, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
  group.add(sunMesh);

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
  const starMat = new THREE.PointsMaterial({ color: 0xeaf4ff, size: 44, sizeAttenuation: true, transparent: true, opacity: 0 });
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
    update(latDeg, lonDeg, gmtHours, dayOfYear = 280) {
      const sun = getSunState(latDeg, lonDeg, gmtHours, dayOfYear);
      sunMesh.position.copy(sun.dir).multiplyScalar(9800);
      sunLight.position.copy(sun.dir).multiplyScalar(500);

      const day = THREE.MathUtils.smoothstep(sun.dir.y, -0.08, 0.25);
      const dusk = Math.exp(-Math.pow((sun.dir.y - 0.04) * 7.5, 2));

      colors.zenith.setHex(0x050b18).lerp(new THREE.Color(0x1f5690), day);
      colors.horizon.setHex(0x0b1628).lerp(new THREE.Color(0x9bc4dd), day).lerp(new THREE.Color(0xd98b5f), dusk * 0.65);
      colors.sun.setHex(0xffb470).lerp(new THREE.Color(0xfff5db), THREE.MathUtils.smoothstep(sun.dir.y, 0.05, 0.35));
      colors.waterDeep.setHex(0x030c18).lerp(new THREE.Color(0x072844), day);
      colors.waterShallow.setHex(0x071a2d).lerp(new THREE.Color(0x155b82), day);

      domeUniforms.uZenith.value.copy(colors.zenith);
      domeUniforms.uHorizon.value.copy(colors.horizon);
      sunLight.color.copy(colors.sun);
      sunLight.intensity = 0.25 + day * 2.2;
      hemiLight.intensity = 0.4 + day * 0.7;

      starMat.opacity = THREE.MathUtils.clamp(1.0 - day * 1.4, 0, 0.95);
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
      return { sun, colors };
    },
  };
}