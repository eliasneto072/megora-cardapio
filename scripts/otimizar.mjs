// Deixa o modelo 3D de um lanche leve para abrir no celular (alvo: 2 a 5 MB).
//
//   npm run otimizar -- entrada.glb saida.glb
//   npm run otimizar -- entrada.glb saida.glb --largura-cm 11
//
// O que faz, nesta ordem:
//   1. Mostra o tamanho do lanche em centímetros (confira com a medida da régua).
//   2. Com --largura-cm, ajusta o tamanho para a largura medida (o lado maior, visto de cima).
//   3. Põe o lanche "em pé" na origem: a base encosta na mesa no Ver na mesa.
//   4. Junta partes repetidas e tira o que não é usado.
//   5. Simplifica a malha se passar de 50 mil triângulos (--triangulos para mudar). É a faixa
//      que o Scene Viewer (Ver na mesa do Android) recomenda.
//   6. Texturas em JPEG, no máximo 2048 x 2048 (--textura 1024 para diminuir). É o limite do
//      Scene Viewer, o Ver na mesa do Android: textura WebP ou maior que 2048 ele não abre.
//   7. Só com --draco comprime a malha com Draco. Sem Draco o arquivo fica maior, mas abre
//      em qualquer app de realidade aumentada do Android.
//
// Não edita o modelo (cortar prato, fechar buraco): isso é no KIRI ou no Blender, antes.
import { statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Logger, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { center, dedup, draco, flatten, instance, join, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { normaisSuaves } from './normais.mjs';

const { values: op, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'largura-cm': { type: 'string' },
    textura: { type: 'string', default: '2048' },
    formato: { type: 'string', default: 'jpeg' },
    triangulos: { type: 'string', default: '50000' },
    draco: { type: 'boolean', default: false },
  },
});
const [entrada, saida] = positionals;
if (!entrada || !saida) {
  console.error('Uso: npm run otimizar -- entrada.glb saida.glb [--largura-cm 11] [--textura 2048] [--formato webp|jpeg] [--triangulos 100000]');
  process.exit(1);
}
if (!['webp', 'jpeg'].includes(op.formato)) {
  console.error('--formato precisa ser webp ou jpeg');
  process.exit(1);
}
const ladoTextura = Number(op.textura);
if (!(ladoTextura > 0 && ladoTextura <= 2048)) {
  console.error('--textura vai até 2048 (o Ver na mesa do Android não abre textura maior)');
  process.exit(1);
}
const maxTriangulos = Number(op.triangulos);

const mb = (bytes) => (bytes / 1024 / 1024).toFixed(2).replace('.', ',') + ' MB';
const cm = (metros) => (metros * 100).toFixed(1).replace('.', ',');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });

const doc = await io.read(entrada);
doc.setLogger(new Logger(Logger.Verbosity.WARN));
const cena = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];

function medidas() {
  const { min, max } = getBounds(cena);
  return { largura: max[0] - min[0], altura: max[1] - min[1], profundidade: max[2] - min[2] };
}
function triangulos() {
  let total = 0;
  for (const malha of doc.getRoot().listMeshes()) {
    for (const p of malha.listPrimitives()) {
      const ind = p.getIndices();
      total += (ind ? ind.getCount() : p.getAttribute('POSITION').getCount()) / 3;
    }
  }
  return Math.round(total);
}
const descrever = ({ largura, altura, profundidade }) =>
  `${cm(largura)} cm de largura x ${cm(profundidade)} cm de fundo x ${cm(altura)} cm de altura`;

console.log(`Entrada: ${entrada} (${mb(statSync(entrada).size)}, ${triangulos().toLocaleString('pt-BR')} triângulos)`);
let m = medidas();
console.log(`Tamanho no arquivo: ${descrever(m)}`);

if (op['largura-cm']) {
  const alvo = Number(op['largura-cm'].replace(',', '.')) / 100;
  const atual = Math.max(m.largura, m.profundidade);
  const fator = alvo / atual;
  for (const no of cena.listChildren()) {
    no.setTranslation(no.getTranslation().map((v) => v * fator));
    no.setScale(no.getScale().map((v) => v * fator));
  }
  m = medidas();
  console.log(`Ajustado para ${op['largura-cm']} cm de largura: ${descrever(m)}`);
}
const maior = Math.max(m.largura, m.altura, m.profundidade);
if (maior < 0.03 || maior > 0.6) {
  console.warn(
    `ATENÇÃO: o lanche tem ${cm(maior)} cm no lado maior. Parece fora da escala real (o arquivo deve estar em metros).` +
      ' Reescale no KIRI pela medida da régua ou use --largura-cm.',
  );
}

await MeshoptSimplifier.ready;
const antes = triangulos();
await doc.transform(
  center({ pivot: 'below' }),
  dedup(),
  instance(),
  flatten(),
  join(),
  weld(),
  ...(antes > maxTriangulos ? [simplify({ simplifier: MeshoptSimplifier, ratio: maxTriangulos / antes, error: 0.001 })] : []),
  // Scan do KIRI vem sem normais: sem elas, o iPhone (AR Quick Look) mostra o lanche cinza.
  normaisSuaves(),
  resample(),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: op.formato, resize: [ladoTextura, ladoTextura], quality: 85 }),
  ...(op.draco ? [draco()] : []),
);

await io.write(saida, doc);
const tamanho = statSync(saida).size;
const texturas = doc
  .getRoot()
  .listTextures()
  .map((t) => {
    const [l, a] = t.getSize() ?? [0, 0];
    return `${l}x${a} ${t.getMimeType().replace('image/', '')}`;
  });
console.log(`Saída: ${saida} (${mb(tamanho)}, ${triangulos().toLocaleString('pt-BR')} triângulos, texturas: ${texturas.join(', ') || 'nenhuma'})`);
console.log(`Tamanho final: ${descrever(medidas())}`);

if (tamanho > 25 * 1024 * 1024) {
  console.error('ERRO: passa de 25 MiB, o limite de arquivo da Cloudflare. Use --textura 1024.');
  process.exit(1);
} else if (tamanho > 5 * 1024 * 1024) {
  console.warn('ATENÇÃO: passou de 5 MB (demora no 4G). Tente --textura 1024 ou --triangulos 60000.');
  process.exitCode = 2;
} else {
  console.log('Peso ok (até 5 MB).');
}
