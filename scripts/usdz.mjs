// Gera o USDZ do iPhone (AR Quick Look) a partir do GLB do lanche.
//
// Sem este arquivo, o model-viewer converte o GLB na hora, e o Quick Look acende o lanche com a luz
// do ambiente: num quarto ou numa lanchonete com pouca luz, o scan (que já tem a luz das fotos)
// fica escuro e acinzentado. Aqui a própria textura também entra como brilho (emissive), na força
// de --brilho, e o lanche fica com as cores das fotos, como no Android.
//
// Uso:
//   node scripts/usdz.mjs public/cardapio/<loja>/3d/x.glb            (gera x.usdz ao lado)
//   node scripts/usdz.mjs entrada.glb saida.usdz --brilho 0,5
// Depois, no item em lojas/<loja>.json: "usdz": "3d/x.usdz".
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { crc32 } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const { values: op, positionals } = parseArgs({
  allowPositionals: true,
  options: { brilho: { type: 'string', default: '0,5' } },
});
const [entrada, saidaDada] = positionals;
if (!entrada) {
  console.error('Uso: node scripts/usdz.mjs entrada.glb [saida.usdz] [--brilho 0,5]');
  process.exit(1);
}
const saida = saidaDada ?? entrada.replace(/\.glb$/i, '.usdz');
const brilho = Number(op.brilho.replace(',', '.'));
if (!(brilho >= 0 && brilho <= 1)) {
  console.error('--brilho vai de 0 (só a luz do ambiente) a 1');
  process.exit(1);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const doc = await io.read(entrada);
const raiz = doc.getRoot();

const n = (x) => (Math.abs(x) < 1e-9 ? '0' : Number(x.toPrecision(7)).toString());
const v3 = (a, i) => `(${n(a[i])}, ${n(a[i + 1])}, ${n(a[i + 2])})`;
const arquivos = [];
const texturas = new Map();

async function textura(tex) {
  if (texturas.has(tex)) return texturas.get(tex);
  const nome = `textures/t${texturas.size}.jpg`;
  // O Quick Look lê JPEG; o fundo vira branco se a imagem tiver transparência.
  const jpg = await sharp(tex.getImage()).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
  arquivos.push([nome, jpg]);
  texturas.set(tex, nome);
  return nome;
}

const materiais = [];
async function material(mat, id) {
  const cor = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
  const tex = mat?.getBaseColorTexture();
  const nome = `M${id}`;
  const linhas = [
    `\t\tdef Material "${nome}"`,
    '\t\t{',
    `\t\t\ttoken outputs:surface.connect = </Root/Materiais/${nome}/Superficie.outputs:surface>`,
    '\t\t\tdef Shader "Superficie"',
    '\t\t\t{',
    '\t\t\t\tuniform token info:id = "UsdPreviewSurface"',
    `\t\t\t\tfloat inputs:roughness = ${n(mat?.getRoughnessFactor() ?? 1)}`,
    '\t\t\t\tfloat inputs:metallic = 0',
  ];
  if (tex) {
    const arq = await textura(tex);
    linhas.push(
      `\t\t\t\tcolor3f inputs:diffuseColor.connect = </Root/Materiais/${nome}/Cor.outputs:rgb>`,
      `\t\t\t\tcolor3f inputs:emissiveColor.connect = </Root/Materiais/${nome}/Brilho.outputs:rgb>`,
      '\t\t\t\ttoken outputs:surface',
      '\t\t\t}',
      '\t\t\tdef Shader "UV"',
      '\t\t\t{',
      '\t\t\t\tuniform token info:id = "UsdPrimvarReader_float2"',
      '\t\t\t\tstring inputs:varname = "st"',
      '\t\t\t\tfloat2 outputs:result',
      '\t\t\t}',
    );
    for (const [shader, escala] of [
      ['Cor', cor],
      ['Brilho', cor.map((c, i) => (i < 3 ? c * brilho : 1))],
    ]) {
      linhas.push(
        `\t\t\tdef Shader "${shader}"`,
        '\t\t\t{',
        '\t\t\t\tuniform token info:id = "UsdUVTexture"',
        `\t\t\t\tasset inputs:file = @${arq}@`,
        `\t\t\t\tfloat2 inputs:st.connect = </Root/Materiais/${nome}/UV.outputs:result>`,
        `\t\t\t\tfloat4 inputs:scale = (${escala.map(n).join(', ')})`,
        '\t\t\t\ttoken inputs:sourceColorSpace = "sRGB"',
        '\t\t\t\ttoken inputs:wrapS = "repeat"',
        '\t\t\t\ttoken inputs:wrapT = "repeat"',
        '\t\t\t\tfloat3 outputs:rgb',
        '\t\t\t}',
      );
    }
  } else {
    // Cor lisa (glTF guarda em luz linear; o USD também).
    linhas.push(
      `\t\t\t\tcolor3f inputs:diffuseColor = ${v3(cor, 0)}`,
      `\t\t\t\tcolor3f inputs:emissiveColor = ${v3(cor.map((c) => c * brilho), 0)}`,
      '\t\t\t\ttoken outputs:surface',
      '\t\t\t}',
    );
  }
  linhas.push('\t\t}');
  materiais.push(linhas.join('\n'));
  return nome;
}

const malhas = [];
const vistos = new Map();
let triangulos = 0;
for (const no of raiz.listNodes()) {
  const mesh = no.getMesh();
  if (!mesh) continue;
  const m = no.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMode() !== 4) continue;
    const pos = prim.getAttribute('POSITION').getArray();
    const nor = prim.getAttribute('NORMAL')?.getArray();
    const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
    if (!nor) {
      console.error(`${entrada} está sem normais: rode antes node scripts/normais.mjs ${entrada}`);
      process.exit(1);
    }
    const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    const mat = prim.getMaterial();
    if (!vistos.has(mat)) vistos.set(mat, await material(mat, vistos.size));
    const pontos = [], normais = [], st = [];
    for (let i = 0; i < pos.length; i += 3) {
      pontos.push(v3(pos, i));
      normais.push(v3(nor, i));
    }
    // O USD conta a textura de baixo para cima; o glTF, de cima para baixo.
    if (uv) for (let i = 0; i < uv.length; i += 2) st.push(`(${n(uv[i])}, ${n(1 - uv[i + 1])})`);
    triangulos += idx.length / 3;
    const id = malhas.length;
    malhas.push(
      [
        `\t\tdef Mesh "Malha${id}" (`,
        '\t\t\tprepend apiSchemas = ["MaterialBindingAPI"]',
        '\t\t)',
        '\t\t{',
        `\t\t\tmatrix4d xformOp:transform = ( ${[0, 4, 8, 12].map((r) => `(${[0, 1, 2, 3].map((c) => n(m[r + c])).join(', ')})`).join(', ')} )`,
        '\t\t\tuniform token[] xformOpOrder = ["xformOp:transform"]',
        `\t\t\tint[] faceVertexCounts = [${Array(idx.length / 3).fill(3).join(', ')}]`,
        `\t\t\tint[] faceVertexIndices = [${Array.from(idx).join(', ')}]`,
        `\t\t\tpoint3f[] points = [${pontos.join(', ')}]`,
        `\t\t\tnormal3f[] normals = [${normais.join(', ')}] (`,
        '\t\t\t\tinterpolation = "vertex"',
        '\t\t\t)',
        ...(uv ? [`\t\t\ttexCoord2f[] primvars:st = [${st.join(', ')}] (`, '\t\t\t\tinterpolation = "vertex"', '\t\t\t)'] : []),
        '\t\t\tuniform token subdivisionScheme = "none"',
        `\t\t\trel material:binding = </Root/Materiais/${vistos.get(mat)}>`,
        '\t\t}',
      ].join('\n'),
    );
  }
}

const usda = `#usda 1.0
(
\tcustomLayerData = {
\t\tstring creator = "Megora scripts/usdz.mjs"
\t}
\tdefaultPrim = "Root"
\tmetersPerUnit = 1
\tupAxis = "Y"
)

def Xform "Root" (
\tkind = "component"
)
{
\ttoken preliminary:anchoring:type = "plane"
\ttoken preliminary:planeAnchoring:alignment = "horizontal"

\tdef Scope "Malhas"
\t{
${malhas.join('\n\n')}
\t}

\tdef Scope "Materiais"
\t{
${materiais.join('\n\n')}
\t}
}
`;
arquivos.unshift(['model.usda', Buffer.from(usda)]);

// USDZ = zip sem compressão, com o início de cada arquivo alinhado em 64 bytes.
const partes = [];
const central = [];
let pos = 0;
for (const [nome, dados] of arquivos) {
  const nomeB = Buffer.from(nome);
  const semExtra = 30 + nomeB.length;
  const extraLen = (64 - ((pos + semExtra + 4) % 64)) % 64 + 4;
  const extra = Buffer.alloc(extraLen);
  extra.writeUInt16LE(0x1986, 0);
  extra.writeUInt16LE(extraLen - 4, 2);
  const crc = crc32(dados);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(dados.length, 18);
  local.writeUInt32LE(dados.length, 22);
  local.writeUInt16LE(nomeB.length, 26);
  local.writeUInt16LE(extraLen, 28);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0);
  c.writeUInt16LE(20, 4);
  c.writeUInt16LE(20, 6);
  c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(dados.length, 20);
  c.writeUInt32LE(dados.length, 24);
  c.writeUInt16LE(nomeB.length, 28);
  c.writeUInt32LE(pos, 42);
  central.push(c, nomeB);
  partes.push(local, nomeB, extra, dados);
  pos += semExtra + extraLen + dados.length;
}
const centralB = Buffer.concat(central);
const fim = Buffer.alloc(22);
fim.writeUInt32LE(0x06054b50, 0);
fim.writeUInt16LE(arquivos.length, 8);
fim.writeUInt16LE(arquivos.length, 10);
fim.writeUInt32LE(centralB.length, 12);
fim.writeUInt32LE(pos, 16);
const usdz = Buffer.concat([...partes, centralB, fim]);
writeFileSync(saida, usdz);
console.log(`Saída: ${saida} (${(usdz.length / 1024 / 1024).toFixed(2)} MB, ${triangulos.toLocaleString('pt-BR')} triângulos, brilho ${brilho})`);
