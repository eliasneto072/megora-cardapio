// Cria dois lanches de exemplo em 3D (hambúrguer e copo de açaí), feitos com formas simples, no
// tamanho real, para testar o script de otimização e a página demo antes do primeiro scan de verdade.
// Os arquivos saem "brutos" (pesados, com textura PNG grande), como sai um scan, em exemplos/brutos/.
//
//   node scripts/criar-exemplos.mjs
//   node scripts/otimizar.mjs exemplos/brutos/hamburguer.glb public/cardapio/demo/3d/hamburguer.glb
//
// Quando o Elias tiver os scans do KIRI, esta parte deixa de ser usada.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const saida = join(raiz, 'exemplos', 'brutos');
mkdirSync(saida, { recursive: true });

// Gerador de números repetível (o arquivo sai igual toda vez).
let semente = 7;
const aleatorio = () => ((semente = (semente * 16807) % 2147483647) - 1) / 2147483646;

// Textura de "foto": cor base com manchas e pontinhos (gergelim, tostado). 2048 x 2048, PNG,
// pesada de propósito, como a textura 4K de um scan.
async function textura({ cor, variacao, pontos = 0, corPonto = [240, 230, 200] }) {
  const lado = 2048;
  const px = Buffer.alloc(lado * lado * 3);
  for (let i = 0; i < lado * lado; i++) {
    const r = (aleatorio() - 0.5) * variacao;
    px[i * 3] = Math.max(0, Math.min(255, cor[0] + r));
    px[i * 3 + 1] = Math.max(0, Math.min(255, cor[1] + r * 0.8));
    px[i * 3 + 2] = Math.max(0, Math.min(255, cor[2] + r * 0.6));
  }
  for (let p = 0; p < pontos; p++) {
    const cx = Math.floor(aleatorio() * lado);
    const cy = Math.floor(aleatorio() * lado * 0.55);
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -12; dx <= 12; dx++) {
        if ((dx * dx) / 144 + (dy * dy) / 36 > 1) continue;
        const x = (cx + dx + lado) % lado;
        const y = Math.min(lado - 1, Math.max(0, cy + dy));
        px.set(corPonto, (y * lado + x) * 3);
      }
    }
  }
  return sharp(px, { raw: { width: lado, height: lado, channels: 3 } }).png({ compressionLevel: 9 }).toBuffer();
}

// Malha por revolução: um perfil [raio, altura] girado em volta do eixo vertical.
// raioExtra(angulo, raio) deixa ondular (alface) ou deformar.
function revolucao(perfil, { segmentos = 256, raioExtra = null, x = 0, z = 0 } = {}) {
  const pos = [];
  const uv = [];
  const ind = [];
  for (let j = 0; j < perfil.length; j++) {
    for (let i = 0; i <= segmentos; i++) {
      const a = (i / segmentos) * Math.PI * 2;
      let [r, y] = perfil[j];
      if (raioExtra) r = raioExtra(a, r);
      pos.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      uv.push(i / segmentos, j / (perfil.length - 1));
    }
  }
  const linha = segmentos + 1;
  for (let j = 0; j < perfil.length - 1; j++) {
    for (let i = 0; i < segmentos; i++) {
      const a = j * linha + i;
      const b = a + linha;
      ind.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos, uv, ind };
}

// Caixa (pedacinho de granola, fatia de queijo).
function caixa(cx, cy, cz, lx, ly, lz, giro = 0) {
  const pos = [];
  const uv = [];
  const ind = [];
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const c = Math.cos(giro);
  const s = Math.sin(giro);
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 1, 2].map((k) => (n[k] + u[k] * du + v[k] * dv) * [lx, ly, lz][k] * 0.5);
      pos.push(cx + p[0] * c - p[2] * s, cy + p[1], cz + p[0] * s + p[2] * c);
      uv.push((du + 1) / 2, (dv + 1) / 2);
    }
    ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // A ordem acima nem sempre sai voltada para fora; as normais são recalculadas e o material
  // tem dois lados, então não aparece buraco.
  return { pos, uv, ind };
}

function juntar(partes) {
  const pos = [];
  const uv = [];
  const ind = [];
  for (const p of partes) {
    const base = pos.length / 3;
    pos.push(...p.pos);
    uv.push(...p.uv);
    ind.push(...p.ind.map((i) => i + base));
  }
  return { pos, uv, ind };
}

// Normais suaves: média das faces que tocam cada vértice.
function normais(pos, ind) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < ind.length; t += 3) {
    const [a, b, c] = [ind[t], ind[t + 1], ind[t + 2]];
    const ab = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k]);
    const ac = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k]);
    const f = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v * 3 + k] += f[k];
  }
  for (let v = 0; v < n.length; v += 3) {
    const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1;
    n[v] /= l;
    n[v + 1] /= l;
    n[v + 2] /= l;
  }
  return n;
}

function novoLanche(nome) {
  const doc = new Document();
  doc.createBuffer();
  const cena = doc.createScene(nome);
  doc.getRoot().setDefaultScene(cena);
  const raizNo = doc.createNode(nome);
  cena.addChild(raizNo);
  const adicionar = (parteNome, geo, material) => {
    // A revolução gera triângulos virados para dentro; inverte para a normal apontar para fora.
    const ind = [];
    for (let t = 0; t < geo.ind.length; t += 3) ind.push(geo.ind[t], geo.ind[t + 2], geo.ind[t + 1]);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(geo.pos)))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normais(geo.pos, ind)))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(geo.uv)))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(ind)))
      .setMaterial(material);
    raizNo.addChild(doc.createNode(parteNome).setMesh(doc.createMesh(parteNome).addPrimitive(prim)));
  };
  const material = (n, cor, { rugosidade = 0.8, textura: tex = null } = {}) => {
    const m = doc.createMaterial(n).setBaseColorFactor([...cor, 1]).setRoughnessFactor(rugosidade).setMetallicFactor(0).setDoubleSided(true);
    if (tex) m.setBaseColorTexture(doc.createTexture(n).setImage(tex).setMimeType('image/png'));
    return m;
  };
  return { doc, adicionar, material };
}

// Hambúrguer: 11 cm de largura (pão), cerca de 9 cm de altura.
async function hamburguer() {
  const { doc, adicionar, material } = novoLanche('hamburguer');
  const pao = material('pao', [1, 1, 1], { rugosidade: 0.65, textura: await textura({ cor: [196, 122, 52], variacao: 40, pontos: 900 }) });
  const carne = material('carne', [1, 1, 1], { rugosidade: 0.9, textura: await textura({ cor: [86, 50, 32], variacao: 70 }) });
  const queijo = material('queijo', [0.98, 0.72, 0.18], { rugosidade: 0.45 });
  const alface = material('alface', [0.42, 0.7, 0.2], { rugosidade: 0.6 });
  const tomate = material('tomate', [0.85, 0.16, 0.12], { rugosidade: 0.4 });

  const R = 0.055;
  // Pão de baixo: 0 a 1,8 cm, borda arredondada.
  const baixo = [[0, 0]];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * (Math.PI / 2);
    baixo.push([R - 0.006 + Math.sin(a) * 0.006, 0.006 - Math.cos(a) * 0.006]);
  }
  baixo.push([R, 0.016], [R - 0.002, 0.018], [0, 0.018]);
  adicionar('pao-baixo', revolucao(baixo), pao);
  // Carne: 1,8 a 3,4 cm, um pouco maior que o pão, borda irregular.
  adicionar(
    'carne',
    revolucao([[0, 0.018], [0.056, 0.018], [0.058, 0.022], [0.0585, 0.03], [0.056, 0.034], [0, 0.034]], {
      raioExtra: (a, r) => (r > 0.01 ? r + Math.sin(a * 7) * 0.0012 + Math.sin(a * 23) * 0.0006 : r),
    }),
    carne,
  );
  // Queijo: fatia quadrada (revolução com 4 lados), caindo nas pontas.
  adicionar('queijo', revolucao([[0, 0.034], [0.058, 0.034], [0.058, 0.031], [0, 0.0375]], { segmentos: 4 }), queijo);
  // Alface ondulada e tomate.
  adicionar(
    'alface',
    revolucao([[0, 0.037], [0.06, 0.036], [0.061, 0.041], [0, 0.043]], { raioExtra: (a, r) => (r > 0.01 ? r + Math.sin(a * 14) * 0.003 : r) }),
    alface,
  );
  adicionar('tomate', revolucao([[0, 0.043], [0.045, 0.043], [0.045, 0.049], [0, 0.049]], { segmentos: 128 }), tomate);
  // Pão de cima: cúpula de 4 cm.
  const cima = [[0, 0.049]];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * (Math.PI / 2);
    cima.push([R * Math.cos(a) * (1 - 0.02 * Math.sin(a * 2)), 0.049 + 0.004 + Math.sin(a) * 0.036]);
  }
  cima.splice(1, 0, [R, 0.049]);
  adicionar('pao-cima', revolucao(cima), pao);
  return doc;
}

// Copo de açaí de 500 ml: 12 cm de altura, boca de 9 cm, com granola e banana por cima.
async function acai() {
  const { doc, adicionar, material } = novoLanche('acai');
  const copo = material('copo', [0.95, 0.95, 0.96], { rugosidade: 0.3 });
  const creme = material('acai', [1, 1, 1], { rugosidade: 0.5, textura: await textura({ cor: [72, 22, 70], variacao: 30 }) });
  const granola = material('granola', [0.72, 0.5, 0.25], { rugosidade: 0.9 });
  const banana = material('banana', [0.98, 0.93, 0.68], { rugosidade: 0.6 });

  adicionar('copo', revolucao([[0, 0], [0.032, 0], [0.033, 0.002], [0.045, 0.1], [0.0465, 0.101], [0.0465, 0.103], [0.044, 0.103], [0.043, 0.1]]), copo);
  const topo = [[0.044, 0.098]];
  for (let k = 0; k <= 32; k++) {
    const a = (k / 32) * (Math.PI / 2);
    topo.push([0.044 * Math.cos(a), 0.1 + Math.sin(a) * 0.012]);
  }
  adicionar('acai', revolucao(topo), creme);
  const pedacos = [];
  for (let k = 0; k < 90; k++) {
    const ang = aleatorio() * Math.PI * 2;
    const r = Math.sqrt(aleatorio()) * 0.036;
    const h = 0.1 + 0.012 * Math.sqrt(Math.max(0, 1 - (r / 0.044) ** 2));
    pedacos.push(caixa(Math.cos(ang) * r, h + 0.001, Math.sin(ang) * r, 0.005, 0.003, 0.004, aleatorio() * 3));
  }
  adicionar('granola', juntar(pedacos), granola);
  const fatias = [];
  for (let k = 0; k < 6; k++) {
    const ang = (k / 6) * Math.PI * 2 + 0.3;
    const x = Math.cos(ang) * 0.024;
    const z = Math.sin(ang) * 0.024;
    fatias.push(revolucao([[0, 0.1085], [0.012, 0.1085], [0.012, 0.1125], [0, 0.1125]], { segmentos: 48, x, z }));
  }
  adicionar('banana', juntar(fatias), banana);
  return doc;
}

const io = new NodeIO();
for (const [nome, fazer] of [['hamburguer', hamburguer], ['acai', acai]]) {
  const arquivo = join(saida, `${nome}.glb`);
  await io.write(arquivo, await fazer());
  console.log(`Criado ${arquivo}`);
}
