// Builds everything you see except the car: sky, light, terrain, road, water, trees, posts.
// The sky photo and the road / grass / rock textures are CC0 files from Poly Haven
// (see public/assets/CREDITS.md).
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ROAD_HALF,
  WATER_Y,
  WORLD_RADIUS,
  COAST,
  THEME,
  URBAN,
  FOREST,
  TEA,
  COOL,
  DRY,
  palmShare,
  smoothstep,
} from '../track/track.js';
import { buildCity } from './city.js';
import { buildKerala, palmParts } from './kerala.js';
import { buildLandmarks } from './landmarks.js';
import { buildRailway } from '../track/railway.js';
import { buildBumps } from '../track/bumps.js';
const LIFT = THEME === 'snow' ? 60 : 0; // how much higher the snowy pass is than the other routes
import { buildCoast } from './coast.js';
import { buildPlaces } from './places.js';
import { loadPhotos } from './photo.js';
import { buildVillages } from './village.js';
import { createSky } from './sky.js';
import { racingLine } from '../track/line.js';
import { buildRoadside } from './roadside.js';
import {
  makeRng,
  createChunker,
  createColliders,
  roadInfo,
  buildRails,
  buildSigns,
  buildGantry,
  buildRocks,
  buildGrass,
  buildTrackside,
  buildWalls,
} from './scenery.js';

const ASSETS = 'assets/textures/'; // relative, so the game also works from a sub-folder of a website

// Loads the sky photo and all textures, and works out where the sun is in the photo
// so the game's sunlight and shadows line up with the sky you see.
async function loadAssets(renderer) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loader = new THREE.TextureLoader();
  const tex = async (name, srgb = false) => {
    const t = await loader.loadAsync(ASSETS + name);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const set = async (id) => {
    const [map, normalMap, arm] = await Promise.all([
      tex(`${id}_diff_1k.jpg`, true),
      tex(`${id}_nor_gl_1k.jpg`),
      tex(`${id}_arm_1k.jpg`),
    ]);
    return { map, normalMap, arm };
  };
  const [sky, asphalt, grass, rock, photo] = await Promise.all([
    new HDRLoader().loadAsync(ASSETS + 'kloofendal_48d_partly_cloudy_puresky_2k.hdr'),
    set('asphalt_track'),
    set('aerial_grass_rock'),
    set('rock_face_03'),
    loadPhotos(maxAniso),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;

  // --- read the sky image: brightest pixel = the sun, and the colour just above the horizon
  const { data, width: W, height: H } = sky.image;
  const half = sky.type === THREE.HalfFloatType;
  const px = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  let best = -1,
    bestI = 0;
  for (let i = 0; i < W * H; i++) {
    const l = px(i * 4) + px(i * 4 + 1) + px(i * 4 + 2);
    if (l > best) {
      best = l;
      bestI = i;
    }
  }
  const sunRow = Math.floor(bestI / W),
    sunCol = bestI % W;
  const topFirst = sunRow < H / 2; // the sun is above the horizon, which tells us which way up the rows are stored
  const v = topFirst ? 1 - (sunRow + 0.5) / H : (sunRow + 0.5) / H;
  const phi = ((sunCol + 0.5) / W - 0.5) * Math.PI * 2,
    theta = (v - 0.5) * Math.PI;
  const sunDir = new THREE.Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));

  const hRow = Math.floor((topFirst ? 1 - 0.53 : 0.53) * H);
  const horizon = new THREE.Color(0, 0, 0);
  for (let c = 0; c < W; c += 8) {
    const i = (hRow * W + c) * 4;
    horizon.r += Math.min(3, px(i));
    horizon.g += Math.min(3, px(i + 1));
    horizon.b += Math.min(3, px(i + 2));
  }
  horizon.multiplyScalar(8 / W);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(sky).texture; // blurred copies of the sky for lighting and reflections
  pmrem.dispose();
  return { sky, envMap, sunDir, horizon, asphalt, grass, rock, photo };
}

// Painted lines only, on a see-through background. Laid over the asphalt as a second layer.
function markingsTexture(maxAniso) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#e6e3d8'; // edge lines
  g.fillRect(20, 0, 13, 1024);
  g.fillRect(479, 0, 13, 1024);
  g.fillStyle = '#e8bf52'; // dashed centre line
  g.fillRect(250, 0, 12, 512);
  // wear: knock small holes out of the paint
  const rnd = makeRng(7);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.4})`;
    const s = 1 + rnd() * 1.5;
    g.fillRect(rnd() * 512, rnd() * 1024, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

const cloudShade = { value: 0 }; // how strong the cloud shadows on the land are
function buildTerrain(track, assets) {
  const SIZE = 2 * (WORLD_RADIUS + 220),
    SEG = Math.round(SIZE / 5); // 5 m squares
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const n = {};
  // These are tints that multiply the photo texture (1,1,1 = unchanged), not flat colours.
  const grass = new THREE.Color(0.42, 0.9, 0.3);
  const dry = new THREE.Color(0.95, 1.0, 0.62);
  const rock = new THREE.Color(1.0, 1.0, 1.0);
  const sand = new THREE.Color(1.45, 1.5, 1.5);
  const verge = new THREE.Color(0.85, 0.95, 0.65);
  const heights = new Float32Array(pos.count),
    wornMix = new Float32Array(pos.count),
    teaMix = new Float32Array(pos.count);
  const col = new THREE.Color(),
    C2 = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    track.nearest(x, z, -1, n);
    let h = track.heightFrom(n, x, z);
    // sink the ground slightly under the road so the two never flicker
    h -= 0.18 * (1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 5, n.d));
    pos.setY(i, h);
    heights[i] = h;
    wornMix[i] = 1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 9, n.d); // bare, trodden earth close to the road
    if (TEA)
      teaMix[i] =
        smoothstep(ROAD_HALF + 3.5, ROAD_HALF + 6, n.d) *
        smoothstep(-0.35, 0.1, Math.sin(x * 0.006 + 0.4) * Math.cos(z * 0.0052) + 0.55); // tea gardens, with a few gaps of grass and forest

    col.copy(grass).lerp(dry, smoothstep(52, 80, h - LIFT + 6 * Math.sin(x * 0.02 + z * 0.017)));
    col.lerp(rock, smoothstep(82, 112, h - LIFT));
    if (THEME === 'desert')
      col
        .setRGB(1.5, 1.12, 0.74)
        .lerp(C2.setRGB(1.25, 0.68, 0.45), smoothstep(30, 48, h + 5 * Math.sin(x * 0.013) * Math.cos(z * 0.011)));
    if (THEME === 'kerala') {
      col
        .setRGB(0.27, 1.0, 0.2)
        .lerp(
          C2.setRGB(1.3, 0.66, 0.45),
          0.32 *
            smoothstep(
              0.55,
              0.95,
              Math.sin(x * 0.011 + 1) * Math.cos(z * 0.009) + 0.25 * Math.sin(x * 0.031 + z * 0.023),
            ),
        );
    }
    if (THEME === 'city')
      col.setRGB(0.95, 0.95, 0.97).multiplyScalar(0.85 + 0.15 * Math.sin(x * 0.05) * Math.sin(z * 0.043));
    col.lerp(sand, 1 - smoothstep(WATER_Y + 0.3, WATER_Y + (COAST || THEME === 'kerala' ? 3.6 : 2.2), h));
    col.lerp(
      THEME === 'kerala' ? C2.setRGB(1.25, 0.7, 0.5) : verge,
      0.6 * (1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 7, n.d)),
    ); // in Kerala the verges are red earth
    if (URBAN)
      col.lerp(
        C2.setRGB(0.95, 0.88, 0.78),
        0.72 * smoothstep(-0.2, 0.35, Math.sin(x * 0.013 + 2) * Math.cos(z * 0.011) + 0.6),
      ); // a city: dusty built-up ground, with a few green patches
    if (URBAN) col.lerp(C2.setRGB(0.78, 0.76, 0.72), 0.9 * (1 - smoothstep(ROAD_HALF + 4.5, ROAD_HALF + 6.5, n.d))); // city: a paved footpath along both sides
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // Bare rock shows on steep banks and on high ground.
  const nrm = geo.attributes.normal;
  const rockMix = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    rockMix[i] = Math.max(smoothstep(0.05, 0.15, 1 - nrm.getY(i)), smoothstep(85, 112, heights[i] - LIFT));
  }
  geo.setAttribute('rockMix', new THREE.BufferAttribute(rockMix, 1));
  geo.setAttribute('wornMix', new THREE.BufferAttribute(wornMix, 1));
  geo.setAttribute('teaMix', new THREE.BufferAttribute(teaMix, 1));

  // the ground photo: grass, or sandy rock in the desert, or paving in the city
  const own = THEME === 'city' ? assets.photo.surf.concrete : THEME === 'desert' ? assets.rock : null;
  const ground = own ? { map: own.map.clone(), normalMap: own.normalMap.clone(), arm: null } : assets.grass;
  const tile = SIZE / (own ? 6 : 14); // the grass photo covers about 14 m
  for (const t of [ground.map, ground.normalMap, ground.arm])
    if (t) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(tile, tile);
      t.needsUpdate = true;
    }
  const mat = new THREE.MeshStandardMaterial({
    map: ground.map,
    normalMap: ground.normalMap,
    roughnessMap: ground.arm,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  });
  // Small shader add-on: blend in the rock photo where rockMix says so, and vary the
  // brightness over large distances so the repeating grass photo is not obvious.
  const noise = noiseTexture();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rockMap = { value: assets.rock.map };
    shader.uniforms.noiseMap = { value: noise };
    shader.uniforms.uWind = wind;
    shader.uniforms.uCloud = cloudShade;
    shader.vertexShader =
      'attribute float rockMix;\nattribute float wornMix;\nattribute float teaMix;\nvarying float vRock;\nvarying float vWorn;\nvarying float vTea;\nvarying float vH;\nvarying float vSlope;\nvarying vec2 vGround;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vRock = rockMix; vWorn = wornMix; vTea = teaMix; vH = position.y; vSlope = 1.0 - normal.y; vGround = position.xz;',
      );
    shader.fragmentShader =
      `uniform sampler2D rockMap;
varying float vRock;
varying float vWorn;
varying float vTea;
varying float vH;
varying float vSlope;
varying vec2 vGround;
uniform float uWind;
uniform float uCloud;
uniform sampler2D noiseMap;
// looked up in a ready-made picture (see noiseTexture): far quicker than working it out for every dot
float gNoise(vec2 p) { return texture2D(noiseMap, p / 64.0).g; }
float gFbm(vec2 p) { return texture2D(noiseMap, p / 64.0).r; }
` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    float macro = dot(texture2D(map, vMapUv * 0.083).rgb, vec3(0.333));
    float macro2 = dot(texture2D(map, vMapUv * 0.017).rgb, vec3(0.333));
    diffuseColor.rgb *= 0.5 + 1.2 * macro + 1.0 * macro2;
    // Real ground is never one thing: drier, yellower grass in broad sweeps, bare earth in
    // patches and worn in beside the road, stones where the slope breaks into rock.
    float lum = dot(texture2D(map, vMapUv).rgb, vec3(0.333));
    float sweep = gFbm(vGround * 0.011);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.12, 0.62), smoothstep(0.5, 0.72, sweep) * 0.6);
    diffuseColor.rgb *= 0.86 + 0.3 * gFbm(vGround * 0.05 + 13.0);
    float earth = max(smoothstep(0.6, 0.74, gFbm(vGround * 0.045 + 31.0)) * 0.8, vWorn * smoothstep(0.25, 0.6, gFbm(vGround * 0.35)));
    vec3 earthC = vec3(0.36, 0.27, 0.17) * (0.55 + 1.5 * lum);
    diffuseColor.rgb = mix(diffuseColor.rgb, earthC, earth);
    ${
      TEA
        ? `// tea gardens: rows of clipped bushes that follow the lie of the hill, with narrow paths between
    {
      float wob = (gFbm(vGround * 0.04) - 0.5) * 1.6;
      float onSlope = smoothstep(0.03, 0.12, vSlope);
      float rowT = mix(dot(vGround, vec2(0.6, 0.8)) * 0.62, vH * 1.05, onSlope) + wob;
      float b = 0.5 + 0.5 * sin(rowT * 6.2832);
      float bush = smoothstep(0.18, 0.62, b);
      float aa = clamp(1.6 - fwidth(rowT) * 3.0, 0.0, 1.0);          // rows too fine to see on screen blend into one green, not a shimmer
      bush = mix(0.55, bush, aa); b = mix(0.6, b, aa);
      float lumpy = 0.75 + 0.5 * gNoise(vGround * 1.9);
      vec3 teaC = mix(vec3(0.05, 0.075, 0.03), vec3(0.12, 0.235, 0.05) * lumpy, bush);
      teaC = mix(teaC, vec3(0.22, 0.13, 0.08), (1.0 - smoothstep(0.02, 0.14, b)) * 0.8);
      float farT = smoothstep(60.0, 320.0, distance(cameraPosition.xz, vGround));
      teaC = mix(teaC, vec3(0.075, 0.15, 0.04) * (0.85 + 0.3 * gFbm(vGround * 0.02)), farT);
      diffuseColor.rgb = mix(diffuseColor.rgb, teaC, vTea * (1.0 - smoothstep(0.25, 0.5, vSlope)));
    }`
        : ''
    }
    // two sizes of the rock photo, the second turned, mixed at random: no repeating pattern
    vec2 rUv = vMapUv * 0.6, rUv2 = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.171;
    vec3 rockC = mix(texture2D(rockMap, rUv).rgb, texture2D(rockMap, rUv2).rgb, 0.3 + 0.5 * smoothstep(0.35, 0.65, gFbm(vGround * 0.03 + 5.0)));
    // from far off only the broad shapes are seen: bands of darker stone and thin grass
    float farK = smoothstep(90.0, 420.0, distance(cameraPosition.xz, vGround));
    vec3 broad = vec3(0.30, 0.265, 0.215) * (0.6 + 0.9 * gFbm(vGround * 0.016 + 3.0));
    broad = mix(broad, vec3(0.2, 0.225, 0.11), ${COAST || THEME === 'kerala' ? '0.2' : '0.75'} * smoothstep(0.46, 0.64, gFbm(vGround * 0.012 + 21.0)));
    rockC = mix(rockC, broad, farK * 0.8);
    // the edge of the rock is broken up, and loose stones spill a little way below it
    float rk = smoothstep(0.35, 0.65, vRock + (gFbm(vGround * 0.4) - 0.5) * 0.7);
    float scree = smoothstep(0.08, 0.35, vRock) * (1.0 - rk) * step(0.62, gNoise(vGround * 2.6));
    diffuseColor.rgb = mix(diffuseColor.rgb, rockC * 0.8, max(rk, scree * 0.7));
    // the shadows of clouds drifting slowly over the hills
    diffuseColor.rgb *= 1.0 - uCloud * smoothstep(0.48, 0.64, gNoise(vGround * 0.0042 + uWind * vec2(0.012, 0.007)) * 0.7 + gNoise(vGround * 0.011 + uWind * vec2(0.03, 0.018)) * 0.3);
  }`,
      );
  };
  // Cut into squares, so only the ground in view is drawn. They share one set of points.
  // how deep the water is everywhere, for the shallows and the surf (see buildWater)
  const V0 = SEG + 1,
    deep = new Uint8Array(V0 * V0);
  for (let i = 0; i < deep.length; i++) deep[i] = Math.max(0, Math.min(255, ((WATER_Y - heights[i] + 2) / 18) * 255));
  const depth = new THREE.DataTexture(deep, V0, V0, THREE.RedFormat);
  depth.magFilter = depth.minFilter = THREE.LinearFilter;
  depth.unpackAlignment = 1;
  depth.needsUpdate = true;
  const g = new THREE.Group(),
    TILES = 12,
    V = SEG + 1,
    src = geo.index.array,
    box = new THREE.Box3(),
    pt = new THREE.Vector3();
  for (let tz = 0; tz < TILES; tz++)
    for (let tx = 0; tx < TILES; tx++) {
      const x0 = Math.floor((tx * SEG) / TILES),
        x1 = Math.floor(((tx + 1) * SEG) / TILES),
        z0 = Math.floor((tz * SEG) / TILES),
        z1 = Math.floor(((tz + 1) * SEG) / TILES);
      const idx = new Uint32Array((x1 - x0) * (z1 - z0) * 6);
      let k = 0;
      for (let z = z0; z < z1; z++) {
        const from = (z * SEG + x0) * 6,
          n = (x1 - x0) * 6;
        idx.set(src.subarray(from, from + n), k);
        k += n;
      }
      const part = new THREE.BufferGeometry();
      for (const name of Object.keys(geo.attributes)) part.setAttribute(name, geo.attributes[name]);
      part.setIndex(new THREE.BufferAttribute(idx, 1));
      box.makeEmpty();
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) box.expandByPoint(pt.fromBufferAttribute(pos, z * V + x));
      part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(part, mat);
      mesh.receiveShadow = true;
      mesh.renderOrder = 1; // after the trees and houses: ground hidden behind them is never coloured in
      g.add(mesh);
    }
  g.userData.water = { depth, size: SIZE, cells: V0 };
  return g;
}

// Cloudy patterns in a picture that repeats without a seam. Red: rough, several sizes mixed. Green: smooth.
function noiseTexture() {
  const S = 1024,
    P = 64,
    rnd = makeRng(7),
    data = new Uint8Array(S * S * 4),
    sum = new Float32Array(S * S);
  for (const [f, amp] of [
    [1, 0.5],
    [2, 0.27],
    [5, 0.15],
    [11, 0.08],
  ]) {
    const n = P * f,
      grid = new Float32Array(n * n).map(() => rnd()),
      lo = new Uint16Array(S),
      hi = new Uint16Array(S),
      w = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      const t = (i * n) / S,
        b = Math.floor(t),
        u = t - b;
      lo[i] = b;
      hi[i] = (b + 1) % n;
      w[i] = u * u * (3 - 2 * u);
    }
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const a = grid[lo[y] * n + lo[x]],
          b = grid[lo[y] * n + hi[x]],
          c = grid[hi[y] * n + lo[x]],
          d = grid[hi[y] * n + hi[x]];
        const top = a + (b - a) * w[x],
          v = top + (c + (d - c) * w[x] - top) * w[y],
          o = y * S + x;
        sum[o] += v * amp;
        if (f === 1) data[o * 4 + 1] = v * 255;
      }
  }
  for (let o = 0; o < S * S; o++) {
    data[o * 4] = sum[o] * 255;
    data[o * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Years of use, on a see-through background: darker lines where the tyres run, patches of newer
// tarmac, cracks (some sealed with tar), oil stains and joints. One picture covers 48 m of road.
function wearTexture(maxAniso) {
  const W = 512,
    H = 2048,
    M = W / 9; // M = pixels in a metre across the road
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rnd = makeRng(41);
  // uneven colour: big soft lighter and darker areas
  for (let i = 0; i < 46; i++) {
    const x = rnd() * W,
      y = 120 + rnd() * (H - 240),
      r = 40 + rnd() * 120,
      light = rnd() < 0.45;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, light ? 'rgba(190,188,180,0.10)' : 'rgba(12,12,14,0.16)');
    gr.addColorStop(1, light ? 'rgba(190,188,180,0)' : 'rgba(12,12,14,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // patches of newer, darker tarmac with a tar edge
  for (let i = 0; i < 5; i++) {
    const w = (1.2 + rnd() * 2.2) * M,
      h = 90 + rnd() * 260,
      x = 30 + rnd() * (W - 60 - w),
      y = 60 + rnd() * (H - 120 - h);
    g.fillStyle = `rgba(14,14,16,${0.2 + rnd() * 0.14})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(6,6,8,0.55)';
    g.lineWidth = 2.5;
    g.strokeRect(x, y, w, h);
  }
  // where the tyres run: two darker, smoother lines in each lane, wandering a little
  for (const x0 of [-3.05, -1.45, 1.45, 3.05]) {
    const turns = 2 + Math.floor(rnd() * 3),
      ph = rnd() * 6;
    for (let y = 0; y < H; y += 4) {
      const x = W / 2 + x0 * M + Math.sin((y / H) * Math.PI * 2 * turns + ph) * 5;
      const gr = g.createLinearGradient(x - 20, 0, x + 20, 0);
      gr.addColorStop(0, 'rgba(10,10,12,0)');
      gr.addColorStop(0.5, 'rgba(10,10,12,0.2)');
      gr.addColorStop(1, 'rgba(10,10,12,0)');
      g.fillStyle = gr;
      g.fillRect(x - 20, y, 40, 4);
    }
  }
  // oil and drips down the middle of each lane
  for (let i = 0; i < 26; i++) {
    const x = W / 2 + (rnd() < 0.5 ? -1 : 1) * 2.25 * M + (rnd() - 0.5) * 30,
      y = 40 + rnd() * (H - 80),
      r = 5 + rnd() * rnd() * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(8,8,10,0.42)');
    gr.addColorStop(1, 'rgba(8,8,10,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // cracks: thin wandering lines, every third one sealed with a wider line of tar
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 30; i++) {
    let x = 20 + rnd() * (W - 40),
      y = 60 + rnd() * (H - 120),
      a = rnd() * Math.PI * 2;
    const sealed = i % 3 === 0;
    g.strokeStyle = sealed ? 'rgba(5,5,7,0.8)' : 'rgba(10,10,12,0.6)';
    g.lineWidth = sealed ? 4 : 1.3;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0, n = 8 + rnd() * 22; k < n; k++) {
      a += (rnd() - 0.5) * 0.9;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      if (x < 6 || x > W - 6 || y < 20 || y > H - 20) break;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // joints straight across, where one day's laying met the next
  for (const y of [H * 0.27, H * 0.74]) {
    g.fillStyle = 'rgba(6,6,8,0.5)';
    g.fillRect(0, y, W, 2.5);
    g.fillStyle = 'rgba(14,14,16,0.12)';
    g.fillRect(0, y, W, 240);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.25);
  tex.anisotropy = maxAniso;
  return tex;
}

// Where rain collects: white where there is standing water. Mostly along the edges, in the
// hollows the tyres have worn, and a few across a lane. One picture covers 96 m.
function puddleTexture(maxAniso) {
  const W = 256,
    H = 2048;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); // kept in ordinary memory: Safari can refuse to read back a picture held on the graphics chip
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const rnd = makeRng(77);
  for (let i = 0; i < 46; i++) {
    const edge = rnd() < 0.62;
    const x = edge
      ? rnd() < 0.5
        ? 8 + rnd() * 34
        : W - 8 - rnd() * 34
      : W / 2 + [-3.05, -1.45, 1.45, 3.05][Math.floor(rnd() * 4)] * (W / 9) + (rnd() - 0.5) * 12;
    const y = 80 + rnd() * (H - 160);
    // a puddle is a few overlapping soft blobs, longer along the road than across it
    for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n; k++) {
      const bx = x + (rnd() - 0.5) * 14,
        by = y + (rnd() - 0.5) * 70,
        r = 7 + rnd() * 13;
      g.save();
      g.translate(bx, by);
      g.scale(1, 2.4 + rnd() * 2);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.62, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.125);
  tex.anisotropy = maxAniso;
  // a small copy to look up where the water is (see puddleAt)
  const small = document.createElement('canvas');
  small.width = 64;
  small.height = 512;
  tex.userData.mask = new Uint8Array(64 * 512);
  try {
    const sg = small.getContext('2d', { willReadFrequently: true });
    sg.drawImage(c, 0, 0, 64, 512);
    const d = sg.getImageData(0, 0, 64, 512).data;
    tex.userData.mask = tex.userData.mask.map((_, i) => d[i * 4]);
  } catch (e) {
    console.warn('Puddles will not splash on this device', e);
  }
  return tex;
}

// Snow lying on the road: pushed away to slush where the wheels go, thick between and at the edges.
function roadSnowTexture(maxAniso) {
  const W = 256,
    H = 1024,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d'),
    rnd = makeRng(91),
    m = W / 9;
  g.fillStyle = '#ececec';
  g.fillRect(0, 0, W, H);
  for (const lat of [-3.0, -1.5, 1.5, 3.0])
    for (let y = -20; y < H + 20; y += 5) {
      const x = W / 2 + (lat + 0.12 * Math.sin((y / H) * Math.PI * 4 + lat)) * m,
        w = (0.36 + rnd() * 0.12) * m;
      const gr = g.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, 'rgba(26,26,26,0)');
      gr.addColorStop(0.3, 'rgba(26,26,26,0.55)');
      gr.addColorStop(0.7, 'rgba(26,26,26,0.55)');
      gr.addColorStop(1, 'rgba(26,26,26,0)');
      g.fillStyle = gr;
      g.fillRect(x - w, y, w * 2, 10);
    }
  for (let i = 0; i < 2600; i++) {
    const v = rnd() < 0.5 ? 20 : 235;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * 0.22})`;
    g.beginPath();
    g.ellipse(rnd() * W, rnd() * H, 1 + rnd() * 5, 3 + rnd() * 16, 0, 0, 7);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.25);
  tex.anisotropy = maxAniso;
  return tex;
}

// Snow settles on whatever faces the sky: the same few lines are added to every material in the scenery.
const snowC = { value: new THREE.Color(0.8, 0.85, 0.92) }; // the snow's colour: less bright in sunshine than under falling snow
const snow = { value: 0 },
  wetRoadU = { value: 0 },
  dryLineU = { value: 0 },
  puddleMask = { value: 0 };
function snowy(mat) {
  const before = mat.onBeforeCompile,
    key = mat.customProgramCacheKey.call(mat),
    most = mat.alphaTest > 0 ? '0.82' : '1.0';
  mat.onBeforeCompile = function (shader, r) {
    before.call(this, shader, r);
    shader.uniforms.uSnow = snow;
    shader.uniforms.uSnowC = snowC;
    shader.fragmentShader =
      'uniform float uSnow; uniform vec3 uSnowC;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
      if (uSnow > 0.0) {
        float snowK = uSnow * ${most} * smoothstep(0.28, 0.72, dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uSnowC, snowK);
        roughnessFactor = mix(roughnessFactor, 0.85, snowK);
        metalnessFactor *= 1.0 - snowK;
      }`,
      );
  };
  mat.customProgramCacheKey = () => 'snow' + most + key;
  mat.needsUpdate = true;
}

// Loose stones for the strip between the tarmac and the grass, fading out raggedly into the grass.
function gravelTexture(photo) {
  const { maxAniso } = photo;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = 682; // 1.5 m across, 2 m along, the size of the photo
  const g = c.getContext('2d');
  const rnd = makeRng(58);
  g.drawImage(photo.img.gravel, 0, 0, (S * 4) / 3, 682);
  // dirt worked in near the grass, then nothing: the edge is broken up, not a ruled line
  const dirt = g.createLinearGradient(0, 0, S, 0);
  dirt.addColorStop(0.35, 'rgba(70,58,40,0)');
  dirt.addColorStop(1, 'rgba(70,58,40,0.75)');
  g.fillStyle = dirt;
  g.fillRect(0, 0, S, 682);
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createLinearGradient(0, 0, S, 0);
  fade.addColorStop(0.5, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade;
  g.fillRect(0, 0, S, 682);
  for (let i = 0; i < 5200; i++) {
    const x = S * (0.4 + Math.pow(rnd(), 0.6) * 0.6),
      r = 1 + rnd() * 7;
    g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.6})`;
    g.beginPath();
    g.arc(x, rnd() * 682, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

const SHOULDER = 1.5; // metres of gravel beside the tarmac
function buildShoulders(track, photo) {
  const { N, px, py, pz } = track;
  const pos = [],
    uv = [],
    idx = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    let dist = 0;
    for (let k = 0; k <= N; k++) {
      const i = k % N,
        a = (i - 1 + N) % N,
        b = (i + 1) % N;
      let fx = px[b] - px[a],
        fz = pz[b] - pz[a];
      const L = Math.hypot(fx, fz);
      fx /= L;
      fz /= L;
      const rx = -fz * side,
        rz = fx * side;
      if (k > 0) dist += Math.hypot(px[i] - px[a], pz[i] - pz[a]);
      const ix = px[i] + rx * (ROAD_HALF - 0.08),
        iz = pz[i] + rz * (ROAD_HALF - 0.08);
      const ox = px[i] + rx * (ROAD_HALF + SHOULDER),
        oz = pz[i] + rz * (ROAD_HALF + SHOULDER);
      pos.push(ix, py[i] + 0.03, iz, ox, Math.min(py[i] + 0.03, track.groundHeight(ox, oz, i) + 0.035), oz);
      uv.push(0, dist / 2, 1, dist / 2);
      if (k < N && !track.off(i) && !track.off(b)) {
        const o = base + k * 2;
        if (side > 0) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
        else idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: gravelTexture(photo),
      color: '#a39a8b',
      transparent: true,
      depthWrite: false,
      roughness: 1,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

function buildRoad(track, assets, maxAniso, line) {
  const { N, px, py, pz } = track;
  const verts = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2),
    lineAt = new Float32Array((N + 1) * 2),
    along = new Float32Array(N);
  const idx = [];
  let dist = 0;
  for (let k = 0; k <= N; k++) {
    const i = k % N,
      a = (i - 1 + N) % N,
      b = (i + 1) % N;
    let fx = px[b] - px[a],
      fz = pz[b] - pz[a];
    const L = Math.hypot(fx, fz);
    fx /= L;
    fz /= L;
    const rx = -fz,
      rz = fx; // right of the driving direction
    const y = py[i] + 0.04;
    verts.set([px[i] - rx * ROAD_HALF, y, pz[i] - rz * ROAD_HALF], k * 6);
    verts.set([px[i] + rx * ROAD_HALF, y, pz[i] + rz * ROAD_HALF], k * 6 + 3);
    if (k > 0) dist += Math.hypot(px[i] - px[a], pz[i] - pz[a]);
    uvs.set([0, dist / 12, 1, dist / 12], k * 4);
    lineAt.fill(line[i], k * 2, k * 2 + 2);
    if (k < N) {
      along[k] = dist;
      const l0 = k * 2,
        r0 = l0 + 1,
        l1 = l0 + 2,
        r1 = l0 + 3;
      if (!track.off(i) && !track.off(b)) idx.push(l0, r0, l1, r0, r1, l1); // nothing on a hill climb's hidden way back
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.setAttribute('aLine', new THREE.BufferAttribute(lineAt, 1));
  // Layer 1: photo-scanned asphalt, repeated every 3 m.
  const a = assets.asphalt;
  for (const t of [a.map, a.normalMap, a.arm]) t.repeat.set(3, 4);
  const asphalt = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      name: 'asphalt',
      map: a.map,
      normalMap: a.normalMap,
      roughnessMap: a.arm,
      roughness: 1,
      metalness: 0,
      color: '#e0e0e0',
      side: THREE.DoubleSide,
    }),
  );
  asphalt.receiveShadow = true;
  // A wet road is darker and shiny. It dries first in the two strips the cars drive on.
  asphalt.material.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = wetRoadU;
    shader.uniforms.uDryLine = dryLineU;
    shader.vertexShader =
      'attribute float aLine;\nvarying float vLine;\nvarying float vAcross;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vLine = aLine; vAcross = (uv.x - 0.5) * 9.0;',
      );
    shader.fragmentShader =
      'uniform float uWet;\nuniform float uDryLine;\nvarying float vLine;\nvarying float vAcross;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
      float ltrack = abs(abs(vAcross - vLine) - 0.75);
      float rough = dot(diffuseColor.rgb, vec3(0.333));
      float wetK = uWet * (1.0 - uDryLine * (1.0 - smoothstep(0.35, 1.15, ltrack + (rough - 0.25) * 0.8)));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.375, 0.395), wetK);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n      roughnessFactor *= 1.0 - 0.58 * wetK;',
        );
  };
  // Layer 2: the painted lines, drawn just on top.
  const lines = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: markingsTexture(maxAniso),
      transparent: true,
      depthWrite: false,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    }),
  );
  lines.receiveShadow = true;
  // Layer 1b: wear, between the tarmac and the paint.
  const wear = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: wearTexture(maxAniso),
      transparent: true,
      depthWrite: false,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
    }),
  );
  wear.receiveShadow = true;
  // Layer 3: standing water, only there when the road is wet. It mirrors the sky and the lights.
  const puddles = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      name: 'puddles',
      color: '#59636c',
      alphaMap: puddleTexture(maxAniso),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      roughness: 0.03,
      metalness: 0.75,
      envMapIntensity: 1.6,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    }),
  );
  puddles.visible = false;
  puddles.receiveShadow = true;
  // puddleMask above 0 spreads the water: bigger pools, and a thin sheet over the whole road
  puddles.material.onBeforeCompile = (shader) => {
    shader.uniforms.uMask = puddleMask;
    shader.fragmentShader =
      'uniform float uMask;\n' +
      shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        'float pm = texture2D( alphaMap, vAlphaMapUv ).g;\n diffuseColor.a *= clamp( pm * ( 1.0 + uMask * 4.0 ) + uMask * 0.5, 0.0, 1.0 );',
      );
  };
  const g = new THREE.Group();
  const cover = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      name: 'roadsnow',
      color: '#cfd8e2',
      alphaMap: roadSnowTexture(maxAniso),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    }),
  );
  cover.visible = false;
  cover.receiveShadow = true;
  g.add(asphalt, wear, lines, puddles, cover);
  g.userData.puddles = puddles;
  g.userData.cover = cover;
  g.userData.along = along;
  g.userData.mask = puddles.material.alphaMap.userData.mask;
  return g;
}

function buildStartLine(track) {
  const { px, py, pz } = track;
  const fx = px[1] - px[0],
    fz = pz[1] - pz[0];
  const geo = new THREE.PlaneGeometry(ROAD_HALF * 2 - 0.6, 1.2);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.7 }));
  mesh.position.set(px[0], py[0] + 0.06, pz[0]);
  mesh.rotation.y = Math.atan2(fx, fz);
  mesh.receiveShadow = true;
  return mesh;
}

// ----- Trees -----
// Each fir is a trunk plus many flat "branch cards": rectangles carrying a painted
// picture of a needle branch with see-through gaps. Arranged in rings up the trunk,
// drooping low down and reaching up near the top, they read as a real conifer.

// Builds the foliage of one tree as a single mesh of branch cards.
// levels = rings of branches, perRing = branches in each ring.
function firFoliageGeometry(levels, perRing, seed) {
  const rnd = makeRng(seed);
  const H = 10,
    Y0 = 1.2; // tree height and height of the lowest branches (scaled per tree later)
  const pos = [],
    nor = [],
    uv = [],
    col = [],
    idx = [];
  const card = (bx, by, bz, dx, dy, dz, px, py, pz, len, width, shade, nx, ny, nz) => {
    const o = pos.length / 3,
      hw = width / 2;
    const tx = bx + dx * len,
      ty = by + dy * len,
      tz = bz + dz * len;
    pos.push(
      bx - px * hw,
      by - py * hw,
      bz - pz * hw,
      bx + px * hw,
      by + py * hw,
      bz + pz * hw,
      tx - px * hw,
      ty - py * hw,
      tz - pz * hw,
      tx + px * hw,
      ty + py * hw,
      tz + pz * hw,
    );
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    for (let k = 0; k < 4; k++) {
      nor.push(nx, ny, nz);
      const s = shade * (k < 2 ? 0.4 : 1); // darker near the trunk, like real shading inside a tree
      col.push(s, s, s);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  for (let l = 0; l < levels; l++) {
    const f = l / (levels - 1); // 0 bottom ring, 1 top ring
    const y = Y0 + f * (H - 1.6 - Y0);
    const len = 0.6 + 3.1 * Math.pow(1 - f, 0.85);
    const elev = -0.45 + 0.95 * f; // droop low down, reach up near the top
    const a0 = rnd() * Math.PI * 2;
    for (let b = 0; b < perRing; b++) {
      const a = a0 + (b / perRing) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const e = elev + (rnd() - 0.5) * 0.25;
      const hx = Math.cos(a),
        hz = Math.sin(a);
      const L = len * (0.8 + rnd() * 0.4);
      const n = new THREE.Vector3(hx * 0.75, 0.66, hz * 0.75).normalize(); // soft "outward and up" shading
      // each branch is rolled a little about its own length, so they are not all seen edge-on
      const roll = (rnd() - 0.5) * 1.3;
      card(
        hx * 0.1,
        y + (rnd() - 0.5) * 0.35,
        hz * 0.1,
        hx * Math.cos(e),
        Math.sin(e),
        hz * Math.cos(e),
        -hz * Math.cos(roll),
        Math.sin(roll),
        hx * Math.cos(roll),
        L,
        L * 0.72,
        0.62 + 0.38 * f,
        n.x,
        n.y,
        n.z,
      );
    }
  }
  // the pointed top: two upright cards crossed
  for (const a of [0, Math.PI / 2]) {
    card(0, H - 2.0, 0, 0, 1, 0, Math.cos(a), 0, Math.sin(a), 2.0, 1.0, 1, Math.sin(a) * 0.5, 0.86, Math.cos(a) * 0.5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// The white, dark-marked bark of a birch.
function barkTexture(pale) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  const rnd = makeRng(pale ? 21 : 20);
  g.fillStyle = pale ? '#d9d6cc' : '#4a382a';
  g.fillRect(0, 0, 128, 256);
  if (pale) {
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(30,28,26,${0.35 + rnd() * 0.5})`;
      g.fillRect(rnd() * 128, rnd() * 256, 6 + rnd() * 26, 1.5 + rnd() * 4);
    }
  } else {
    for (let i = 0; i < 260; i++) {
      const v = rnd();
      g.fillStyle = v < 0.6 ? `rgba(22,15,10,${0.25 + rnd() * 0.4})` : `rgba(140,112,84,${0.12 + rnd() * 0.2})`;
      g.fillRect(rnd() * 128, rnd() * 256, 1.5 + rnd() * 3.5, 14 + rnd() * 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

// The crown of a broadleaf tree or a bush: flat leaf clumps scattered through a few rounded
// lobes, each facing roughly outwards. Shaded as one rounded mass, darker inside and underneath.
function crownGeometry(lobes, cards, size, seed) {
  const rnd = makeRng(seed);
  const pos = [],
    nor = [],
    uv = [],
    col = [],
    idx = [];
  const d = new THREE.Vector3(),
    u = new THREE.Vector3(),
    v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    t = new THREE.Vector3();
  let lowest = 1e9,
    highest = -1e9;
  for (const [, cy, , r] of lobes) {
    lowest = Math.min(lowest, cy - r);
    highest = Math.max(highest, cy + r);
  }
  for (let i = 0; i < cards; i++) {
    const [cx, cy, cz, r] = lobes[i % lobes.length];
    d.set(rnd() * 2 - 1, rnd() * 2 - 0.7, rnd() * 2 - 1).normalize(); // more of them on top than underneath
    const rr = 0.5 + 0.5 * Math.sqrt(rnd());
    const x = cx + d.x * r * rr,
      y = cy + d.y * r * rr * 0.9,
      z = cz + d.z * r * rr;
    // the clump faces outwards, tipped at random so no two line up
    n.copy(d)
      .add(t.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1))
      .normalize();
    u.set(n.z, 0, -n.x);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(n, u);
    const h = size * (0.8 + rnd() * 0.45) * 0.5;
    const o = pos.length / 3;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      pos.push(x + (u.x * a + v.x * b) * h, y + (u.y * a + v.y * b) * h, z + (u.z * a + v.z * b) * h);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    t.set(d.x * 0.8, d.y * 0.8 + 0.55, d.z * 0.8).normalize();
    const shade = (0.45 + 0.55 * rr) * (0.62 + 0.38 * ((y - lowest) / (highest - lowest)));
    for (let k = 0; k < 4; k++) {
      nor.push(t.x, t.y, t.z);
      col.push(shade, shade, shade);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// A trunk that divides into a few boughs under the crown.
function boughGeometry() {
  const parts = [new THREE.CylinderGeometry(0.13, 0.32, 6.6, 8).translate(0, 3.3, 0)];
  for (const [yaw, tilt, y, len] of [
    [0.4, 0.7, 4.0, 3.6],
    [2.5, 0.8, 4.7, 3.2],
    [4.4, 0.6, 5.2, 3.4],
    [5.6, 0.95, 3.5, 2.6],
  ]) {
    parts.push(
      new THREE.CylinderGeometry(0.04, 0.12, len, 6)
        .translate(0, len / 2, 0)
        .rotateZ(tilt)
        .rotateY(yaw)
        .translate(0, y, 0),
    );
  }
  return mergeGeometries(parts);
}

// Leaves and branches move a little in the wind: more the higher up they are.
export const wind = { value: 0 };
function leafy(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader =
      'uniform float uWind;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      #else
        float wph = 0.0;
      #endif
      float wamp = max(0.0, position.y) * 0.012;
      transformed.x += sin(uWind * 1.1 + wph) * wamp + sin(uWind * 3.3 + wph + position.y * 1.3) * 0.03 * uv.y;
      transformed.z += cos(uWind * 0.9 + wph * 1.3) * wamp * 0.8 + cos(uWind * 2.9 + wph + position.x) * 0.02 * uv.y;`,
      );
    // Cards are seen from both sides; keep the same soft shading on the back instead of flipping it dark.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
    );
  };
  return mat;
}

function buildTrees(track, photo, colliders) {
  const rnd = makeRng(2026);
  const NEAR = 55; // trees within this distance of the road get the detailed version
  const MAX = FOREST ? 9000 : TEA ? 3000 : 6500; // the hill forest is thicker; tea gardens have only shade trees

  const foliageMat = new THREE.MeshStandardMaterial({
    map: photo.plants.fir,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    alphaTest: 0.35,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    envMapIntensity: 0.7,
  });
  leafy(foliageMat);
  const leafMat = leafy(
    new THREE.MeshStandardMaterial({
      map: photo.plants.ash,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0,
      alphaTest: 0.4,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.7,
    }),
  );
  const smallMat = leafy(leafMat.clone());
  smallMat.map = photo.plants.small; // birches and bushes have smaller leaves
  const bark = (name, x, y) => {
    const r = {};
    for (const [k, t] of Object.entries(photo.surf[name])) {
      r[k] = t.clone();
      r[k].repeat.set(x, y);
    }
    return r;
  };
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.24, 9.6, 6).translate(0, 4.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ ...bark('bark_pine', 1, 5), roughness: 1 });
  const oakMat = new THREE.MeshStandardMaterial({ ...bark('bark_oak', 2, 3), roughness: 1 });
  const birchMat = new THREE.MeshStandardMaterial({ map: barkTexture(true), roughness: 0.9 });
  const boughs = boughGeometry();
  const CROWN = [
    [0, 7.3, 0, 3.0],
    [1.7, 6.0, 0.9, 2.2],
    [-1.5, 6.3, 1.2, 2.1],
    [0.2, 5.9, -1.8, 2.2],
    [0, 9.0, 0.2, 1.9],
  ];
  const crownNear = crownGeometry(CROWN, 70, 3.3, 31),
    crownFar = crownGeometry(CROWN, 26, 4.4, 32);
  const bushGeo = crownGeometry(
    [
      [0, 0.8, 0, 1.0],
      [0.8, 0.6, 0.3, 0.75],
      [-0.6, 0.55, -0.5, 0.8],
    ],
    14,
    1.5,
    33,
  );

  // 0, 1: firs near and far. 2, 3: broadleaf. 4, 5: birch (pale trunk). 6: bushes.
  const kinds = [
    {
      parts: [
        [firFoliageGeometry(19, 6, 11), foliageMat, true],
        [trunkGeo, trunkMat, false],
      ],
      chunks: createChunker(80),
      count: 0,
    },
    {
      parts: [
        [firFoliageGeometry(13, 5, 12), foliageMat, true],
        [trunkGeo, trunkMat, false],
      ],
      chunks: createChunker(260),
      count: 0,
    },
    {
      parts: [
        [crownNear, leafMat, true],
        [boughs, oakMat, false],
      ],
      chunks: createChunker(80),
      count: 0,
    },
    {
      parts: [
        [crownFar, leafMat, true],
        [boughs, oakMat, false],
      ],
      chunks: createChunker(260),
      count: 0,
    },
    {
      parts: [
        [crownNear, smallMat, true],
        [boughs, birchMat, false],
      ],
      chunks: createChunker(80),
      count: 0,
    },
    {
      parts: [
        [crownFar, smallMat, true],
        [boughs, birchMat, false],
      ],
      chunks: createChunker(260),
      count: 0,
    },
    { parts: [[bushGeo, smallMat, true]], chunks: createChunker(120), count: 0 },
  ];
  if (THEME === 'kerala') {
    // 7, 8: coconut palms near and far
    const near = palmParts(12, 8),
      far = palmParts(8, 4);
    const frondMat = leafy(
      new THREE.MeshStandardMaterial({
        map: near.frond,
        vertexColors: true,
        roughness: 0.8,
        metalness: 0,
        alphaTest: 0.35,
        alphaToCoverage: true,
        side: THREE.DoubleSide,
        envMapIntensity: 0.7,
      }),
    );
    const palmBark = new THREE.MeshStandardMaterial({ map: near.bark, roughness: 1 }),
      nutMat = new THREE.MeshStandardMaterial({ color: '#5d6b22', roughness: 0.7 });
    const nuts = mergeGeometries(near.nuts);
    kinds.push(
      {
        parts: [
          [near.crown, frondMat, true],
          [near.trunk, palmBark, false],
          [nuts, nutMat, false],
        ],
        chunks: createChunker(80),
        count: 0,
      },
      {
        parts: [
          [far.crown, frondMat, true],
          [far.trunk, palmBark, false],
          [nuts, nutMat, false],
        ],
        chunks: createChunker(260),
        count: 0,
      },
    );
  }

  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3(),
    p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const n = {};
  let total = 0;
  const { N, px, pz } = track;
  const span = 2 * (WORLD_RADIUS + 150);
  for (let tries = 0; tries < (FOREST ? 40000 : 16000) && total < MAX; tries++) {
    let x, z;
    if (rnd() < 0.75) {
      // most trees line the road, thinning out with distance, so the drive always has scenery
      const i = Math.floor(rnd() * N),
        b = (i + 1) % N;
      if (track.off(i)) continue; // not along a hill climb's hidden way back
      let fx = px[b] - px[i],
        fz = pz[b] - pz[i];
      const L = Math.hypot(fx, fz);
      fx /= L;
      fz /= L;
      const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 5 + Math.pow(rnd(), 1.6) * (FOREST ? 120 : 170));
      x = px[i] - fz * off;
      z = pz[i] + fx * off;
    } else {
      x = (rnd() - 0.5) * span;
      z = (rnd() - 0.5) * span;
    }
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + (URBAN ? 7.5 : 5) || colliders.blocked(x, z)) continue;
    const h = track.heightFrom(n, x, z);
    if (n.i < 0 && FOREST && rnd() < 0.6) continue; // in the hills, most of the forest is seen along the road
    if (h < WATER_Y + 1.2 || (THEME !== 'kerala' && h - LIFT > 100)) continue;
    if (THEME === 'desert' || (THEME === 'city' && rnd() < 0.9) || (URBAN && rnd() < 0.5)) continue; // hardly a tree in the desert or the city
    if (DRY && rnd() < 0.55) continue; // the dry plains of the north: fewer trees
    if (THEME === 'kerala' && rnd() < palmShare()) {
      // Kerala: mostly coconut palms, thickest near the sea
      const k = 0.8 + rnd() * 0.5,
        kind = kinds[n.d < NEAR ? 7 : 8];
      p.set(x, h - 0.2, z);
      q.setFromAxisAngle(up, rnd() * Math.PI * 2);
      s.set(k, k * (0.85 + rnd() * 0.35), k);
      c.setHSL(0.2 + rnd() * 0.06, 0.35 + rnd() * 0.2, 0.5 + rnd() * 0.2, THREE.SRGBColorSpace);
      kind.chunks.add(x, z, m.compose(p, q, s), c);
      kind.count++;
      total++;
      if (n.d < 40) colliders.addCircle(x, z, 0.3);
      continue;
    }
    if (COAST && (h < WATER_Y + 4 || rnd() < (n.lat < 0 ? 0.965 : 0.4))) continue;
    // trees grow in stands: broadleaf woods low down, firs taking over higher up
    const stand = Math.sin(x * 0.006 + 1.7) + Math.sin(z * 0.0045 + 0.3) + Math.sin((x + z) * 0.011);
    const leafyHere =
      (THEME === 'kerala' && !COOL) ||
      (THEME !== 'snow' && rnd() < Math.max(0.06, Math.min(0.9, 0.42 + stand * 0.3 - Math.max(0, h - 35) * 0.02)));
    const species = leafyHere ? (rnd() < (COOL ? 0.5 : 0.22) && (THEME !== 'kerala' || COOL) ? 4 : 2) : 0; // on Ooty's hills the pale-trunked ones stand for eucalyptus
    const kind = kinds[species + (n.d < NEAR ? 0 : 1)];
    const k = leafyHere ? 0.7 + rnd() * 0.7 : 0.75 + rnd() * 0.85; // firs 7.5 m to 16 m tall, the others 7 m to 14 m
    p.set(x, h - 0.25, z);
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    s.set(k * (0.85 + rnd() * 0.3), k, k * (0.85 + rnd() * 0.3));
    m.compose(p, q, s);
    // slight colour differences between trees: some bluer, some yellower, some darker
    if (!leafyHere) c.setHSL(0.24 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.62 + rnd() * 0.25, THREE.SRGBColorSpace);
    else if (species === 4)
      c.setHSL(0.19 + rnd() * 0.05, 0.32 + rnd() * 0.18, 0.58 + rnd() * 0.2, THREE.SRGBColorSpace);
    else c.setHSL(0.21 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.44 + rnd() * 0.26, THREE.SRGBColorSpace);
    kind.chunks.add(x, z, m, c);
    kind.count++;
    total++;
    if (n.d < 40) colliders.addCircle(x, z, 0.3 * k); // trunks near the road are solid
  }
  // bushes and undergrowth along the verges
  for (let tries = 0; tries < 5200; tries++) {
    const i = Math.floor(rnd() * N),
      b = (i + 1) % N;
    let fx = px[b] - px[i],
      fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L;
    fz /= L;
    const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 4.5 + Math.pow(rnd(), 1.5) * 45);
    const x = px[i] - fz * off,
      z = pz[i] + fx * off;
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + (URBAN ? 7.5 : 4.5) || colliders.blocked(x, z)) continue;
    const h = track.heightFrom(n, x, z);
    if (
      h < WATER_Y + 0.8 ||
      (COAST && n.lat < 0 && rnd() < 0.72) ||
      THEME === 'city' ||
      (THEME === 'desert' && rnd() < 0.8)
    )
      continue;
    const k = 0.6 + rnd() * 1.1;
    p.set(x, h - 0.1, z);
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    s.set(k * (0.9 + rnd() * 0.5), k * (0.8 + rnd() * 0.4), k * (0.9 + rnd() * 0.5));
    if (THEME === 'desert')
      c.setHSL(0.1 + rnd() * 0.05, 0.3 + rnd() * 0.2, 0.42 + rnd() * 0.2, THREE.SRGBColorSpace); // dry scrub
    else c.setHSL(0.2 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.4 + rnd() * 0.25, THREE.SRGBColorSpace);
    kinds[6].chunks.add(x, z, m.compose(p, q, s), c);
    kinds[6].count++;
  }
  // tea bushes close to the road on a tea-garden route, in hedges that run alongside it
  let tea = null;
  if (TEA) {
    const teaGeo = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    const teaMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 });
    const tc = createChunker(110);
    let count = 0;
    const gaps = (x, z) => Math.sin(x * 0.006 + 0.4) * Math.cos(z * 0.0052) + 0.55 < -0.1;
    for (let i = 0; i < N; i += 2) {
      if (track.off(i)) continue;
      const b = (i + 1) % N;
      let fx = px[b] - px[i],
        fz = pz[b] - pz[i];
      const L = Math.hypot(fx, fz);
      fx /= L;
      fz /= L;
      const yaw = Math.atan2(fx, fz);
      for (const side of [-1, 1])
        for (let r = 0; r < 6; r++) {
          const off = side * (ROAD_HALF + 5.2 + r * 1.55 + (r % 2) * 0.2);
          const x = px[i] - fz * off + fx * (r % 2) * 1.6,
            z = pz[i] + fx * off + fz * (r % 2) * 1.6;
          if (gaps(x, z) || colliders.blocked(x, z)) continue;
          track.nearest(x, z, -1, n);
          if (n.d < ROAD_HALF + 4.6) continue;
          const h = track.heightFrom(n, x, z);
          if (h < WATER_Y + 1) continue;
          p.set(x, h - 0.12, z);
          q.setFromAxisAngle(up, yaw + (rnd() - 0.5) * 0.2);
          s.set(0.62 + rnd() * 0.12, 0.72 + rnd() * 0.18, 1.15 + rnd() * 0.25);
          c.setHSL(0.24 + rnd() * 0.04, 0.55 + rnd() * 0.2, 0.17 + rnd() * 0.07, THREE.SRGBColorSpace);
          tc.add(x, z, m.compose(p, q, s), c);
          count++;
        }
    }
    tea = { group: tc.build([[teaGeo, teaMat, true]], { receiveShadow: true }), count };
  }
  const g = new THREE.Group();
  if (tea) {
    g.add(tea.group);
    g.userData.tea = tea.count;
  }
  // The detailed trees also have a simpler version, which takes over with distance (see follow).
  g.userData.lod = [];
  for (const [i, k] of kinds.entries()) {
    const hi = k.chunks.build(k.parts, { castShadow: true });
    g.add(hi);
    const simple = i === 0 || i === 2 || i === 4 || i === 7 ? kinds[i + 1].parts : null;
    const lo = simple && k.chunks.build(simple, { castShadow: true });
    if (lo) g.add(lo);
    g.userData.lod.push({ hi: [...hi.children], lo: lo ? [...lo.children] : null, bush: i === 6 });
    if (i === 7) {
      kinds.splice(8, 1);
      break;
    } // the far palms were drawn as the simple version of the near ones
  }
  g.userData.counts = kinds.map((k) => k.count);
  return g;
}

// Red and white kerbs on the inside of the tighter bends. Also marks where they are (track.kerb:
// 1 = right edge, 2 = left edge) so the car can feel them.
// Kerb paint over concrete: scuffed through in places, black with rubber along the road edge.
function kerbTexture(photo) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 1024;
  const g = c.getContext('2d'),
    rnd = makeRng(71);
  g.fillStyle = '#f0efec';
  g.fillRect(0, 0, 256, 1024);
  g.globalAlpha = 0.55;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(photo.surf.concrete.map.image, 0, 0, 256, 1024);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 420; i++) {
    const v = 95 + rnd() * 50;
    g.fillStyle = `rgba(${v},${v - 3},${v - 9},${0.25 + rnd() * 0.5})`;
    g.beginPath();
    g.ellipse(rnd() * 256, rnd() * 1024, 1 + rnd() * 5, 1 + rnd() * 9, rnd() * 3, 0, 7);
    g.fill();
  }
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(18,17,17,${0.06 + rnd() * 0.16})`;
    g.lineWidth = 5 + rnd() * 22;
    const x = rnd() * rnd() * 190,
      y = rnd() * 1024;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 40, y + 120 + rnd() * 380);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = photo.maxAniso;
  return t;
}
function buildKerbs(track, info, photo) {
  const { N, px, py, pz } = track;
  const kerb = new Uint8Array(N);
  const SPREAD = Math.round(9 / track.spacing);
  for (let i = 0; i < N; i++) {
    if (Math.abs(info.curv[i]) < 1 / 105) continue;
    const bit = info.curv[i] > 0 ? 1 : 2; // bending right -> the inside is the right
    for (let k = -SPREAD; k <= SPREAD; k++) kerb[(i + k + N) % N] |= bit;
  }
  for (let k = -20; k <= 20; k++) kerb[(k + N) % N] = 0; // none on the start straight
  for (let i = 0; i < N; i++) if (track.off(i)) kerb[i] = 0;
  track.kerb = kerb;
  const pos = [],
    col = [],
    uv = [];
  const RED = [0.72, 0.07, 0.06],
    WHITE = [0.9, 0.9, 0.87];
  for (let i = 0; i < N; i++) {
    const b = (i + 1) % N;
    for (const side of [1, -1]) {
      const bit = side > 0 ? 1 : 2;
      if (!(kerb[i] & bit) || !(kerb[b] & bit)) continue;
      const p = (j, w, lift) => {
        const o = side * (ROAD_HALF - 0.1 + w);
        return [px[j] - info.fz[j] * o, py[j] + lift, pz[j] + info.fx[j] * o];
      };
      const a0 = p(i, 0, 0.05),
        a1 = p(i, 0.85, 0.085),
        b0 = p(b, 0, 0.05),
        b1 = p(b, 0.85, 0.085);
      pos.push(...a0, ...a1, ...b0, ...a1, ...b1, ...b0);
      const v0 = (i * track.spacing) / 6,
        v1 = v0 + track.spacing / 6;
      uv.push(0, v0, 1, v0, 0, v1, 1, v0, 1, v1, 0, v1);
      const c = i % 2 ? RED : WHITE;
      for (let v = 0; v < 6; v++) col.push(...c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: kerbTexture(photo),
      vertexColors: true,
      roughness: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  mesh.receiveShadow = true;
  return mesh;
}

function buildPosts(track, railSide, knock) {
  const { N, px, py, pz } = track;
  const STEP = Math.round(14 / track.spacing); // a post every 14 m
  const geo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
  geo.translate(0, 0.45, 0);
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 }),
    Math.ceil(N / STEP) * 2,
  );
  const m = new THREE.Matrix4();
  let count = 0;
  for (let i = 0; i < N; i += STEP) {
    const b = (i + 1) % N;
    let fx = px[b] - px[i],
      fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L;
    fz /= L;
    if (track.off(i)) continue;
    for (const side of [-1, 1]) {
      if (railSide[i] & (side < 0 ? 1 : 2)) continue; // the guardrail replaces the posts here
      if (track.kerb && track.kerb[i] & (side > 0 ? 1 : 2)) continue; // no post standing on a kerb
      const off = side * (ROAD_HALF + 0.9);
      m.makeTranslation(px[i] - fz * off, py[i], pz[i] + fx * off);
      knock.push({
        x: px[i] - fz * off,
        y: py[i],
        z: pz[i] + fx * off,
        r: 0.07,
        half: [0.07, 0.45, 0.07],
        mass: 0.012,
        metal: false,
        parts: [[mesh, count]],
      });
      mesh.setMatrixAt(count++, m);
    }
  }
  mesh.count = count;
  mesh.castShadow = true;
  return mesh;
}

// Traffic cones along the shoulder, as if somebody were about to mend the road.
function buildCones(track, info, colliders, knock) {
  const { N, px, py, pz } = track,
    ds = track.spacing;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e2541b';
  g.fillRect(0, 0, 16, 128);
  g.fillStyle = '#f4f3ee';
  g.fillRect(0, 34, 16, 26);
  g.fillRect(0, 76, 16, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const cone = new THREE.LatheGeometry(
    [
      [0, 0.7],
      [0.035, 0.7],
      [0.14, 0.05],
      [0.2, 0.045],
      [0.2, 0],
      [0, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    14,
  );
  const uv = cone.attributes.uv,
    p = cone.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, p.getY(i) / 0.7);
  const spots = [];
  for (const frac of [0.17, 0.43, 0.71, 0.88]) {
    let i = Math.round(N * frac);
    for (let k = 0; k < 160 && (Math.abs(info.curv[i % N]) > 1 / 260 || colliders.railSide[i % N]); k++) i++;
    if (colliders.railSide[i % N] || track.off(i % N)) continue;
    for (let k = 0; k < 9; k++) {
      const j = Math.round(i + (k * 4) / ds) % N,
        off = ROAD_HALF + 0.75 - Math.min(k, 8 - k) * 0.09;
      if (!colliders.railSide[j]) spots.push([px[j] - info.fz[j] * off, py[j], pz[j] + info.fx[j] * off]);
    }
  }
  const mesh = new THREE.InstancedMesh(
      cone,
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }),
      spots.length,
    ),
    m = new THREE.Matrix4();
  spots.forEach(([x, y, z], k) => {
    mesh.setMatrixAt(k, m.makeTranslation(x, y + 0.02, z));
    knock.push({ x, y: y + 0.02, z, r: 0.18, half: [0.17, 0.35, 0.17], mass: 0.006, metal: false, parts: [[mesh, k]] });
  });
  mesh.castShadow = true;
  return mesh;
}

// Thin smoke from some of the village chimneys, bending away in the wind.
function buildSmoke(villages) {
  const PUFFS = 12,
    from = villages.userData.smokes;
  const n = from.length * PUFFS,
    pos = new Float32Array(n * 3),
    col = new Float32Array(n * 4);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c),
      size: 2.6,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false;
  pts.userData.light = 1;
  pts.userData.update = (t) => {
    from.forEach((f, h) => {
      for (let k = 0; k < PUFFS; k++) {
        const o = h * PUFFS + k,
          a = (t * 0.085 + k / PUFFS + h * 0.37) % 1; // 0 at the chimney, 1 gone
        pos[o * 3] = f.x + a * a * 9 + Math.sin(t * 0.7 + k * 2 + h) * a * 0.9;
        pos[o * 3 + 1] = f.y + a * 10;
        pos[o * 3 + 2] = f.z + a * a * 5 + Math.cos(t * 0.6 + k * 3) * a * 0.7;
        const v = 0.6 * pts.userData.light;
        col[o * 4] = col[o * 4 + 1] = v;
        col[o * 4 + 2] = v * 1.04;
        col[o * 4 + 3] = 0.3 * Math.min(1, a * 8) * (1 - a);
      }
    });
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  };
  return pts;
}

// The lake or the sea: moving waves, pale shallows, and surf running up the shore.
function buildWater({ depth, size, cells }) {
  const W = 256,
    data = new Uint8Array(W * W * 4),
    rnd = makeRng(77),
    waves = [];
  for (let k = 0; k < 34; k++) {
    const a = rnd() * Math.PI * 2,
      f = 2 + Math.floor(Math.pow(rnd(), 1.5) * 22),
      x = Math.round(Math.cos(a) * f),
      y = Math.round(Math.sin(a) * f);
    if (x || y) waves.push([x, y, rnd() * 6.28, 1 / Math.pow(Math.hypot(x, y), 0.55)]);
  }
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      let sx = 0,
        sy = 0,
        h = 0;
      for (const [a, b, p, amp] of waves) {
        const v = ((a * x + b * y) / W) * Math.PI * 2 + p,
          c = Math.cos(v) * amp,
          L = Math.hypot(a, b);
        sx += (c * a) / L;
        sy += (c * b) / L;
        h += Math.sin(v) * amp;
      }
      const o = (y * W + x) * 4;
      data[o] = 128 + sx * 30;
      data[o + 1] = 128 + sy * 30;
      data[o + 2] = 128 + h * 24;
      data[o + 3] = 255;
    }
  const waveMap = new THREE.DataTexture(data, W, W);
  waveMap.wrapS = waveMap.wrapT = THREE.RepeatWrapping;
  waveMap.magFilter = THREE.LinearFilter;
  waveMap.minFilter = THREE.LinearMipmapLinearFilter;
  waveMap.generateMipmaps = true;
  waveMap.anisotropy = 8;
  waveMap.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ color: COAST ? '#1d4f63' : '#27505a', roughness: 0.1, metalness: 0.35 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uWave: { value: waveMap },
      uDeep: { value: depth },
      uWind: wind,
      uSea: { value: COAST || THEME === 'kerala' ? 1 : 0.3 },
      uMap: { value: new THREE.Vector2(size, cells) },
    });
    s.vertexShader =
      'varying vec2 vSea;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSea = position.xz;');
    s.fragmentShader =
      `varying vec2 vSea; uniform sampler2D uWave, uDeep; uniform float uWind, uSea; uniform vec2 uMap; float vFoam;\n` +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
  {
    float deep = texture2D(uDeep, (vSea / uMap.x + 0.5) * (uMap.y - 1.0) / uMap.y + 0.5 / uMap.y).r * 18.0 - 2.0;
    float n1 = texture2D(uWave, vSea / 31.0 + uWind * vec2(0.006, 0.004)).b, n2 = texture2D(uWave, vSea / 9.0 - uWind * vec2(0.011, 0.006)).b;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.36, 0.36), uSea * (1.0 - smoothstep(0.5, 9.0, deep)) * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.27), (1.0 - smoothstep(0.0, 1.6, deep)) * 0.55);
    // lines of surf rolling in, broken up, and a ragged white edge at the shore
    float roll = sin(deep * 1.5 + uWind * 0.85 + n1 * 5.0);
    float surf = smoothstep(0.55, 0.98, roll) * (1.0 - smoothstep(1.2, 5.5, deep)) * smoothstep(0.35, 0.62, n2);
    float edge = 1.0 - smoothstep(0.15, 0.9 + 0.5 * sin(uWind * 0.85 + n1 * 5.0), deep + (n2 - 0.5) * 1.1);
    float caps = smoothstep(0.80, 0.90, n1 * 0.62 + n2 * 0.5) * 0.4 * smoothstep(6.0, 12.0, deep);
    vFoam = clamp((surf * 0.8 + caps) * uSea + edge * (0.25 + 0.65 * uSea), 0.0, 1.0) * step(-1.95, deep);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.90, 0.91), vFoam);
  }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor + 0.18 * smoothstep(80.0, 900.0, vViewPosition.z), 0.9, vFoam);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - vFoam;',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
  {
    vec2 g = (texture2D(uWave, vSea / 47.0 + uWind * vec2(0.010, 0.006)).rg - 0.5) * 1.1 + (texture2D(uWave, vSea.yx / 17.0 - uWind * vec2(0.014, 0.019)).rg - 0.5) * 0.8 + (texture2D(uWave, vSea / 5.3 + uWind * vec2(0.05, -0.04)).rg - 0.5) * 0.4;
    g *= (0.10 + 0.22 * uSea) * mix(1.0, 0.35, smoothstep(120.0, 1400.0, vViewPosition.z));
    normal = normalize((viewMatrix * vec4(-g.x, 1.0, -g.y, 0.0)).xyz);
  }`,
        );
  };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), mat);
  water.position.y = WATER_Y;
  return water;
}

export async function buildWorld(scene, track, renderer) {
  const assets = await loadAssets(renderer);
  scene.background = assets.sky;
  scene.environment = assets.envMap; // the sky lights everything softly
  scene.environmentIntensity = 0.6;
  scene.fog = new THREE.Fog(assets.horizon, 200, 1500);

  const sun = new THREE.DirectionalLight('#fff0dc', 3.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -55;
  sc.right = 55;
  sc.top = 55;
  sc.bottom = -55;
  sc.near = 1;
  sc.far = 320;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.2; // softer edges, as from a real sun
  scene.add(sun, sun.target);
  const sunOffset = assets.sunDir.clone().multiplyScalar(150); // sunlight comes from where the sun is in the sky photo
  // rotation between world space and the sun's own view, for snapping the shadow area (see follow)
  const fromLight = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(sunOffset, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)),
  );
  const toLight = fromLight.clone().invert();
  const snap = new THREE.Vector3();

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  // the railway first: the ground is shaped round it, and nothing is built on the line
  const colliders = createColliders();
  const railway = buildRailway(track, roadInfo(track), colliders, track.route);
  scene.add(railway.group);
  const bumps = buildBumps(track, roadInfo(track));
  const terrain = buildTerrain(track, assets);
  scene.add(terrain);
  const info = roadInfo(track);
  const line = racingLine(info, track.N, track.spacing);
  const roadGroup = buildRoad(track, assets, maxAniso, line);
  const puddles = roadGroup.userData.puddles;
  scene.add(roadGroup, bumps.group);
  scene.add(buildShoulders(track, assets.photo));
  scene.add(buildStartLine(track));
  // Order matters: the village marks out no-build zones that trees, rocks and grass respect.
  const knock = []; // things beside the road that can be knocked over (see wreck.js)
  const villages = buildVillages(track, info, colliders, assets.photo);
  const coast = COAST ? buildCoast(track, info, colliders, villages.userData.centres, assets.photo) : null;
  if (coast) scene.add(coast);
  const places = buildPlaces(track, info, colliders, villages.userData.centres, assets.photo); // before the plants, so nothing grows through a building
  scene.add(places);
  const roadside = buildRoadside(track, info, colliders, villages.userData.centres, assets.photo, knock);
  scene.add(roadside);
  const city = THEME === 'city' ? buildCity(track, info, colliders) : null;
  if (city) scene.add(city);
  const landmarks = THEME === 'kerala' ? buildLandmarks(track, info, colliders) : null; // first, so map buildings make way for them
  if (landmarks) scene.add(landmarks);
  const kerala = THEME === 'kerala' ? buildKerala(track, info, colliders) : null; // the buildings of a real-map route
  if (kerala) scene.add(kerala);
  const grass =
    THEME === 'city' || THEME === 'desert' || URBAN ? new THREE.Group() : buildGrass(track, colliders, assets.photo);
  {
    const seen = new Set();
    grass.traverse((o) => {
      if (o.material && !seen.has(o.material)) {
        seen.add(o.material);
        leafy(o.material);
      }
    });
  } // the verge moves in the wind too
  scene.add(villages, grass);
  const trackside = buildTrackside(track, info, colliders);
  scene.add(trackside);
  trackside.userData.clusters.push(...places.userData.stands);
  const trees = buildTrees(track, assets.photo, colliders);
  scene.add(trees);
  const sky = createSky(scene, assets.sunDir, COAST || THEME === 'kerala');
  const smoke = buildSmoke(villages);
  scene.add(smoke);
  // how far things are drawn, in metres, for each graphics setting (Low, Medium, High, Ultra)
  const REACH = [
    { tree: 0, all: 600, bush: 70, grass: 0 },
    { tree: 40, all: 1000, bush: 150, grass: 110 },
    { tree: 75, all: 1600, bush: 260, grass: 190 },
    { tree: 140, all: 1600, bush: 320, grass: 230 },
  ];
  let reach = REACH[2];
  const lastP = new THREE.Vector3(),
    ahead = new THREE.Vector3(),
    step = new THREE.Vector3();
  scene.add(buildRocks(track, colliders, assets.rock));
  const rails = buildRails(track, info, colliders, assets.envMap);
  scene.add(rails);
  scene.add(buildSigns(track, info, knock));
  scene.add(buildWalls(track, info, colliders, assets.photo));
  scene.add(buildGantry(track, info, colliders));
  scene.add(buildKerbs(track, info, assets.photo));
  scene.add(buildPosts(track, colliders.railSide, knock));
  scene.add(buildCones(track, info, colliders, knock));

  const water = buildWater(terrain.userData.water);
  scene.add(water);

  // snow can lie on all of the scenery except the road layers (they have their own) and water
  {
    const seen = new Set(),
      skip = new Set(['asphalt', 'puddles', 'roadsnow']);
    scene.traverse((o) => {
      for (const m of [].concat(o.material || []))
        if (m.isMeshStandardMaterial && !seen.has(m)) {
          seen.add(m);
          if (!skip.has(m.name) && m !== water.material && !(m.transparent && m.opacity < 0.5)) snowy(m);
        }
    });
  }
  // lightning lights everything for a moment
  const bolt = new THREE.HemisphereLight('#dfe8ff', '#9aa8c0', 0);
  scene.add(bolt);
  let baseSky = 1;
  const { along, mask, cover } = roadGroup.userData;

  return {
    line,
    // how much water is standing on this spot of road, 0..1
    puddleAt(i, lat) {
      if (!puddles.visible || Math.abs(lat) > ROAD_HALF) return 0;
      const x = Math.min(63, Math.floor(((lat + ROAD_HALF) / (ROAD_HALF * 2)) * 64)),
        f = along[i] / 96,
        y = Math.min(511, Math.floor((1 - (f - Math.floor(f))) * 512));
      return (mask[y * 64 + x] / 255) * puddles.material.opacity;
    },
    setFlash(k) {
      bolt.intensity = k * (0.5 + 2.6 * baseSky);
      sky.setFlash(k * (0.3 + 0.7 * baseSky));
    },
    coast,
    city,
    // how loud the sea is here, 0..1
    seaAt(i) {
      return coast ? Math.max(0.3, Math.min(1, 1.15 - (track.py[i] - WATER_Y) / 34)) : 0;
    },
    envMap: assets.envMap,
    sunDir: assets.sunDir,
    colliders,
    knock,
    rails,
    railway,
    bumps,
    info,
    grass,
    sun,
    trackside,
    roadside,
    villages: villages.userData.centres,
    // evening: dim blue light, dark sky, lit windows
    // time: 0 day, 1 evening, 2 night. weather: 0 clear, 1 rain, 2 fog.
    // t: 0 day .. 1 evening .. 2 night, any value between. weather: 0 clear, 2 fog.
    // rain: 0..1 how hard it is raining. wetRoad: 0..1 how wet the tarmac is.
    // snowing: 0 or 1. dryLine: 0..1 how far the racing line has dried.
    setLook(t, weather, rain = weather === 1 ? 1 : 0, wetRoad = rain, snowing = 0, dryLine = 0, monsoon = 0) {
      const fog = weather === 2;
      const i = Math.min(1, Math.floor(t)),
        f = Math.min(1, Math.max(0, t - i));
      const mix = (arr) => arr[i] + (arr[i + 1] - arr[i]) * f;
      const dim = fog ? 0.7 : 1 - 0.55 * rain - 0.12 * snowing - 0.17 * monsoon; // cloud cover
      const night = Math.min(1, t);
      baseSky = mix([1, 0.06, 0.025]) * dim;
      scene.backgroundIntensity = baseSky;
      scene.environmentIntensity = mix([0.8, 0.11, 0.06]) * (fog ? 0.85 : 1 - 0.15 * rain);
      sun.intensity =
        mix([3.6, 0.3, 0.13]) * (fog ? 0.4 : Math.max(0.08, 1 - 0.75 * rain - 0.62 * snowing - 0.15 * monsoon));
      sun.color.set(fog || rain > 0.5 || snowing ? '#e4e8ee' : '#fff0dc').lerp(new THREE.Color('#9db6ee'), night);
      scene.fog.color.copy(assets.horizon).multiplyScalar(mix([1, 0.06, 0.025]) * dim);
      if (snowing) scene.fog.color.lerp(new THREE.Color('#d5dce6').multiplyScalar(mix([0.8, 0.06, 0.025])), 0.7);
      scene.fog.near = fog ? 12 : 200 - 140 * rain - 165 * snowing;
      scene.fog.far = fog ? 190 : 1500 - 850 * rain - 950 * snowing;
      if (monsoon) {
        scene.fog.near = 25;
        scene.fog.far = 360;
        scene.fog.color.lerp(new THREE.Color('#8f9a94').multiplyScalar(mix([0.75, 0.06, 0.025])), 0.5);
      } // grey-green monsoon mist
      for (const m of villages.userData.wallMats) m.emissiveIntensity = 2.2 * Math.min(1, Math.max(0, (t - 0.35) * 3));
      places.userData.setNight(Math.min(1, Math.max(0, (t - 0.35) * 3)));
      if (coast) coast.userData.setNight(Math.min(1, Math.max(0, (t - 0.35) * 3)));
      roadside.userData.setNight(Math.min(1, Math.max(0, (t - 0.35) * 3)));
      if (city) city.userData.setNight(Math.min(1, Math.max(0, (t - 0.25) * 2.5)));
      if (kerala) kerala.userData.setNight(Math.min(1, Math.max(0, (t - 0.3) * 2.5)));
      if (landmarks) landmarks.userData.setNight(Math.min(1, Math.max(0, (t - 0.3) * 2.5)));
      railway.setNight(Math.min(1, Math.max(0, (t - 0.3) * 2.5)));
      if (THEME === 'desert')
        scene.fog.color.lerp(new THREE.Color('#e9cfa6').multiplyScalar(mix([1, 0.08, 0.03]) * dim), 0.45);
      if (THEME === 'city')
        scene.fog.color.lerp(
          new THREE.Color(night > 0.5 ? '#3b2c22' : '#c9ccd2').multiplyScalar(mix([1, 0.12, 0.06]) * dim),
          0.4,
        );
      const clear = fog || snowing ? 0 : 1 - Math.min(1, rain * 1.4);
      snow.value = THEME === 'snow' ? 1 : snowing;
      snowC.value.setRGB(0.8, 0.85, 0.92).multiplyScalar(snowing || THEME !== 'snow' ? 1 : 0.6 + 0.4 * (1 - clear)); // on the pass the snow lies all the time
      cover.visible = snowing > 0;
      cover.material.opacity = 0.92 * snowing;
      sky.setLook(night * 0.6 + Math.max(0, t - 1) * 0.4, scene.fog.color, Math.max(0, clear));
      smoke.userData.light = mix([1, 0.12, 0.05]);
      cloudShade.value = 0.34 * Math.max(0, clear) * (1 - night);
      wetRoadU.value = wetRoad;
      dryLineU.value = dryLine;
      // puddles fill once the road is properly wet, and are the last thing to dry
      puddles.visible = wetRoad > 0.12;
      puddles.material.opacity = Math.min(1, Math.max(0, (wetRoad - 0.12) * 1.6));
      puddleMask.value = monsoon ? 0.42 : 0; // in a monsoon the water spreads well beyond the usual pools
    },
    // keep the shadow area centred on the car
    // q: 0 Low .. 3 Ultra
    setDetail(q) {
      reach = REACH[q];
      grass.visible = reach.grass > 0;
      smoke.visible = q > 0;
      sky.setDetail(q);
    },
    follow(p) {
      wind.value = performance.now() / 1000;
      sky.update(wind.value, p);
      if (landmarks) landmarks.userData.update(wind.value);
      scene.backgroundRotation.y = 0.06 * Math.sin(wind.value / 150); // the clouds drift, too slowly to part from the sun
      if (smoke.visible) smoke.userData.update(wind.value);
      const far = Math.min(reach.all, scene.fog.far);
      const away = (m) =>
        Math.hypot(m.boundingSphere.center.x - p.x, m.boundingSphere.center.z - p.z) - m.boundingSphere.radius;
      for (const { hi, lo, bush } of trees.userData.lod) {
        for (let k = 0; k < hi.length; k++) {
          const d = away(hi[k]);
          if (lo) {
            hi[k].visible = d < reach.tree;
            lo[k].visible = !hi[k].visible && d < far;
          } else hi[k].visible = d < (bush ? Math.min(far, reach.bush) : far);
        }
      }
      places.userData.update(wind.value);
      if (coast) coast.userData.update(wind.value, p);
      for (const ch of grass.children) {
        // grass is only drawn near the car
        const b = ch.boundingSphere;
        ch.visible = Math.hypot(b.center.x - p.x, b.center.z - p.z) < reach.grass + b.radius;
      }
      // Move the shadow area in whole shadow-map pixels only, otherwise every shadow edge
      // shimmers while the car is moving.
      const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
      // and reach further in front of the car than behind it, where it can be seen
      step.copy(p).sub(lastP);
      lastP.copy(p);
      step.y = 0;
      const moved = step.length();
      if (moved > 0.02 && moved < 5) ahead.lerp(step.multiplyScalar(26 / moved), 0.03);
      snap.copy(p).add(ahead).applyQuaternion(toLight);
      snap.x = Math.round(snap.x / texel) * texel;
      snap.y = Math.round(snap.y / texel) * texel;
      snap.applyQuaternion(fromLight);
      sun.target.position.copy(snap);
      sun.position.copy(snap).add(sunOffset);
    },
  };
}
