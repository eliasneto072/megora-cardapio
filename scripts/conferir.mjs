// Conferência do cardápio: roda em "npm run verificar", no CI e antes de "npm run deploy".
// Para antes de tocar no Cloudflare se:
//   - a configuração sair de megora.com.br/cardapio (o resto do domínio é do site e dos outros sistemas);
//   - a página de uma loja estiver diferente do arquivo de dados (lojas/<loja>.json): rode npm run montar;
//   - a página apontar para um arquivo que não existe, ou usar caminho relativo;
//   - tiver script ou estilo dentro do HTML, ou a regra de segurança (CSP) for aberta para fora;
//   - um modelo 3D passar de 5 MB ou não tiver passado pelo npm run otimizar;
//   - uma foto passar de 60 KB (o cardápio abre no 4G fraco);
//   - o model-viewer em public/cardapio/vendor/ estiver diferente do instalado (npm run vendor).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arquivos as arquivosVendor } from './copiar-vendor.mjs';
import { montar } from './montar.mjs';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const erros = [];
const erro = (texto) => erros.push(texto);

// 1. Configuração do Cloudflare
const semComentarios = readFileSync(join(raiz, 'wrangler.jsonc'), 'utf8')
  .split('\n')
  .filter((l) => !l.trim().startsWith('//'))
  .join('\n');
const config = JSON.parse(semComentarios);
if (config.name !== 'megora-cardapio') erro(`nome do Worker deveria ser megora-cardapio, está ${config.name}`);
const rotas = (config.routes ?? []).map((r) => `${r.pattern}|${r.zone_name}|${r.custom_domain ?? false}`).sort();
const esperadas = ['megora.com.br/cardapio/*|megora.com.br|false', 'megora.com.br/cardapio|megora.com.br|false'].sort();
if (JSON.stringify(rotas) !== JSON.stringify(esperadas)) erro(`rotas devem ser só megora.com.br/cardapio e megora.com.br/cardapio/*: ${rotas.join(', ')}`);
for (const proibido of ['d1_databases', 'kv_namespaces', 'durable_objects', 'triggers', 'custom_domain', '"main"']) {
  if (semComentarios.includes(proibido)) erro(`a configuração não pode ter ${proibido} (este projeto só tem arquivos)`);
}
if (config.workers_dev !== false) erro('workers_dev precisa ser false');
if (config.assets?.directory !== './public') erro('assets.directory precisa ser ./public');

// 2. Arquivos: tudo dentro de public/cardapio/ (fora disso, o endereço não chega)
const publico = join(raiz, 'public');
const todos = [];
const andar = (pasta) => {
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) andar(caminho);
    else todos.push(relative(publico, caminho).replaceAll('\\', '/'));
  }
};
andar(publico);
for (const arquivo of todos) {
  if (!['_headers', '_redirects'].includes(arquivo) && !arquivo.startsWith('cardapio/')) erro(`public/${arquivo} está fora de public/cardapio/ e nunca seria servido`);
}
const existe = (caminho) => todos.includes(caminho.replace(/^\//, ''));

// 3. Páginas das lojas iguais ao arquivo de dados
const { saida, problemas } = montar();
erros.push(...problemas);
for (const [caminho, conteudo] of Object.entries(saida)) {
  const atual = existsSync(join(raiz, caminho)) ? readFileSync(join(raiz, caminho), 'utf8') : null;
  if (atual !== conteudo) erro(`${caminho} está diferente de lojas/*.json: rode npm run montar e publique de novo`);
}
// teste-ra/ não é loja: é a página de teste do Ver na mesa.
for (const pagina of todos.filter((a) => /^cardapio\/[^/]+\/index\.html$/.test(a) && a !== 'cardapio/teste-ra/index.html')) {
  if (!Object.hasOwn(saida, `public/${pagina}`)) erro(`public/${pagina} não tem arquivo de dados em lojas/ (apague a pasta ou crie o .json)`);
}

// 4. Cada página só aponta para arquivos que existem, com caminho começando por /cardapio/;
//    nada de script ou estilo dentro do HTML (a regra de segurança bloqueia)
for (const pagina of todos.filter((a) => a.startsWith('cardapio/') && a.endsWith('.html'))) {
  const html = readFileSync(join(publico, pagina), 'utf8');
  for (const [, atributo, valor] of html.matchAll(/\b(src|href|data-modelo|data-ios|data-poster)="([^"]+)"/g)) {
    if (/^(https:|mailto:|tel:|#)/.test(valor)) continue;
    if (!valor.startsWith('/cardapio/')) {
      erro(`${pagina}: ${atributo}="${valor}" precisa começar com /cardapio/`);
      continue;
    }
    if (!existe(valor)) erro(`${pagina}: ${atributo}="${valor}" aponta para um arquivo que não existe`);
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) erro(`${pagina}: tem script dentro do HTML (vai para um arquivo .js)`);
  if (/<style\b/i.test(html) || /\sstyle="/i.test(html)) erro(`${pagina}: tem estilo dentro do HTML (vai para o .css)`);
  if (/\son[a-z]+="/i.test(html)) erro(`${pagina}: tem onclick/onload no HTML (vai para o .js)`);
}
// Os caminhos fixos do cardapio.js (model-viewer, Draco)
const js = readFileSync(join(publico, 'cardapio', 'cardapio.js'), 'utf8');
for (const [, caminho] of js.matchAll(/'(\/cardapio\/vendor\/[^']+)'/g)) {
  if (caminho.endsWith('/') ? !todos.some((a) => a.startsWith(caminho.slice(1))) : !existe(caminho)) erro(`cardapio.js aponta para ${caminho}, que não existe`);
}

// 5. Regra de segurança (CSP) fechada
const headers = readFileSync(join(publico, '_headers'), 'utf8');
const csp = headers.match(/^\/cardapio\/\*\n(?:\s+.+\n)*?\s+Content-Security-Policy: (.+)$/m)?.[1];
if (!csp) erro('_headers: falta a Content-Security-Policy de /cardapio/*');
else {
  if (csp.includes("'unsafe-inline'") || csp.includes("'unsafe-eval'")) erro("_headers: a CSP não pode ter 'unsafe-inline' nem 'unsafe-eval'");
  if (/https?:|\*/.test(csp)) erro('_headers: a CSP não pode liberar outros sites (tudo fica na Megora)');
  for (const regra of ["default-src 'none'", "frame-ancestors 'none'", "base-uri 'none'"]) if (!csp.includes(regra)) erro(`_headers: a CSP precisa ter ${regra}`);
  // O model-viewer traz um bloco <style> dentro dele; a CSP libera só esse bloco, pela impressão
  // digital (sha256). Se o model-viewer mudar de versão, a impressão muda junto.
  const mv = readFileSync(join(publico, 'cardapio', 'vendor', 'model-viewer.min.js'), 'utf8');
  const blocos = [...mv.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const naCsp = csp.match(/'sha256-[^']+'/g) ?? [];
  if (JSON.stringify(blocos.sort()) !== JSON.stringify(naCsp.sort())) {
    erro(`_headers: a impressão do estilo do model-viewer na CSP (style-src) precisa ser ${blocos.join(' ')}; está ${naCsp.join(' ') || 'faltando'}`);
  }
}
for (const linha of headers.split('\n')) {
  if (/^\//.test(linha) && !/^\/cardapio(\/|$)/.test(linha)) erro(`_headers: ${linha} está fora de /cardapio`);
}
if (todos.includes('_redirects')) {
  for (const linha of readFileSync(join(publico, '_redirects'), 'utf8').split('\n')) {
    const [origem, destino] = linha.trim().split(/\s+/);
    if (!origem || origem.startsWith('#')) continue;
    if (!/^\/cardapio(\/|$)/.test(origem)) erro(`_redirects: ${origem} está fora de /cardapio`);
    if (!destino) erro(`_redirects: ${origem} sem destino`);
  }
}

// Maior lado de uma imagem JPEG ou PNG, lido do cabeçalho (0 se não souber).
function ladoImagem(b) {
  if (b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return Math.max(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return 0;
      const marca = b[i + 1];
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return Math.max(b.readUInt16BE(i + 5), b.readUInt16BE(i + 7));
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return 0;
}

// 6. Tamanhos: fotos até 60 KB; modelo 3D até 5 MB (acima de 3 MB, só com Draco); nenhum arquivo acima de
//    25 MiB (limite da Cloudflare no plano grátis)
const MB = 1024 * 1024;
for (const arquivo of todos) {
  const tamanho = statSync(join(publico, arquivo)).size;
  if (tamanho > 25 * MB) erro(`public/${arquivo} passa de 25 MiB, o limite da Cloudflare`);
  if (/\.(png|jpe?g|webp)$/.test(arquivo) && tamanho > 60 * 1024) erro(`public/${arquivo} tem ${(tamanho / 1024).toFixed(0)} KB; o limite de foto é 60 KB`);
  if (arquivo.endsWith('.usdz') && tamanho > 8 * MB) erro(`public/${arquivo} tem ${(tamanho / MB).toFixed(1)} MB; o limite do USDZ é 8 MB`);
  if (arquivo.endsWith('.glb')) {
    if (tamanho > 5 * MB) erro(`public/${arquivo} tem ${(tamanho / MB).toFixed(1)} MB; o limite é 5 MB (npm run otimizar -- ... --textura 1024)`);
    const glb = readFileSync(join(publico, arquivo));
    if (glb.toString('latin1', 0, 4) !== 'glTF') {
      erro(`public/${arquivo} não é um arquivo GLB`);
      continue;
    }
    const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
    if (tamanho > 3 * MB && !json.extensionsUsed?.includes('KHR_draco_mesh_compression'))
      erro(`public/${arquivo} tem mais de 3 MB sem compressão: npm run otimizar -- ... --draco (ou menos triângulos)`);
    // Sem normais, o iPhone (AR Quick Look) mostra o modelo cinza e apagado.
    if ((json.meshes ?? []).some((m) => m.primitives.some((p) => !p.attributes.NORMAL)))
      erro(`public/${arquivo} está sem normais (fica cinza no iPhone): node scripts/normais.mjs public/${arquivo}`);
    if ((json.images ?? []).some((i) => i.uri && !i.uri.startsWith('data:'))) erro(`public/${arquivo} aponta para textura fora do arquivo`);
    // O Scene Viewer (Ver na mesa no Android) só lê textura JPEG ou PNG de até 2048 x 2048.
    const binInicio = 20 + glb.readUInt32LE(12) + 8;
    for (const img of json.images ?? []) {
      if (img.bufferView === undefined) continue;
      const vista = json.bufferViews[img.bufferView];
      const bytes = glb.subarray(binInicio + (vista.byteOffset ?? 0), binInicio + (vista.byteOffset ?? 0) + vista.byteLength);
      if (img.mimeType === 'image/webp') {
        erro(`public/${arquivo} tem textura WebP, que o Ver na mesa do Android não lê: npm run otimizar -- ... --formato jpeg`);
        continue;
      }
      const lado = ladoImagem(bytes);
      if (lado > 2048) erro(`public/${arquivo} tem textura de ${lado} px; o Ver na mesa do Android aceita até 2048 (npm run otimizar -- ... --textura 2048)`);
    }
  }
}

// 7. model-viewer e Draco em vendor/ iguais aos instalados (só confere se node_modules existir)
if (existsSync(join(raiz, 'node_modules', '@google', 'model-viewer'))) {
  for (const [de, para] of arquivosVendor) {
    const copia = join(publico, 'cardapio', 'vendor', para);
    if (!existsSync(copia) || !readFileSync(join(raiz, de)).equals(readFileSync(copia))) erro(`public/cardapio/vendor/${para} diferente do instalado: rode npm run vendor`);
  }
}

if (erros.length) {
  console.error('Conferência falhou:\n- ' + erros.join('\n- '));
  process.exit(1);
}
const lojas = Object.keys(saida).filter((c) => c.endsWith('index.html')).length;
console.log(`Conferência ok: ${todos.length} arquivos em megora.com.br/cardapio, ${lojas} loja(s), modelos 3D comprimidos e dentro do peso.`);
