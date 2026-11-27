// main.ts — DANGER ZONE v7 hand-in. Copies game/ and screenshots/ from this
// repository into the output directory and writes dossier.json with
// buildDossier from vendor/makefun-game.ts (the kit's copy, unchanged).
// It never deletes anything: it only creates the output directory and
// writes files into it, so the grading user can run it over an existing
// /output without the v4 failure (deleting the output folder).
import { buildDossier } from './vendor/makefun-game.ts';
import { mkdirSync, readdirSync, copyFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname);
const OUT = process.env.MAKEFUN_OUTPUT_DIR ? resolve(process.env.MAKEFUN_OUTPUT_DIR) : '/output';

function copyTree(srcDir: string, dstDir: string): void {
  mkdirSync(dstDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    const src = join(srcDir, name);
    const dst = join(dstDir, name);
    const st = statSync(src);
    if (st.isDirectory()) {
      copyTree(src, dst);
    } else if (st.isFile()) {
      copyFileSync(src, dst);
    }
  }
}

mkdirSync(OUT, { recursive: true });
copyTree(join(ROOT, 'game'), join(OUT, 'game'));
copyTree(join(ROOT, 'screenshots'), join(OUT, 'screenshots'));

const dossier = buildDossier(OUT, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(OUT, 'dossier.json'), dossier);
console.log('v7 hand-in written to ' + OUT);
