import { defineConfig } from 'vite';
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

// After a build, write offline.json: every file of the game with its size and fingerprint, and one
// code that changes whenever any file changes. It is also written into sw.js,
// the offline helper, which uses it to save the game.
function offlineList() {
  let out = 'dist';
  return {
    name: 'offline-list',
    apply: 'build',
    configResolved(c) {
      out = c.build.outDir;
    },
    closeBundle() {
      const files = [],
        hash = createHash('sha1');
      const walk = (dir) => {
        for (const n of readdirSync(dir).sort()) {
          const p = join(dir, n),
            s = statSync(p);
          if (s.isDirectory()) walk(p);
          else {
            const rel = relative(out, p).split('\\').join('/');
            if (rel === 'offline.json' || rel === 'sw.js' || rel.startsWith('.') || rel.endsWith('.md')) continue;
            const data = readFileSync(p),
              one = createHash('sha1').update(data).digest('hex').slice(0, 10);
            files.push([rel, s.size, one]);
            hash.update(rel);
            hash.update(one);
          }
        }
      };
      walk(out);
      const list = JSON.stringify({ v: hash.digest('hex').slice(0, 12), files });
      writeFileSync(join(out, 'offline.json'), list);
      const sw = join(out, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').replace('self.__LIST__', list));
    },
  };
}

export default defineConfig({
  base: './', // so the built game works from any folder on a web host
  server: { port: 5173, strictPort: true },
  plugins: [offlineList()],
});
