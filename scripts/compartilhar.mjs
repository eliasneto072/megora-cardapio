// Imagem da prévia do link (WhatsApp, Instagram, Facebook): 1200 x 630, com a faixa de fotos da
// capa ao fundo e o logo da loja no meio. Sai em public/cardapio/<loja>/fotos/compartilhar.jpg;
// no lojas/<loja>.json: "compartilhar": "fotos/compartilhar.jpg".
// Uso: node scripts/compartilhar.mjs <loja>
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const loja = process.argv[2];
if (!loja) {
  console.error('Uso: node scripts/compartilhar.mjs <loja>');
  process.exit(1);
}
const d = JSON.parse(readFileSync(join('lojas', `${loja}.json`), 'utf8'));
const pasta = join('public', 'cardapio', loja);
if (!d.capa || !d.logo) {
  console.error('A loja precisa de "capa" e "logo" para a imagem de compartilhar.');
  process.exit(1);
}
const L = 1200, A = 630, LOGO = 340;
const fundo = await sharp(join(pasta, d.capa)).resize(L, A, { fit: 'cover' }).modulate({ brightness: 0.55 }).blur(1.2).toBuffer();
const anel = Buffer.from(
  `<svg width="${LOGO + 24}" height="${LOGO + 24}"><circle cx="${(LOGO + 24) / 2}" cy="${(LOGO + 24) / 2}" r="${(LOGO + 24) / 2}" fill="${d.cores.destaque}"/></svg>`,
);
const mascara = Buffer.from(`<svg width="${LOGO}" height="${LOGO}"><circle cx="${LOGO / 2}" cy="${LOGO / 2}" r="${LOGO / 2}" fill="#fff"/></svg>`);
const logo = await sharp(join(pasta, d.logo))
  .resize(LOGO, LOGO, { fit: 'cover' })
  .composite([{ input: mascara, blend: 'dest-in' }])
  .png()
  .toBuffer();
const saida = join(pasta, 'fotos', 'compartilhar.jpg');
await sharp(fundo)
  .composite([
    { input: anel, left: (L - LOGO - 24) / 2, top: (A - LOGO - 24) / 2 },
    { input: logo, left: (L - LOGO) / 2, top: (A - LOGO) / 2 },
  ])
  .jpeg({ quality: 62, mozjpeg: true })
  .toFile(saida);
console.log(`Saída: ${saida} (${(statSync(saida).size / 1024).toFixed(0)} KB)`);
