// Builds everything you see except the car: sky, light, terrain, road, water, trees, posts.
// The sky photo and the road / grass / rock textures are CC0 files from Poly Haven
// (see public/assets/CREDITS.md).
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WATER_Y, WORLD_RADIUS, smoothstep } from './track.js';
import { buildPlaces } from './places.js';
import { createSky } from './sky.js';
import { buildRoadside } from './roadside.js';
import { makeRng, createChunker, createColliders, roadInfo, buildRails, buildSigns, buildGantry, buildVillages, buildRocks, buildGrass, buildTrackside, buildWalls } from './scenery.js';

const ASSETS = 'assets/'; // relative, so the game also works from a sub-folder of a website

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
      tex(`${id}_diff_1k.jpg`, true), tex(`${id}_nor_gl_1k.jpg`), tex(`${id}_arm_1k.jpg`),
    ]);
    return { map, normalMap, arm };
  };
  const [sky, asphalt, grass, rock] = await Promise.all([
    new HDRLoader().loadAsync(ASSETS + 'kloofendal_48d_partly_cloudy_puresky_2k.hdr'),
    set('asphalt_track'), set('aerial_grass_rock'), set('rock_face_03'),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;

  // --- read the sky image: brightest pixel = the sun, and the colour just above the horizon
  const { data, width: W, height: H } = sky.image;
  const half = sky.type === THREE.HalfFloatType;
  const px = (i) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  let best = -1, bestI = 0;
  for (let i = 0; i < W * H; i++) {
    const l = px(i * 4) + px(i * 4 + 1) + px(i * 4 + 2);
    if (l > best) { best = l; bestI = i; }
  }
  const sunRow = Math.floor(bestI / W), sunCol = bestI % W;
  const topFirst = sunRow < H / 2; // the sun is above the horizon, which tells us which way up the rows are stored
  const v = topFirst ? 1 - (sunRow + 0.5) / H : (sunRow + 0.5) / H;
  const phi = ((sunCol + 0.5) / W - 0.5) * Math.PI * 2, theta = (v - 0.5) * Math.PI;
  const sunDir = new THREE.Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));

  const hRow = Math.floor((topFirst ? 1 - 0.53 : 0.53) * H);
  const horizon = new THREE.Color(0, 0, 0);
  for (let c = 0; c < W; c += 8) {
    const i = (hRow * W + c) * 4;
    horizon.r += Math.min(3, px(i)); horizon.g += Math.min(3, px(i + 1)); horizon.b += Math.min(3, px(i + 2));
  }
  horizon.multiplyScalar(8 / W);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromEquirectangular(sky).texture; // blurred copies of the sky for lighting and reflections
  pmrem.dispose();
  return { sky, envMap, sunDir, horizon, asphalt, grass, rock };
}

// Painted lines only, on a see-through background. Laid over the asphalt as a second layer.
function markingsTexture(maxAniso) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#e6e3d8';   // edge lines
  g.fillRect(20, 0, 13, 1024);
  g.fillRect(479, 0, 13, 1024);
  g.fillStyle = '#e8bf52';   // dashed centre line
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

const cloudShade = { value: 0 };   // how strong the cloud shadows on the land are
function buildTerrain(track, assets) {
  const SIZE = 2 * (WORLD_RADIUS + 220), SEG = Math.round(SIZE / 5); // 5 m squares
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const n = {};
  // These are tints that multiply the photo texture (1,1,1 = unchanged), not flat colours.
  const grass = new THREE.Color(0.42, 0.9, 0.3);
  const dry = new THREE.Color(0.95, 1.0, 0.62);
  const rock = new THREE.Color(1.0, 1.0, 1.0);
  const sand = new THREE.Color(1.7, 1.5, 1.1);
  const verge = new THREE.Color(0.85, 0.95, 0.65);
  const heights = new Float32Array(pos.count), wornMix = new Float32Array(pos.count);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    track.nearest(x, z, -1, n);
    let h = track.heightFrom(n, x, z);
    // sink the ground slightly under the road so the two never flicker
    h -= 0.18 * (1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 5, n.d));
    pos.setY(i, h);
    heights[i] = h;
    wornMix[i] = 1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 9, n.d);   // bare, trodden earth close to the road

    col.copy(grass).lerp(dry, smoothstep(52, 80, h + 6 * Math.sin(x * 0.02 + z * 0.017)));
    col.lerp(rock, smoothstep(82, 112, h));
    col.lerp(sand, 1 - smoothstep(WATER_Y + 0.3, WATER_Y + 2.2, h));
    col.lerp(verge, 0.6 * (1 - smoothstep(ROAD_HALF + 1, ROAD_HALF + 7, n.d)));
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // Bare rock shows on steep banks and on high ground.
  const nrm = geo.attributes.normal;
  const rockMix = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    rockMix[i] = Math.max(smoothstep(0.05, 0.15, 1 - nrm.getY(i)), smoothstep(85, 112, heights[i]));
  }
  geo.setAttribute('rockMix', new THREE.BufferAttribute(rockMix, 1));
  geo.setAttribute('wornMix', new THREE.BufferAttribute(wornMix, 1));

  const tile = SIZE / 14; // the grass photo covers about 14 m
  for (const t of [assets.grass.map, assets.grass.normalMap, assets.grass.arm]) t.repeat.set(tile, tile);
  const mat = new THREE.MeshStandardMaterial({
    map: assets.grass.map, normalMap: assets.grass.normalMap, roughnessMap: assets.grass.arm,
    vertexColors: true, roughness: 1, metalness: 0,
  });
  // Small shader add-on: blend in the rock photo where rockMix says so, and vary the
  // brightness over large distances so the repeating grass photo is not obvious.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rockMap = { value: assets.rock.map };
    shader.uniforms.uWind = wind;
    shader.uniforms.uCloud = cloudShade;
    shader.vertexShader = 'attribute float rockMix;\nattribute float wornMix;\nvarying float vRock;\nvarying float vWorn;\nvarying vec2 vGround;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRock = rockMix; vWorn = wornMix; vGround = position.xz;');
    shader.fragmentShader = `uniform sampler2D rockMap;
varying float vRock;
varying float vWorn;
varying vec2 vGround;
uniform float uWind;
uniform float uCloud;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float gFbm(vec2 p) { return 0.5 * gNoise(p) + 0.27 * gNoise(p * 2.3 + 7.1) + 0.15 * gNoise(p * 5.1 + 3.3) + 0.08 * gNoise(p * 11.0); }
`
      + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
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
    // two sizes of the rock photo, the second turned, mixed at random: no repeating pattern
    vec2 rUv = vMapUv * 0.6, rUv2 = mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.171;
    vec3 rockC = mix(texture2D(rockMap, rUv).rgb, texture2D(rockMap, rUv2).rgb, 0.3 + 0.5 * smoothstep(0.35, 0.65, gFbm(vGround * 0.03 + 5.0)));
    // from far off only the broad shapes are seen: bands of darker stone and thin grass
    float farK = smoothstep(90.0, 420.0, distance(cameraPosition.xz, vGround));
    vec3 broad = vec3(0.30, 0.265, 0.215) * (0.6 + 0.9 * gFbm(vGround * 0.016 + 3.0));
    broad = mix(broad, vec3(0.2, 0.225, 0.11), 0.75 * smoothstep(0.46, 0.64, gFbm(vGround * 0.012 + 21.0)));
    rockC = mix(rockC, broad, farK * 0.8);
    // the edge of the rock is broken up, and loose stones spill a little way below it
    float rk = smoothstep(0.35, 0.65, vRock + (gFbm(vGround * 0.4) - 0.5) * 0.7);
    float scree = smoothstep(0.08, 0.35, vRock) * (1.0 - rk) * step(0.62, gNoise(vGround * 2.6));
    diffuseColor.rgb = mix(diffuseColor.rgb, rockC * 0.8, max(rk, scree * 0.7));
    // the shadows of clouds drifting slowly over the hills
    diffuseColor.rgb *= 1.0 - uCloud * smoothstep(0.48, 0.64, gNoise(vGround * 0.0042 + uWind * vec2(0.012, 0.007)) * 0.7 + gNoise(vGround * 0.011 + uWind * vec2(0.03, 0.018)) * 0.3);
  }`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// Years of use, on a see-through background: darker lines where the tyres run, patches of newer
// tarmac, cracks (some sealed with tar), oil stains and joints. One picture covers 48 m of road.
function wearTexture(maxAniso) {
  const W = 512, H = 2048, M = W / 9;      // M = pixels in a metre across the road
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const rnd = makeRng(41);
  // uneven colour: big soft lighter and darker areas
  for (let i = 0; i < 46; i++) {
    const x = rnd() * W, y = 120 + rnd() * (H - 240), r = 40 + rnd() * 120, light = rnd() < 0.45;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, light ? 'rgba(190,188,180,0.10)' : 'rgba(12,12,14,0.16)');
    gr.addColorStop(1, light ? 'rgba(190,188,180,0)' : 'rgba(12,12,14,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // patches of newer, darker tarmac with a tar edge
  for (let i = 0; i < 5; i++) {
    const w = (1.2 + rnd() * 2.2) * M, h = 90 + rnd() * 260, x = 30 + rnd() * (W - 60 - w), y = 60 + rnd() * (H - 120 - h);
    g.fillStyle = `rgba(14,14,16,${0.2 + rnd() * 0.14})`; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(6,6,8,0.55)'; g.lineWidth = 2.5; g.strokeRect(x, y, w, h);
  }
  // where the tyres run: two darker, smoother lines in each lane, wandering a little
  for (const x0 of [-3.05, -1.45, 1.45, 3.05]) {
    const turns = 2 + Math.floor(rnd() * 3), ph = rnd() * 6;
    for (let y = 0; y < H; y += 4) {
      const x = W / 2 + x0 * M + Math.sin((y / H) * Math.PI * 2 * turns + ph) * 5;
      const gr = g.createLinearGradient(x - 20, 0, x + 20, 0);
      gr.addColorStop(0, 'rgba(10,10,12,0)'); gr.addColorStop(0.5, 'rgba(10,10,12,0.2)'); gr.addColorStop(1, 'rgba(10,10,12,0)');
      g.fillStyle = gr; g.fillRect(x - 20, y, 40, 4);
    }
  }
  // oil and drips down the middle of each lane
  for (let i = 0; i < 26; i++) {
    const x = W / 2 + (rnd() < 0.5 ? -1 : 1) * 2.25 * M + (rnd() - 0.5) * 30, y = 40 + rnd() * (H - 80), r = 5 + rnd() * rnd() * 34;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(8,8,10,0.42)'); gr.addColorStop(1, 'rgba(8,8,10,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // cracks: thin wandering lines, every third one sealed with a wider line of tar
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 30; i++) {
    let x = 20 + rnd() * (W - 40), y = 60 + rnd() * (H - 120), a = rnd() * Math.PI * 2;
    const sealed = i % 3 === 0;
    g.strokeStyle = sealed ? 'rgba(5,5,7,0.8)' : 'rgba(10,10,12,0.6)';
    g.lineWidth = sealed ? 4 : 1.3;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0, n = 8 + rnd() * 22; k < n; k++) {
      a += (rnd() - 0.5) * 0.9;
      x += Math.cos(a) * 9; y += Math.sin(a) * 9;
      if (x < 6 || x > W - 6 || y < 20 || y > H - 20) break;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // joints straight across, where one day's laying met the next
  for (const y of [H * 0.27, H * 0.74]) { g.fillStyle = 'rgba(6,6,8,0.5)'; g.fillRect(0, y, W, 2.5); g.fillStyle = 'rgba(14,14,16,0.12)'; g.fillRect(0, y, W, 240); }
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
  const W = 256, H = 2048;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const rnd = makeRng(77);
  for (let i = 0; i < 70; i++) {
    const edge = rnd() < 0.6;
    const x = edge ? (rnd() < 0.5 ? 8 + rnd() * 34 : W - 8 - rnd() * 34) : W / 2 + [-3.05, -1.45, 1.45, 3.05][Math.floor(rnd() * 4)] * (W / 9) + (rnd() - 0.5) * 12;
    const y = 80 + rnd() * (H - 160);
    // a puddle is a few overlapping soft blobs, longer along the road than across it
    for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n; k++) {
      const bx = x + (rnd() - 0.5) * 14, by = y + (rnd() - 0.5) * 70, r = 7 + rnd() * 13;
      g.save(); g.translate(bx, by); g.scale(1, 2.4 + rnd() * 2);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.62, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.125);
  tex.anisotropy = maxAniso;
  return tex;
}

// Loose stones for the strip between the tarmac and the grass, fading out raggedly into the grass.
function gravelTexture(maxAniso) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = makeRng(58);
  g.fillStyle = '#7d766a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {
    const v = 70 + rnd() * 120, w = 0.8 + rnd() * rnd() * 3.4;
    g.fillStyle = `rgb(${v + 8},${v + 2},${v - 8})`;
    g.fillRect(rnd() * S, rnd() * S, w, w * (0.6 + rnd() * 0.8));
  }
  // dirt worked in near the grass, then nothing: the edge is broken up, not a ruled line
  const dirt = g.createLinearGradient(0, 0, S, 0);
  dirt.addColorStop(0.35, 'rgba(70,58,40,0)'); dirt.addColorStop(1, 'rgba(70,58,40,0.75)');
  g.fillStyle = dirt; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createLinearGradient(0, 0, S, 0);
  fade.addColorStop(0.5, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const x = S * (0.4 + Math.pow(rnd(), 0.6) * 0.6), r = 1 + rnd() * 5;
    g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.6})`;
    g.beginPath(); g.arc(x, rnd() * S, r, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

const SHOULDER = 1.5;   // metres of gravel beside the tarmac
function buildShoulders(track, maxAniso) {
  const { N, px, py, pz } = track;
  const pos = [], uv = [], idx = [];
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    let dist = 0;
    for (let k = 0; k <= N; k++) {
      const i = k % N, a = (i - 1 + N) % N, b = (i + 1) % N;
      let fx = px[b] - px[a], fz = pz[b] - pz[a];
      const L = Math.hypot(fx, fz);
      fx /= L; fz /= L;
      const rx = -fz * side, rz = fx * side;
      if (k > 0) dist += Math.hypot(px[i] - px[a], pz[i] - pz[a]);
      const ix = px[i] + rx * (ROAD_HALF - 0.08), iz = pz[i] + rz * (ROAD_HALF - 0.08);
      const ox = px[i] + rx * (ROAD_HALF + SHOULDER), oz = pz[i] + rz * (ROAD_HALF + SHOULDER);
      pos.push(ix, py[i] + 0.03, iz, ox, Math.min(py[i] + 0.03, track.groundHeight(ox, oz, i) + 0.035), oz);
      uv.push(0, dist / 3, 1, dist / 3);
      if (k < N) { const o = base + k * 2; if (side > 0) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); else idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: gravelTexture(maxAniso), transparent: true, depthWrite: false, roughness: 1, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildRoad(track, assets, maxAniso) {
  const { N, px, py, pz } = track;
  const verts = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const idx = [];
  let dist = 0;
  for (let k = 0; k <= N; k++) {
    const i = k % N, a = (i - 1 + N) % N, b = (i + 1) % N;
    let fx = px[b] - px[a], fz = pz[b] - pz[a];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    const rx = -fz, rz = fx; // right of the driving direction
    const y = py[i] + 0.04;
    verts.set([px[i] - rx * ROAD_HALF, y, pz[i] - rz * ROAD_HALF], k * 6);
    verts.set([px[i] + rx * ROAD_HALF, y, pz[i] + rz * ROAD_HALF], k * 6 + 3);
    if (k > 0) dist += Math.hypot(px[i] - px[a], pz[i] - pz[a]);
    uvs.set([0, dist / 12, 1, dist / 12], k * 4);
    if (k < N) {
      const l0 = k * 2, r0 = l0 + 1, l1 = l0 + 2, r1 = l0 + 3;
      idx.push(l0, r0, l1, r0, r1, l1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Layer 1: photo-scanned asphalt, repeated every 3 m.
  const a = assets.asphalt;
  for (const t of [a.map, a.normalMap, a.arm]) t.repeat.set(3, 4);
  const asphalt = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    name: 'asphalt',
    map: a.map, normalMap: a.normalMap, roughnessMap: a.arm, roughness: 1, metalness: 0,
    color: '#e0e0e0', side: THREE.DoubleSide,
  }));
  asphalt.receiveShadow = true;
  // Layer 2: the painted lines, drawn just on top.
  const lines = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: markingsTexture(maxAniso), transparent: true, depthWrite: false, roughness: 0.6,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
  }));
  lines.receiveShadow = true;
  // Layer 1b: wear, between the tarmac and the paint.
  const wear = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: wearTexture(maxAniso), transparent: true, depthWrite: false, roughness: 0.8,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide,
  }));
  wear.receiveShadow = true;
  // Layer 3: standing water, only there when the road is wet. It mirrors the sky and the lights.
  const puddles = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    name: 'puddles', color: '#59636c', alphaMap: puddleTexture(maxAniso), transparent: true, opacity: 0, depthWrite: false,
    roughness: 0.03, metalness: 0.75, envMapIntensity: 1.6,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide,
  }));
  puddles.visible = false;
  puddles.receiveShadow = true;
  const g = new THREE.Group();
  g.add(asphalt, wear, lines, puddles);
  g.userData.puddles = puddles;
  return g;
}

function buildStartLine(track) {
  const { px, py, pz } = track;
  const fx = px[1] - px[0], fz = pz[1] - pz[0];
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

// Paints one fir branch (base at the bottom, tip at the top) onto a transparent canvas.
function branchTexture(maxAniso) {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W * 2; c.height = H * 2;   // drawn at twice the size, so the needles are fine, not brush strokes
  const g = c.getContext('2d');
  g.scale(2, 2);
  const rnd = makeRng(99);
  g.lineCap = 'round';
  const greens = ['#16301a', '#1d3d1f', '#274d24', '#31602b', '#3f7434', '#52883f'];
  const needles = (x0, y0, x1, y1, len, density) => {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    const ux = dx / L, uy = dy / L;
    for (let s = 0; s < L; s += density) {
      const x = x0 + ux * s, y = y0 + uy * s;
      for (const side of [-1, 1]) {
        // needles sweep forwards along the twig
        const a = Math.atan2(uy, ux) + side * (0.75 + rnd() * 0.5);
        const l = len * (0.7 + rnd() * 0.6);
        g.strokeStyle = greens[Math.floor(rnd() * rnd() * greens.length * 1.6) % greens.length];
        g.lineWidth = 0.9 + rnd() * 0.9;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
  };
  const twig = (x0, y0, x1, y1, w) => {
    g.strokeStyle = '#3a2a1c'; g.lineWidth = w;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  };
  const cx = W / 2;
  // side twigs, longest about a quarter of the way up, shrinking to the tip
  for (let y = H - 30; y > 40; y -= 17) {
    const f = 1 - (y - 40) / (H - 70);                    // 0 at base, 1 at tip
    const reach = (f < 0.25 ? 0.55 + f * 1.8 : 1 - (f - 0.25) / 0.75 * 0.85) * (cx - 14);
    for (const side of [-1, 1]) {
      const jitter = (rnd() - 0.5) * 8;
      const ex = cx + side * reach * (0.85 + rnd() * 0.3), ey = y - reach * 0.55 + jitter;
      twig(cx, y, ex, ey, 1.6);
      needles(cx, y, ex, ey, 13, 2.2);
      // smaller twigs off each side twig, so the branch is full rather than a comb
      for (let t = 0.3; t < 0.95; t += 0.22) {
        const bx = cx + (ex - cx) * t, by = y + (ey - y) * t, l = reach * (0.34 - t * 0.14);
        for (const up of [-1, 1]) {
          const tx = bx + side * l * 0.55, ty = by + up * l * 0.8 - l * 0.25;
          twig(bx, by, tx, ty, 1);
          needles(bx, by, tx, ty, 9, 2.2);
        }
      }
    }
  }
  twig(cx, H, cx, 22, 3);
  needles(cx, H - 10, cx, 14, 11, 2.2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

// Builds the foliage of one tree as a single mesh of branch cards.
// levels = rings of branches, perRing = branches in each ring.
function firFoliageGeometry(levels, perRing, seed) {
  const rnd = makeRng(seed);
  const H = 10, Y0 = 1.2; // tree height and height of the lowest branches (scaled per tree later)
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const card = (bx, by, bz, dx, dy, dz, px, py, pz, len, width, shade, nx, ny, nz) => {
    const o = pos.length / 3, hw = width / 2;
    const tx = bx + dx * len, ty = by + dy * len, tz = bz + dz * len;
    pos.push(bx - px * hw, by - py * hw, bz - pz * hw, bx + px * hw, by + py * hw, bz + pz * hw,
      tx - px * hw, ty - py * hw, tz - pz * hw, tx + px * hw, ty + py * hw, tz + pz * hw);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    for (let k = 0; k < 4; k++) {
      nor.push(nx, ny, nz);
      const s = shade * (k < 2 ? 0.4 : 1); // darker near the trunk, like real shading inside a tree
      col.push(s, s, s);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  for (let l = 0; l < levels; l++) {
    const f = l / (levels - 1);                 // 0 bottom ring, 1 top ring
    const y = Y0 + f * (H - 1.6 - Y0);
    const len = 0.6 + 3.1 * Math.pow(1 - f, 0.85);
    const elev = -0.45 + 0.95 * f;              // droop low down, reach up near the top
    const a0 = rnd() * Math.PI * 2;
    for (let b = 0; b < perRing; b++) {
      const a = a0 + (b / perRing) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const e = elev + (rnd() - 0.5) * 0.25;
      const hx = Math.cos(a), hz = Math.sin(a);
      const L = len * (0.8 + rnd() * 0.4);
      const n = new THREE.Vector3(hx * 0.75, 0.66, hz * 0.75).normalize(); // soft "outward and up" shading
      // each branch is rolled a little about its own length, so they are not all seen edge-on
      const roll = (rnd() - 0.5) * 1.3;
      card(hx * 0.1, y + (rnd() - 0.5) * 0.35, hz * 0.1,
        hx * Math.cos(e), Math.sin(e), hz * Math.cos(e),
        -hz * Math.cos(roll), Math.sin(roll), hx * Math.cos(roll), L, L * 0.72, 0.62 + 0.38 * f, n.x, n.y, n.z);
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

// A clump of leaves on a see-through background, for broadleaf trees and bushes.
function leafTexture(maxAniso) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = makeRng(314);
  g.lineCap = 'round';
  // a few twigs from the middle
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, l = 90 + rnd() * 120;
    g.strokeStyle = '#33271b'; g.lineWidth = 1.5 + rnd() * 2;
    g.beginPath(); g.moveTo(S / 2, S / 2); g.quadraticCurveTo(S / 2 + Math.cos(a + 0.4) * l * 0.5, S / 2 + Math.sin(a + 0.4) * l * 0.5, S / 2 + Math.cos(a) * l, S / 2 + Math.sin(a) * l); g.stroke();
  }
  // leaves: dark ones underneath first, the sunlit ones last
  const N = 1500;
  for (let i = 0; i < N; i++) {
    const f = i / N;
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (S * 0.47) * (0.75 + 0.25 * Math.sin(a * 5 + 1));   // a lumpy outline
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
    const l = 26 + f * 34 + rnd() * 12;
    g.fillStyle = `hsl(${92 + rnd() * 26}, ${38 + rnd() * 22}%, ${l * 0.62}%)`;
    g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 7 + rnd() * 6, 3.2 + rnd() * 2.6, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  return tex;
}

// Bark: upright furrows. pale = a birch, white with dark marks.
function barkTexture(pale) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const rnd = makeRng(pale ? 21 : 20);
  g.fillStyle = pale ? '#d9d6cc' : '#4a382a'; g.fillRect(0, 0, 128, 256);
  if (pale) {
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(30,28,26,${0.35 + rnd() * 0.5})`; g.fillRect(rnd() * 128, rnd() * 256, 6 + rnd() * 26, 1.5 + rnd() * 4); }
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
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  let lowest = 1e9, highest = -1e9;
  for (const [, cy, , r] of lobes) { lowest = Math.min(lowest, cy - r); highest = Math.max(highest, cy + r); }
  for (let i = 0; i < cards; i++) {
    const [cx, cy, cz, r] = lobes[i % lobes.length];
    d.set(rnd() * 2 - 1, rnd() * 2 - 0.7, rnd() * 2 - 1).normalize();       // more of them on top than underneath
    const rr = 0.5 + 0.5 * Math.sqrt(rnd());
    const x = cx + d.x * r * rr, y = cy + d.y * r * rr * 0.9, z = cz + d.z * r * rr;
    // the clump faces outwards, tipped at random so no two line up
    n.copy(d).add(t.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1)).normalize();
    u.set(n.z, 0, -n.x); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize();
    v.crossVectors(n, u);
    const h = size * (0.8 + rnd() * 0.45) * 0.5;
    const o = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pos.push(x + (u.x * a + v.x * b) * h, y + (u.y * a + v.y * b) * h, z + (u.z * a + v.z * b) * h);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    t.set(d.x * 0.8, d.y * 0.8 + 0.55, d.z * 0.8).normalize();
    const shade = (0.45 + 0.55 * rr) * (0.62 + 0.38 * ((y - lowest) / (highest - lowest)));
    for (let k = 0; k < 4; k++) { nor.push(t.x, t.y, t.z); col.push(shade, shade, shade); }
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
  for (const [yaw, tilt, y, len] of [[0.4, 0.7, 4.0, 3.6], [2.5, 0.8, 4.7, 3.2], [4.4, 0.6, 5.2, 3.4], [5.6, 0.95, 3.5, 2.6]]) {
    parts.push(new THREE.CylinderGeometry(0.04, 0.12, len, 6).translate(0, len / 2, 0).rotateZ(tilt).rotateY(yaw).translate(0, y, 0));
  }
  return mergeGeometries(parts);
}

// Leaves and branches move a little in the wind: more the higher up they are.
export const wind = { value: 0 };
function leafy(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      #else
        float wph = 0.0;
      #endif
      float wamp = max(0.0, position.y) * 0.012;
      transformed.x += sin(uWind * 1.1 + wph) * wamp + sin(uWind * 3.3 + wph + position.y * 1.3) * 0.03 * uv.y;
      transformed.z += cos(uWind * 0.9 + wph * 1.3) * wamp * 0.8 + cos(uWind * 2.9 + wph + position.x) * 0.02 * uv.y;`);
    // Cards are seen from both sides; keep the same soft shading on the back instead of flipping it dark.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  return mat;
}

function buildTrees(track, maxAniso, colliders) {
  const rnd = makeRng(2026);
  const NEAR = 55;       // trees within this distance of the road get the detailed version
  const MAX = 6500;

  const foliageMat = new THREE.MeshStandardMaterial({
    map: branchTexture(maxAniso), vertexColors: true, roughness: 0.9, metalness: 0,
    alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, envMapIntensity: 0.7,
  });
  leafy(foliageMat);
  const leafMat = leafy(new THREE.MeshStandardMaterial({
    map: leafTexture(maxAniso), vertexColors: true, roughness: 0.85, metalness: 0,
    alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, envMapIntensity: 0.7,
  }));
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.24, 9.6, 6).translate(0, 4.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ map: barkTexture(false), roughness: 1 });
  const birchMat = new THREE.MeshStandardMaterial({ map: barkTexture(true), roughness: 0.9 });
  const boughs = boughGeometry();
  const CROWN = [[0, 7.3, 0, 3.0], [1.7, 6.0, 0.9, 2.2], [-1.5, 6.3, 1.2, 2.1], [0.2, 5.9, -1.8, 2.2], [0, 9.0, 0.2, 1.9]];
  const crownNear = crownGeometry(CROWN, 70, 3.3, 31), crownFar = crownGeometry(CROWN, 26, 4.4, 32);
  const bushGeo = crownGeometry([[0, 0.8, 0, 1.0], [0.8, 0.6, 0.3, 0.75], [-0.6, 0.55, -0.5, 0.8]], 14, 1.5, 33);

  // 0, 1: firs near and far. 2, 3: broadleaf. 4, 5: birch (pale trunk). 6: bushes.
  const kinds = [
    { parts: [[firFoliageGeometry(16, 6, 11), foliageMat, true], [trunkGeo, trunkMat, false]], chunks: createChunker(160), count: 0 },
    { parts: [[firFoliageGeometry(9, 5, 12), foliageMat, true], [trunkGeo, trunkMat, false]], chunks: createChunker(260), count: 0 },
    { parts: [[crownNear, leafMat, true], [boughs, trunkMat, false]], chunks: createChunker(160), count: 0 },
    { parts: [[crownFar, leafMat, true], [boughs, trunkMat, false]], chunks: createChunker(260), count: 0 },
    { parts: [[crownNear, leafMat, true], [boughs, birchMat, false]], chunks: createChunker(160), count: 0 },
    { parts: [[crownFar, leafMat, true], [boughs, birchMat, false]], chunks: createChunker(260), count: 0 },
    { parts: [[bushGeo, leafMat, true]], chunks: createChunker(120), count: 0 },
  ];

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const n = {};
  let total = 0;
  const { N, px, pz } = track;
  const span = 2 * (WORLD_RADIUS + 150);
  for (let tries = 0; tries < 16000 && total < MAX; tries++) {
    let x, z;
    if (rnd() < 0.75) {
      // most trees line the road, thinning out with distance, so the drive always has scenery
      const i = Math.floor(rnd() * N), b = (i + 1) % N;
      let fx = px[b] - px[i], fz = pz[b] - pz[i];
      const L = Math.hypot(fx, fz);
      fx /= L; fz /= L;
      const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 5 + Math.pow(rnd(), 1.6) * 170);
      x = px[i] - fz * off; z = pz[i] + fx * off;
    } else {
      x = (rnd() - 0.5) * span; z = (rnd() - 0.5) * span;
    }
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + 5 || colliders.blocked(x, z)) continue;
    const h = track.heightFrom(n, x, z);
    if (h < WATER_Y + 1.2 || h > 100) continue;
    // trees grow in stands: broadleaf woods low down, firs taking over higher up
    const stand = Math.sin(x * 0.006 + 1.7) + Math.sin(z * 0.0045 + 0.3) + Math.sin((x + z) * 0.011);
    const leafyHere = rnd() < Math.max(0.06, Math.min(0.9, 0.42 + stand * 0.3 - Math.max(0, h - 35) * 0.02));
    const species = leafyHere ? (rnd() < 0.22 ? 4 : 2) : 0;
    const kind = kinds[species + (n.d < NEAR ? 0 : 1)];
    const k = leafyHere ? 0.7 + rnd() * 0.7 : 0.75 + rnd() * 0.85;   // firs 7.5 m to 16 m tall, the others 7 m to 14 m
    p.set(x, h - 0.25, z);
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    s.set(k * (0.85 + rnd() * 0.3), k, k * (0.85 + rnd() * 0.3));
    m.compose(p, q, s);
    // slight colour differences between trees: some bluer, some yellower, some darker
    if (!leafyHere) c.setHSL(0.24 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.62 + rnd() * 0.25, THREE.SRGBColorSpace);
    else if (species === 4) c.setHSL(0.19 + rnd() * 0.05, 0.32 + rnd() * 0.18, 0.58 + rnd() * 0.2, THREE.SRGBColorSpace);
    else c.setHSL(0.21 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.44 + rnd() * 0.26, THREE.SRGBColorSpace);
    kind.chunks.add(x, z, m, c);
    kind.count++;
    total++;
    if (n.d < 40) colliders.addCircle(x, z, 0.3 * k); // trunks near the road are solid
  }
  // bushes and undergrowth along the verges
  for (let tries = 0; tries < 5200; tries++) {
    const i = Math.floor(rnd() * N), b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    const off = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 4.5 + Math.pow(rnd(), 1.5) * 45);
    const x = px[i] - fz * off, z = pz[i] + fx * off;
    track.nearest(x, z, -1, n);
    if (n.d < ROAD_HALF + 4.5 || colliders.blocked(x, z)) continue;
    const h = track.heightFrom(n, x, z);
    if (h < WATER_Y + 0.8) continue;
    const k = 0.6 + rnd() * 1.1;
    p.set(x, h - 0.1, z);
    q.setFromAxisAngle(up, rnd() * Math.PI * 2);
    s.set(k * (0.9 + rnd() * 0.5), k * (0.8 + rnd() * 0.4), k * (0.9 + rnd() * 0.5));
    c.setHSL(0.2 + rnd() * 0.1, 0.25 + rnd() * 0.2, 0.4 + rnd() * 0.25, THREE.SRGBColorSpace);
    kinds[6].chunks.add(x, z, m.compose(p, q, s), c);
    kinds[6].count++;
  }
  const g = new THREE.Group();
  // The detailed trees also have a simpler version, which takes over with distance (see follow).
  g.userData.lod = [];
  for (const [i, k] of kinds.entries()) {
    const hi = k.chunks.build(k.parts, { castShadow: true });
    g.add(hi);
    const simple = i === 0 || i === 2 || i === 4 ? kinds[i + 1].parts : null;
    const lo = simple && k.chunks.build(simple, { castShadow: true });
    if (lo) g.add(lo);
    g.userData.lod.push({ hi: [...hi.children], lo: lo ? [...lo.children] : null, bush: i === 6 });
  }
  g.userData.counts = kinds.map((k) => k.count);
  return g;
}

// Red and white kerbs on the inside of the tighter bends. Also marks where they are (track.kerb:
// 1 = right edge, 2 = left edge) so the car can feel them.
function buildKerbs(track, info) {
  const { N, px, py, pz } = track;
  const kerb = new Uint8Array(N);
  const SPREAD = Math.round(9 / track.spacing);
  for (let i = 0; i < N; i++) {
    if (Math.abs(info.curv[i]) < 1 / 105) continue;
    const bit = info.curv[i] > 0 ? 1 : 2; // bending right -> the inside is the right
    for (let k = -SPREAD; k <= SPREAD; k++) kerb[(i + k + N) % N] |= bit;
  }
  for (let k = -20; k <= 20; k++) kerb[(k + N) % N] = 0; // none on the start straight
  track.kerb = kerb;
  const pos = [], col = [];
  const RED = [0.72, 0.07, 0.06], WHITE = [0.9, 0.9, 0.87];
  for (let i = 0; i < N; i++) {
    const b = (i + 1) % N;
    for (const side of [1, -1]) {
      const bit = side > 0 ? 1 : 2;
      if (!(kerb[i] & bit) || !(kerb[b] & bit)) continue;
      const p = (j, w, lift) => { const o = side * (ROAD_HALF - 0.1 + w); return [px[j] - info.fz[j] * o, py[j] + lift, pz[j] + info.fx[j] * o]; };
      const a0 = p(i, 0, 0.05), a1 = p(i, 0.85, 0.085), b0 = p(b, 0, 0.05), b1 = p(b, 0.85, 0.085);
      pos.push(...a0, ...a1, ...b0, ...a1, ...b1, ...b0);
      const c = i % 2 ? RED : WHITE;
      for (let v = 0; v < 6; v++) col.push(...c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildPosts(track, railSide) {
  const { N, px, py, pz } = track;
  const STEP = Math.round(14 / track.spacing); // a post every 14 m
  const geo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
  geo.translate(0, 0.45, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 }), Math.ceil(N / STEP) * 2);
  const m = new THREE.Matrix4();
  let count = 0;
  for (let i = 0; i < N; i += STEP) {
    const b = (i + 1) % N;
    let fx = px[b] - px[i], fz = pz[b] - pz[i];
    const L = Math.hypot(fx, fz);
    fx /= L; fz /= L;
    for (const side of [-1, 1]) {
      if (railSide[i] & (side < 0 ? 1 : 2)) continue; // the guardrail replaces the posts here
      if (track.kerb && track.kerb[i] & (side > 0 ? 1 : 2)) continue; // no post standing on a kerb
      const off = side * (ROAD_HALF + 0.9);
      m.makeTranslation(px[i] - fz * off, py[i], pz[i] + fx * off);
      mesh.setMatrixAt(count++, m);
    }
  }
  mesh.count = count;
  mesh.castShadow = true;
  return mesh;
}

// Thin smoke from some of the village chimneys, bending away in the wind.
function buildSmoke(villages) {
  const PUFFS = 12, from = [];
  villages.updateMatrixWorld(true);
  villages.children.forEach((house, i) => {
    if (i % 3 || !house.children[2]) return;
    from.push(house.children[2].localToWorld(new THREE.Vector3(0, 1.3, 0)));
  });
  const n = from.length * PUFFS, pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: 2.6, vertexColors: true, transparent: true, depthWrite: false }));
  pts.frustumCulled = false;
  pts.userData.light = 1;
  pts.userData.update = (t) => {
    from.forEach((f, h) => {
      for (let k = 0; k < PUFFS; k++) {
        const o = h * PUFFS + k, a = (t * 0.085 + k / PUFFS + h * 0.37) % 1;     // 0 at the chimney, 1 gone
        pos[o * 3] = f.x + a * a * 9 + Math.sin(t * 0.7 + k * 2 + h) * a * 0.9;
        pos[o * 3 + 1] = f.y + a * 10;
        pos[o * 3 + 2] = f.z + a * a * 5 + Math.cos(t * 0.6 + k * 3) * a * 0.7;
        const v = 0.6 * pts.userData.light;
        col[o * 4] = col[o * 4 + 1] = v; col[o * 4 + 2] = v * 1.04;
        col[o * 4 + 3] = 0.3 * Math.min(1, a * 8) * (1 - a);
      }
    });
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  };
  return pts;
}

export async function buildWorld(scene, track, renderer) {
  const assets = await loadAssets(renderer);
  scene.background = assets.sky;
  scene.environment = assets.envMap;   // the sky lights everything softly
  scene.environmentIntensity = 0.6;
  scene.fog = new THREE.Fog(assets.horizon, 200, 1500);

  const sun = new THREE.DirectionalLight('#fff0dc', 3.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 320;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = 2.2;             // softer edges, as from a real sun
  scene.add(sun, sun.target);
  const sunOffset = assets.sunDir.clone().multiplyScalar(150); // sunlight comes from where the sun is in the sky photo
  // rotation between world space and the sun's own view, for snapping the shadow area (see follow)
  const fromLight = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(sunOffset, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
  const toLight = fromLight.clone().invert();
  const snap = new THREE.Vector3();

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  scene.add(buildTerrain(track, assets));
  const roadGroup = buildRoad(track, assets, maxAniso);
  const puddles = roadGroup.userData.puddles;
  scene.add(roadGroup);
  scene.add(buildShoulders(track, maxAniso));
  scene.add(buildStartLine(track));
  // Order matters: the village marks out no-build zones that trees, rocks and grass respect.
  let road = null;
  scene.traverse((o) => { if (o.material?.name === 'asphalt') road = o.material; });
  const colliders = createColliders();
  const info = roadInfo(track);
  const villages = buildVillages(track, info, colliders);
  const places = buildPlaces(track, info, colliders, villages.userData.centres);   // before the plants, so nothing grows through a building
  scene.add(places);
  const roadside = buildRoadside(track, info, colliders, villages.userData.centres);
  scene.add(roadside);
  const grass = buildGrass(track, colliders);
  { const seen = new Set(); grass.traverse((o) => { if (o.material && !seen.has(o.material)) { seen.add(o.material); leafy(o.material); } }); }   // the verge moves in the wind too
  scene.add(villages, grass);
  const trackside = buildTrackside(track, info, colliders);
  scene.add(trackside);
  const trees = buildTrees(track, maxAniso, colliders);
  scene.add(trees);
  const sky = createSky(scene, assets.sunDir);
  const smoke = buildSmoke(villages);
  scene.add(smoke);
  // how far things are drawn, in metres, for each graphics setting (Low, Medium, High, Ultra)
  const REACH = [{ tree: 0, all: 600, bush: 70, grass: 0 }, { tree: 45, all: 1000, bush: 150, grass: 110 }, { tree: 110, all: 1600, bush: 260, grass: 190 }, { tree: 170, all: 1600, bush: 320, grass: 230 }];
  let reach = REACH[2];
  const lastP = new THREE.Vector3(), ahead = new THREE.Vector3(), step = new THREE.Vector3();
  scene.add(buildRocks(track, colliders, assets.rock));
  scene.add(buildRails(track, info, colliders, assets.envMap));
  scene.add(buildSigns(track, info));
  scene.add(buildWalls(track, info, colliders, maxAniso));
  scene.add(buildGantry(track, info, colliders));
  scene.add(buildKerbs(track, info));
  scene.add(buildPosts(track, colliders.railSide));

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#27505a', roughness: 0.06, metalness: 0.55 }),
  );
  water.position.y = WATER_Y;
  scene.add(water);

  return {
    envMap: assets.envMap,
    sunDir: assets.sunDir,
    colliders, info, grass, sun, trackside, roadside, villages: villages.userData.centres,
    // evening: dim blue light, dark sky, lit windows
    // time: 0 day, 1 evening, 2 night. weather: 0 clear, 1 rain, 2 fog.
    // t: 0 day .. 1 evening .. 2 night, any value between. weather: 0 clear, 2 fog.
    // rain: 0..1 how hard it is raining. wetRoad: 0..1 how wet the tarmac is.
    setLook(t, weather, rain = weather === 1 ? 1 : 0, wetRoad = rain) {
      const fog = weather === 2;
      const i = Math.min(1, Math.floor(t)), f = Math.min(1, Math.max(0, t - i));
      const mix = (arr) => arr[i] + (arr[i + 1] - arr[i]) * f;
      const dim = fog ? 0.7 : 1 - 0.55 * rain;                           // cloud cover
      const night = Math.min(1, t);
      scene.backgroundIntensity = mix([1, 0.06, 0.025]) * dim;
      scene.environmentIntensity = mix([0.6, 0.09, 0.05]) * (fog ? 0.85 : 1 - 0.15 * rain);
      sun.intensity = mix([3.6, 0.3, 0.13]) * (fog ? 0.4 : 1 - 0.75 * rain);
      sun.color.set(fog || rain > 0.5 ? '#e4e8ee' : '#fff0dc').lerp(new THREE.Color('#9db6ee'), night);
      scene.fog.color.copy(assets.horizon).multiplyScalar(mix([1, 0.06, 0.025]) * dim);
      scene.fog.near = fog ? 12 : 200 - 140 * rain;
      scene.fog.far = fog ? 190 : 1500 - 850 * rain;
      for (const m of villages.userData.wallMats) m.emissiveIntensity = 2.2 * Math.min(1, Math.max(0, (t - 0.35) * 3));
      places.userData.setNight(Math.min(1, Math.max(0, (t - 0.35) * 3)));
      roadside.userData.setNight(Math.min(1, Math.max(0, (t - 0.35) * 3)));
      const clear = fog ? 0 : 1 - Math.min(1, rain * 1.4);
      sky.setLook(night * 0.6 + Math.max(0, t - 1) * 0.4, scene.fog.color, Math.max(0, clear));
      smoke.userData.light = mix([1, 0.12, 0.05]);
      cloudShade.value = 0.34 * Math.max(0, clear) * (1 - night);
      // a wet road is darker and shiny
      if (road) { road.roughness = 1 - 0.58 * wetRoad; road.color.set('#e0e0e0').lerp(new THREE.Color('#8c8f94'), wetRoad); }
      // puddles fill once the road is properly wet, and are the last thing to dry
      puddles.visible = wetRoad > 0.12;
      puddles.material.opacity = Math.min(1, Math.max(0, (wetRoad - 0.12) * 1.6));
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
      scene.backgroundRotation.y = 0.06 * Math.sin(wind.value / 150);   // the clouds drift, too slowly to part from the sun
      if (smoke.visible) smoke.userData.update(wind.value);
      const far = Math.min(reach.all, scene.fog.far);
      const away = (m) => Math.hypot(m.boundingSphere.center.x - p.x, m.boundingSphere.center.z - p.z) - m.boundingSphere.radius;
      for (const { hi, lo, bush } of trees.userData.lod) {
        for (let k = 0; k < hi.length; k++) {
          const d = away(hi[k]);
          if (lo) { hi[k].visible = d < reach.tree; lo[k].visible = !hi[k].visible && d < far; } else hi[k].visible = d < (bush ? Math.min(far, reach.bush) : far);
        }
      }
      places.userData.update(wind.value);
      for (const ch of grass.children) { // grass is only drawn near the car
        const b = ch.boundingSphere;
        ch.visible = Math.hypot(b.center.x - p.x, b.center.z - p.z) < reach.grass + b.radius;
      }
      // Move the shadow area in whole shadow-map pixels only, otherwise every shadow edge
      // shimmers while the car is moving.
      const texel = (sc.right - sc.left) / sun.shadow.mapSize.x;
      // and reach further in front of the car than behind it, where it can be seen
      step.copy(p).sub(lastP); lastP.copy(p); step.y = 0;
      const moved = step.length();
      if (moved > 0.02 && moved < 5) ahead.lerp(step.multiplyScalar(26 / moved), 0.03);
      snap.copy(p).add(ahead).applyQuaternion(toLight);
      snap.x = Math.round(snap.x / texel) * texel; snap.y = Math.round(snap.y / texel) * texel;
      snap.applyQuaternion(fromLight);
      sun.target.position.copy(snap);
      sun.position.copy(snap).add(sunOffset);
    },
  };
}
