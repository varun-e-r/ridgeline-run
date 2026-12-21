// The little map in the corner: the route, the other cars, and an arrow for you.
import { PAINTS } from '../vehicles/carModel.js';
import { el } from './dom.js';

export function createMinimap({ track, car, race, traffic, police, officers }) {
  const mapCanvas = el('map');
  const mapCtx = mapCanvas.getContext('2d');
  const MAP = { size: mapCanvas.width, base: document.createElement('canvas') };
  (() => {
    // draw the route once; each frame we only add the car marker on top
    const { N, px, pz } = track;
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < N; i++) {
      if (track.off(i)) continue; // a hill climb's hidden way back is not on the map
      minX = Math.min(minX, px[i]);
      maxX = Math.max(maxX, px[i]);
      minZ = Math.min(minZ, pz[i]);
      maxZ = Math.max(maxZ, pz[i]);
    }
    const pad = 14;
    MAP.scale = (MAP.size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    MAP.ox = MAP.size / 2 - ((minX + maxX) / 2) * MAP.scale;
    MAP.oz = MAP.size / 2 - ((minZ + maxZ) / 2) * MAP.scale;
    MAP.base.width = MAP.base.height = MAP.size;
    const g = MAP.base.getContext('2d');
    g.lineJoin = 'round';
    for (const [w, c] of [
      [9, 'rgba(0,0,0,0.55)'],
      [5, '#f2f2ee'],
    ]) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.beginPath();
      let pen = false;
      for (let i = 0; i <= N; i += 4) {
        const k = i % N;
        if (track.off(k)) {
          pen = false;
          continue;
        }
        g[pen ? 'lineTo' : 'moveTo'](MAP.ox + px[k] * MAP.scale, MAP.oz + pz[k] * MAP.scale);
        pen = true;
      }
      if (!track.climb) g.closePath();
      g.stroke();
    }
    g.fillStyle = '#ffb347'; // start line (on a hill climb, the finish at the top)
    g.fillRect(MAP.ox + px[0] * MAP.scale - 7, MAP.oz + pz[0] * MAP.scale - 7, 14, 14);
    if (track.climb) {
      const k = track.climb.start;
      g.fillStyle = '#5be37a';
      g.fillRect(MAP.ox + px[k] * MAP.scale - 7, MAP.oz + pz[k] * MAP.scale - 7, 14, 14);
    }
  })();
  return function update() {
    const s = car.state;
    mapCtx.clearRect(0, 0, MAP.size, MAP.size);
    mapCtx.drawImage(MAP.base, 0, 0);
    for (const r of [...race.rivals, ...traffic.cars, ...police.cars]) {
      mapCtx.fillStyle = r.police
        ? Math.floor(performance.now() / 180) % 2
          ? '#ff3b3b'
          : '#3b7bff'
        : r.remote && r.paint
          ? PAINTS[r.paint].css
          : '#5ec8ff';
      mapCtx.strokeStyle = '#06202e';
      mapCtx.lineWidth = 3;
      mapCtx.beginPath();
      mapCtx.arc(MAP.ox + r.x * MAP.scale, MAP.oz + r.z * MAP.scale, 9, 0, Math.PI * 2);
      mapCtx.stroke();
      mapCtx.fill();
    }
    if (officers().strip) {
      const S = officers().strip;
      mapCtx.strokeStyle = '#ffd21f';
      mapCtx.lineWidth = 7;
      mapCtx.beginPath();
      mapCtx.moveTo(MAP.ox + (S.x + S.fz * 45) * MAP.scale, MAP.oz + (S.z - S.fx * 45) * MAP.scale);
      mapCtx.lineTo(MAP.ox + (S.x - S.fz * 45) * MAP.scale, MAP.oz + (S.z + S.fx * 45) * MAP.scale);
      mapCtx.stroke();
    }
    mapCtx.save();
    mapCtx.translate(MAP.ox + s.x * MAP.scale, MAP.oz + s.z * MAP.scale);
    mapCtx.rotate(Math.atan2(Math.cos(s.yaw), Math.sin(s.yaw)) + Math.PI / 2); // arrow points the way the car faces
    mapCtx.fillStyle = '#ff4a2a';
    mapCtx.strokeStyle = '#fff';
    mapCtx.lineWidth = 4;
    mapCtx.beginPath();
    mapCtx.moveTo(0, -20);
    mapCtx.lineTo(13, 14);
    mapCtx.lineTo(-13, 14);
    mapCtx.closePath();
    mapCtx.stroke();
    mapCtx.fill();
    mapCtx.restore();
  };
}
