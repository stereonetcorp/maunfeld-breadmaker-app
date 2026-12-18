/* Генерация иконок: web PNG + Android mipmap / adaptive-icon.
   Запуск: npm run icons  (из корня репозитория) */
import sharp from 'sharp';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BG = '#2A1608';
const DENSITY = { mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4 };
const out = (...p) => path.join(ROOT, ...p);
const ensure = dir => mkdir(dir, { recursive:true });

async function readSvg(...p) {
  const file = out(...p);
  if (!existsSync(file)) throw new Error(`Не найден файл ${file}`);
  return readFile(file);
}

async function web() {
  const dir = out('docs', 'icons');
  await ensure(dir);
  const full = await readSvg('docs', 'icons', 'icon.svg');
  const mask = await readSvg('docs', 'icons', 'maskable.svg');

  const jobs = [
    [full, 192, 'icon-192.png'],
    [full, 512, 'icon-512.png'],
    [full, 180, 'apple-touch-icon.png'],
    [full, 32,  'favicon-32.png'],
    [mask, 512, 'maskable-512.png']
  ];
  for (const [buf, size, name] of jobs) {
    await sharp(buf, { density:384 }).resize(size, size).png({ compressionLevel:9 }).toFile(path.join(dir, name));
  }
  console.log('✓ web-иконки: icon-192, icon-512, maskable-512, apple-touch-icon, favicon-32');
}

async function android() {
  if (!existsSync(out('android', 'app', 'src', 'main', 'res'))) {
    console.log('• android/ ещё не создан — Android-иконки пропущены (это нормально до cap add android)');
    return;
  }
  const res = out('android', 'app', 'src', 'main', 'res');
  const legacy = await readSvg('docs', 'icons', 'icon.svg');
  const fore = await readSvg('assets', 'icon-foreground.svg');

  for (const [dpi, k] of Object.entries(DENSITY)) {
    const dir = path.join(res, `mipmap-${dpi}`);
    await ensure(dir);

    const size = Math.round(48 * k);
    const square = await sharp(legacy, { density:384 }).resize(size, size).png().toBuffer();
    await writeFile(path.join(dir, 'ic_launcher.png'), square);

    const circle = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`
    );
    const round = await sharp(square).composite([{ input:circle, blend:'dest-in' }]).png().toBuffer();
    await writeFile(path.join(dir, 'ic_launcher_round.png'), round);

    const fsize = Math.round(108 * k);
    await sharp(fore, { density:384 }).resize(fsize, fsize).png()
      .toFile(path.join(dir, 'ic_launcher_foreground.png'));
  }

  const anydpi = path.join(res, 'mipmap-anydpi-v26');
  await ensure(anydpi);
  const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  await writeFile(path.join(anydpi, 'ic_launcher.xml'), adaptive);
  await writeFile(path.join(anydpi, 'ic_launcher_round.xml'), adaptive);

  const values = path.join(res, 'values');
  await ensure(values);
  await writeFile(path.join(values, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);

  console.log('✓ android-иконки: legacy + round + adaptive (5 плотностей)');
}

try {
  await web();
  await android();
} catch (err) {
  console.error('✗ Ошибка генерации иконок:', err.message);
  process.exit(1);
}