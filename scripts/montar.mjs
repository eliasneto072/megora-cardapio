// Monta a página de cada loja a partir do arquivo de dados dela.
//
//   lojas/<loja>.json  ->  public/cardapio/<loja>/index.html e public/cardapio/<loja>/loja.css
//
//   npm run montar              monta todas as lojas
//   npm run montar -- demo      monta só a demo
//
// Trocar preço, nome ou descrição: edite lojas/<loja>.json, rode npm run montar e publique.
// Fotos e modelos 3D ficam em public/cardapio/<loja>/fotos/ e public/cardapio/<loja>/3d/.
// A conferência (npm run verificar) para se a página publicada estiver diferente do arquivo de dados.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const pastaLojas = join(raiz, 'lojas');

const esc = (texto) =>
  String(texto).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const reais = (valor) => 'R$ ' + valor.toFixed(2).replace('.', ',');
const ancora = (texto) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// Confere o arquivo de dados e devolve a lista de problemas (vazia = ok).
export function conferirDados(dados, arquivo) {
  const p = [];
  const problema = (t) => p.push(`${arquivo}: ${t}`);
  if (!/^[a-z0-9-]+$/.test(dados.loja ?? '')) problema('"loja" precisa ser só letras minúsculas, números e hífen (vira o endereço)');
  if (`${dados.loja}.json` !== arquivo) problema(`o arquivo deveria se chamar ${dados.loja}.json`);
  if (!dados.nome) problema('falta "nome"');
  for (const cor of ['fundo', 'cartao', 'texto', 'suave', 'destaque']) {
    if (!/^#[0-9a-fA-F]{6}$/.test(dados.cores?.[cor] ?? '')) problema(`cores.${cor} precisa ser uma cor como #f3a73b`);
  }
  const pastaLoja = join(raiz, 'public', 'cardapio', dados.loja ?? '');
  if (dados.logo && !/^fotos\/[a-z0-9-]+\.(webp|jpg|png)$/.test(dados.logo)) problema('o "logo" fica em fotos/ (webp, jpg ou png)');
  else if (dados.logo && !existsSync(join(pastaLoja, dados.logo))) problema(`logo "${dados.logo}" não existe em public/cardapio/${dados.loja}/`);
  const ids = new Set();
  if (!Array.isArray(dados.categorias) || !dados.categorias.length) problema('falta "categorias"');
  for (const cat of dados.categorias ?? []) {
    if (!cat.nome) problema('categoria sem "nome"');
    for (const item of cat.itens ?? []) {
      const quem = `item "${item.nome ?? item.id}"`;
      if (!/^[a-z0-9-]+$/.test(item.id ?? '')) problema(`${quem}: "id" precisa ser só letras minúsculas, números e hífen`);
      if (ids.has(item.id)) problema(`${quem}: "id" repetido`);
      ids.add(item.id);
      if (!item.nome) problema(`${quem}: falta "nome"`);
      if (typeof item.preco !== 'number' || !(item.preco > 0)) problema(`${quem}: "preco" precisa ser um número, como 29.9`);
      for (const campo of ['foto', 'modelo', 'usdz']) {
        if (item[campo] && !existsSync(join(pastaLoja, item[campo]))) problema(`${quem}: ${campo} "${item[campo]}" não existe em public/cardapio/${dados.loja}/`);
      }
      if (item.foto && !/^fotos\/[a-z0-9-]+\.(webp|jpg|png)$/.test(item.foto)) problema(`${quem}: a foto fica em fotos/ (webp, jpg ou png)`);
      if (item.modelo && !/^3d\/[a-z0-9-]+\.glb$/.test(item.modelo)) problema(`${quem}: o modelo fica em 3d/ e termina em .glb`);
      if (item.usdz && !/^3d\/[a-z0-9-]+\.usdz$/.test(item.usdz)) problema(`${quem}: o USDZ fica em 3d/ e termina em .usdz`);
      if (item.usdz && !item.modelo) problema(`${quem}: tem USDZ mas não tem o modelo .glb`);
      if (item.modelo && !item.medida) problema(`${quem}: lanche em 3D precisa de "medida" (o tamanho real, mostrado ao cliente)`);
      if (item.precoDe !== undefined && !(typeof item.precoDe === 'number' && item.precoDe > item.preco))
        problema(`${quem}: "precoDe" (o preço antigo, riscado) precisa ser um número maior que "preco"`);
    }
  }
  return p;
}

function pagina(d) {
  const base = `/cardapio/${d.loja}`;
  const icones = `
  <svg class="icones" aria-hidden="true" focusable="false">
    <symbol id="i-mesa" viewBox="0 0 24 24"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/></symbol>
    <symbol id="i-fechar" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>
  </svg>`;
  const nav = d.categorias.map((c) => `<a href="#${ancora(c.nome)}">${esc(c.nome)}</a>`).join('\n      ');
  const secoes = d.categorias
    .map((c) => {
      const itens = c.itens
        .map((i) => {
          const foto = i.foto
            ? `\n          <img class="foto" src="${base}/${i.foto}" alt="" width="600" height="600" loading="lazy" decoding="async">`
            : '';
          const ver = i.modelo
            ? `
            <button type="button" class="ver-3d" data-modelo="${base}/${i.modelo}"${i.usdz ? ` data-ios="${base}/${i.usdz}"` : ''}${
                i.foto ? ` data-poster="${base}/${i.foto}"` : ''
              } data-nome="${esc(i.nome)}" data-medida="${esc(i.medida)}">
              <svg aria-hidden="true"><use href="#i-mesa"/></svg> Ver na mesa
            </button>`
            : '';
          return `
        <li class="item${i.modelo ? ' tem-3d' : ''}" id="${i.id}">${foto}
          <div class="info">
            <h3>${esc(i.nome)}</h3>${i.descricao ? `\n            <p class="descricao">${esc(i.descricao)}</p>` : ''}
            <p class="preco">${
              i.precoDe ? `<s class="preco-de">${reais(i.precoDe)}</s> ` : ''
            }${reais(i.preco)}</p>${ver}
          </div>
        </li>`;
        })
        .join('');
      return `
    <section class="categoria" id="${ancora(c.nome)}" aria-labelledby="${ancora(c.nome)}-titulo">
      <h2 id="${ancora(c.nome)}-titulo">${esc(c.nome)}</h2>
      <ul class="itens">${itens}
      </ul>
    </section>`;
    })
    .join('\n');

  return `<!doctype html>
<!-- Página montada por scripts/montar.mjs a partir de lojas/${d.loja}.json. Não edite aqui: edite o arquivo de dados e rode npm run montar. -->
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="${d.cores.fundo}">
  <title>${esc(d.nome)} | Cardápio</title>
  <meta name="description" content="${esc(`Cardápio de ${d.nome}${d.cidade ? `, ${d.cidade}` : ''}.`)}">
  <link rel="canonical" href="https://megora.com.br${base}">${d.indexar === false ? '\n  <meta name="robots" content="noindex">' : ''}
  <link rel="stylesheet" href="/cardapio/cardapio.css">
  <link rel="stylesheet" href="${base}/loja.css">
  <script src="/cardapio/cardapio.js" defer></script>
</head>
<body>${icones}
  <header class="topo${d.logo ? ' com-logo' : ''}">${
    d.logo ? `\n    <img class="logo" src="${base}/${d.logo}" alt="" width="320" height="320">` : ''
  }
    <h1>${esc(d.nome)}</h1>${d.cidade ? `\n    <p class="cidade">${esc(d.cidade)}</p>` : ''}${
    d.horario ? `\n    <p class="horario">${esc(d.horario)}</p>` : ''
  }${d.chamada ? `\n    <p class="chamada">${esc(d.chamada)}</p>` : ''}
    <nav class="atalhos" aria-label="Categorias">
      ${nav}
    </nav>
  </header>

  <main>${secoes}
  </main>

  <footer class="rodape">${d.aviso ? `\n    <p class="aviso">${esc(d.aviso)}</p>` : ''}
    <p class="credito">Cardápio feito pela <a href="https://megora.com.br">Megora</a></p>
  </footer>

  <dialog class="visor" id="visor" aria-labelledby="visor-titulo">
    <div class="visor-topo">
      <h2 id="visor-titulo"></h2>
      <button type="button" class="fechar" id="visor-fechar" aria-label="Fechar">
        <svg aria-hidden="true"><use href="#i-fechar"/></svg>
      </button>
    </div>
    <div class="palco" id="palco"></div>
    <p class="estado" id="visor-estado" role="status"></p>
    <p class="medida" id="visor-medida"></p>
    <p class="dica" id="visor-dica" hidden></p>
  </dialog>
</body>
</html>
`;
}

const css = (d) => `/* Cores de ${d.nome}. Montado por scripts/montar.mjs a partir de lojas/${d.loja}.json. */
:root {
  --fundo: ${d.cores.fundo};
  --cartao: ${d.cores.cartao};
  --texto: ${d.cores.texto};
  --suave: ${d.cores.suave};
  --destaque: ${d.cores.destaque};
}
`;

// Devolve { caminho relativo à raiz: conteúdo } de todas as lojas (ou só das pedidas).
export function montar(somente = []) {
  const saida = {};
  const problemas = [];
  for (const arquivo of readdirSync(pastaLojas).filter((a) => a.endsWith('.json')).sort()) {
    let dados;
    try {
      dados = JSON.parse(readFileSync(join(pastaLojas, arquivo), 'utf8'));
    } catch (e) {
      problemas.push(`${arquivo}: não é um JSON válido (${e.message})`);
      continue;
    }
    if (somente.length && !somente.includes(dados.loja)) continue;
    const p = conferirDados(dados, arquivo);
    problemas.push(...p);
    if (p.length) continue;
    saida[`public/cardapio/${dados.loja}/index.html`] = pagina(dados);
    saida[`public/cardapio/${dados.loja}/loja.css`] = css(dados);
  }
  return { saida, problemas };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { saida, problemas } = montar(process.argv.slice(2));
  if (problemas.length) {
    console.error('Não montei, arrume antes:\n- ' + problemas.join('\n- '));
    process.exit(1);
  }
  for (const [caminho, conteudo] of Object.entries(saida)) {
    mkdirSync(join(raiz, caminho, '..'), { recursive: true });
    writeFileSync(join(raiz, caminho), conteudo);
    console.log(`Montado ${caminho}`);
  }
}
