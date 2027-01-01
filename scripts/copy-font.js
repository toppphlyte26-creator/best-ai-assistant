import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('public/fonts', { recursive: true });
for (const weight of [400, 500, 600, 700, 800]) {
  const name = `inter-latin-${weight}-normal.woff2`;
  await copyFile(`node_modules/@fontsource/inter/files/${name}`, `public/fonts/${name}`);
}
await copyFile('node_modules/@fontsource/inter/LICENSE', 'public/fonts/INTER-LICENSE.txt');
