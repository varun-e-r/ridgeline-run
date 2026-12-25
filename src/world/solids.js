// Thousands of small plain-coloured solids (sunshades, balconies, water tanks, awnings), kept in map
// squares so that only those near the car are drawn.
import * as THREE from 'three';

const SQUARE = 120;

export function createSolids() {
  const squares = new Map(),
    c = new THREE.Color();
  const at = (x, z) => {
    const k = Math.floor(x / SQUARE) * 8192 + Math.floor(z / SQUARE);
    let s = squares.get(k);
    if (!s) squares.set(k, (s = { pos: [], nor: [], col: [], idx: [] }));
    return s;
  };
  const quad = (s, p, n) => {
    const o = s.pos.length / 3;
    for (const q of p) {
      s.pos.push(q[0], q[1], q[2]);
      s.nor.push(n[0], n[1], n[2]);
      s.col.push(c.r, c.g, c.b);
    }
    s.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const meshes = [];
  return {
    reach: 320,
    // a box with its middle at (x, y, z). t: along it, o: out of it. all: with its back, too
    box(x, y, z, t, o, w, h, d, colour, all = false) {
      const s = at(x, z);
      c.set(colour);
      const p = (a, b, e) => [
        x + (t[0] * a * w + o[0] * e * d) / 2,
        y + (b * h) / 2,
        z + (t[1] * a * w + o[1] * e * d) / 2,
      ];
      quad(s, [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], [o[0], 0, o[1]]);
      quad(s, [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)], [0, 1, 0]);
      quad(s, [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)], [0, -1, 0]);
      quad(s, [p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)], [t[0], 0, t[1]]);
      quad(s, [p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)], [-t[0], 0, -t[1]]);
      if (all) quad(s, [p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)], [-o[0], 0, -o[1]]);
    },
    // a thin sheet with an upper edge a-b at height y0 and a lower edge d-e at height y1, seen from both sides
    sheet(a, y0, b, d, y1, e, colour) {
      const s = at(a[0], a[1]);
      c.set(colour);
      const p = [
        [a[0], y0, a[1]],
        [b[0], y0, b[1]],
        [d[0], y1, d[1]],
        [e[0], y1, e[1]],
      ];
      const u = new THREE.Vector3(p[1][0] - p[0][0], 0, p[1][2] - p[0][2]),
        v = new THREE.Vector3(p[3][0] - p[0][0], y1 - y0, p[3][2] - p[0][2]);
      const n = u.cross(v).normalize();
      quad(s, p, [n.x, n.y, n.z]);
      quad(s, [p[3], p[2], p[1], p[0]], [-n.x, -n.y, -n.z]);
    },
    // an upright round tank with a domed lid
    tank(x, y, z, r, h, colour) {
      const s = at(x, z);
      c.set(colour);
      const N = 10;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2,
          b = ((k + 1) / N) * Math.PI * 2,
          m = (a + b) / 2;
        const p = (g, rr, yy) => [x + Math.cos(g) * rr, y + yy, z - Math.sin(g) * rr];
        quad(s, [p(a, r, 0), p(b, r, 0), p(b, r, h), p(a, r, h)], [Math.cos(m), 0, -Math.sin(m)]);
        quad(
          s,
          [p(a, r, h), p(b, r, h), p(b, r * 0.3, h * 1.18), p(a, r * 0.3, h * 1.18)],
          [Math.cos(m) * 0.5, 0.86, -Math.sin(m) * 0.5],
        );
      }
    },
    build() {
      const group = new THREE.Group(),
        mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
      for (const s of squares.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
        g.setIndex(s.idx);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        group.add(m);
        meshes.push(m);
      }
      squares.clear();
      return group;
    },
    follow(p) {
      for (const m of meshes) {
        const b = m.geometry.boundingSphere;
        const d = Math.hypot(b.center.x - p.x, b.center.z - p.z) - b.radius;
        m.visible = d < this.reach;
        m.castShadow = d < 130;
      }
    },
  };
}
