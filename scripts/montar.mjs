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
// Tema da loja: "cores" é o tema que abre; "coresClaras" ou "coresEscuras" é o outro, no botão do topo.
const temas = (d) => {
  if (d.coresClaras) return { padrao: 'escuro', outro: 'claro', cores: d.coresClaras };
  if (d.coresEscuras) return { padrao: 'claro', outro: 'escuro', cores: d.coresEscuras };
  return null;
};
// Dias da semana do "folga" no funcionamento, na ordem do getDay() do JavaScript (domingo é 0).
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

// WhatsApp da Megora (o mesmo do megora.com.br), para a chamada do rodapé de todo cardápio.
const WHATS_MEGORA = '5583991215777';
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
    for (const outro of ['coresClaras', 'coresEscuras']) {
      if (dados[outro] && !/^#[0-9a-fA-F]{6}$/.test(dados[outro][cor] ?? '')) problema(`${outro}.${cor} precisa ser uma cor como #f3a73b`);
    }
  }
  if (dados.coresClaras && dados.coresEscuras) problema('use só "coresClaras" (loja escura) ou só "coresEscuras" (loja clara), não os dois');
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
      // Item de demonstração (ex.: um objeto escaneado para mostrar o 3D): sem preço.
      if (item.demonstracao) {
        if (item.preco !== undefined) problema(`${quem}: item de demonstração não tem "preco"`);
        if (!item.modelo) problema(`${quem}: item de demonstração precisa de "modelo" (é para mostrar o 3D)`);
      } else if (typeof item.preco !== 'number' || !(item.preco > 0)) problema(`${quem}: "preco" precisa ser um número, como 29.9`);
      for (const campo of ['foto', 'modelo', 'usdz']) {
        if (item[campo] && !existsSync(join(pastaLoja, item[campo]))) problema(`${quem}: ${campo} "${item[campo]}" não existe em public/cardapio/${dados.loja}/`);
      }
      if (item.foto && !/^fotos\/[a-z0-9-]+\.(webp|jpg|png)$/.test(item.foto)) problema(`${quem}: a foto fica em fotos/ (webp, jpg ou png)`);
      if (item.modelo && !/^3d\/[a-z0-9-]+\.glb$/.test(item.modelo)) problema(`${quem}: o modelo fica em 3d/ e termina em .glb`);
      if (item.usdz && !/^3d\/[a-z0-9-]+\.usdz$/.test(item.usdz)) problema(`${quem}: o USDZ fica em 3d/ e termina em .usdz`);
      if (item.usdz && !item.modelo) problema(`${quem}: tem USDZ mas não tem o modelo .glb`);
      if (item.modelo && !item.medida) problema(`${quem}: lanche em 3D precisa de "medida" (o tamanho real, mostrado ao cliente)`);
      if (item.aPartir !== undefined && item.aPartir !== true) problema(`${quem}: "aPartir" é true (preço que muda com as escolhas) ou fica de fora`);
      if (item.precoDe !== undefined && !(typeof item.precoDe === 'number' && item.precoDe > item.preco))
        problema(`${quem}: "precoDe" (o preço antigo, riscado) precisa ser um número maior que "preco"`);
    }
  }
  const ids2 = new Set((dados.categorias ?? []).flatMap((c) => (c.itens ?? []).map((i) => i.id)));
  for (const id of dados.destaques ?? []) {
    if (!ids2.has(id)) problema(`destaques: o item "${id}" não existe`);
    const it = (dados.categorias ?? []).flatMap((c) => c.itens ?? []).find((i) => i.id === id);
    if (it && !it.foto) problema(`destaques: o item "${id}" precisa de foto`);
    const cat = (dados.categorias ?? []).find((c) => (c.itens ?? []).some((i) => i.id === id));
    if (cat?.estilo === 'compacto') problema(`destaques: o item "${id}" está numa categoria compacta (sem detalhe); tire o "estilo" dela ou escolha outro item`);
  }
  if (dados.favorito && !(dados.destaques ?? []).includes(dados.favorito)) problema('"favorito" precisa ser um dos "destaques"');
  if (dados.capa && !/^fotos\/[a-z0-9-]+\.(webp|jpg|png)$/.test(dados.capa)) problema('a "capa" fica em fotos/ (webp, jpg ou png)');
  else if (dados.capa && !existsSync(join(pastaLoja, dados.capa))) problema(`capa "${dados.capa}" não existe em public/cardapio/${dados.loja}/`);
  if (dados.compartilhar && !/^fotos\/[a-z0-9-]+\.(jpg|png)$/.test(dados.compartilhar))
    problema('a imagem de "compartilhar" fica em fotos/ (jpg ou png: o WhatsApp não mostra webp na prévia)');
  else if (dados.compartilhar && !existsSync(join(pastaLoja, dados.compartilhar)))
    problema(`"compartilhar" "${dados.compartilhar}" não existe: rode node scripts/compartilhar.mjs ${dados.loja}`);
  if (dados.whatsapp && !/^55\d{10,11}$/.test(dados.whatsapp)) problema('"whatsapp" é só números, com 55 e o DDD, como 5583999990000');
  if (dados.pedidoMinimo !== undefined && !(typeof dados.pedidoMinimo === 'number' && dados.pedidoMinimo >= 0))
    problema('"pedidoMinimo" é um número (0 para sem pedido mínimo)');
  const f = dados.funcionamento;
  if (f && !(/^\d\d:\d\d$/.test(f.abre ?? '') && /^\d\d:\d\d$/.test(f.fecha ?? ''))) problema('funcionamento precisa de "abre" e "fecha" no formato 18:00');
  if (f?.folga && !(Array.isArray(f.folga) && f.folga.every((d) => DIAS.includes(d))))
    problema(`"folga" no funcionamento é a lista dos dias fechados, com ${DIAS.join(', ')}`);
  if (dados.instagram && !/^[A-Za-z0-9._]+$/.test(dados.instagram)) problema('"instagram" é só o nome do perfil, sem @');
  if (dados.fonte && !/^fontes\/[a-z0-9-]+\.woff2$/.test(dados.fonte)) problema('a "fonte" fica em fontes/ e termina em .woff2');
  else if (dados.fonte && !existsSync(join(pastaLoja, dados.fonte))) problema(`fonte "${dados.fonte}" não existe em public/cardapio/${dados.loja}/`);
  for (const cat of dados.categorias ?? []) {
    if (cat.estilo && cat.estilo !== 'compacto') problema(`categoria "${cat.nome}": "estilo" só pode ser "compacto"`);
  }
  return p;
}

function pagina(d) {
  const t = temas(d);
  const base = `/cardapio/${d.loja}`;
  const todosItens = d.categorias.flatMap((c) => c.itens);
  const porId = Object.fromEntries(todosItens.map((i) => [i.id, i]));
  const desconto = (i) => (i.precoDe ? Math.round((1 - i.preco / i.precoDe) * 100) : 0);
  const icones = `
  <svg class="icones" aria-hidden="true" focusable="false">
    <symbol id="i-mesa" viewBox="0 0 24 24"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/></symbol>
    <symbol id="i-fechar" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>
    <symbol id="i-relogio" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
    <symbol id="i-local" viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></symbol>
    <symbol id="i-insta" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.2 6.8h.01"/></symbol>
    <symbol id="i-sol" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></symbol>
    <symbol id="i-lua" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></symbol>
    <symbol id="i-lupa" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></symbol>
    <symbol id="i-whats" viewBox="0 0 24 24"><path d="M4 20l1.2-3.8A8 8 0 1 1 8 19z"/><path d="M9 8.5c0 3 2.5 6 6 6.5l1.2-1.4-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></symbol>
    <symbol id="i-fogo" viewBox="0 0 24 24"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.4 1.2-3.8 2.3-4.9.3 1.6 1.1 2.6 2.2 3C11 8.6 11 5.6 12 3z"/></symbol>
  </svg>`;

  // Selos do item: o da loja ("Mais pedido", "Picante"…) e o desconto, quando tem preço riscado.
  const selos = (i) => {
    const s = [];
    if (desconto(i)) s.push(`<span class="selo selo-promo">-${desconto(i)}%</span>`);
    if (i.selo) s.push(`<span class="selo">${esc(i.selo)}</span>`);
    return s.join('');
  };
  const preco = (i) =>
    i.demonstracao
      ? '<span class="preco-demo">Demonstração do 3D</span>'
      : `${i.aPartir ? '<span class="preco-a-partir">a partir de </span>' : ''}${i.precoDe ? `<s class="preco-de"><span class="so-leitor">de </span>${reais(i.precoDe)}</s> <span class="so-leitor">por </span>` : ''}${reais(i.preco)}`;
  const botao3d = (i, classe = 'ver-3d') =>
    `<button type="button" class="${classe}" data-modelo="${base}/${i.modelo}"${i.usdz ? ` data-ios="${base}/${i.usdz}"` : ''}${
      i.foto ? ` data-poster="${base}/${i.foto}"` : ''
    } data-nome="${esc(i.nome)}" data-medida="${esc(i.medida)}"><svg aria-hidden="true"><use href="#i-mesa"/></svg> Ver na mesa</button>`;

  const item = (i) => {
    const foto = i.foto
      ? `
          <div class="moldura">
            <img class="foto" src="${base}/${i.foto}" alt="" width="360" height="360" loading="lazy" decoding="async">${
              i.modelo ? '\n            <span class="selo-3d" aria-hidden="true">3D</span>' : ''
            }
          </div>`
      : '';
    return `
        <li class="item${i.foto ? '' : ' sem-foto'}${i.modelo ? ' tem-3d' : ''}" id="${i.id}">${foto}
          <div class="info">${selos(i) ? `\n            <p class="selos">${selos(i)}</p>` : ''}
            <h3><button type="button" class="abrir" aria-haspopup="dialog">${esc(i.nome)}</button></h3>${
              i.descricao ? `\n            <p class="descricao">${esc(i.descricao)}</p>` : ''
            }
            <div class="rodape-item">
              <p class="preco">${preco(i)}</p>${i.modelo ? `\n              ${botao3d(i)}` : ''}
            </div>
          </div>
        </li>`;
  };

  const compacto = (i) => `
        <li class="linha" id="${i.id}">
          <span class="linha-nome">${esc(i.nome)}${i.descricao ? ` <small>${esc(i.descricao)}</small>` : ''}</span>
          <span class="linha-preco">${preco(i)}</span>
        </li>`;

  const destaques = (d.destaques ?? []).map((id) => porId[id]);
  const secaoDestaques = destaques.length
    ? `
    <section class="destaques" aria-labelledby="destaques-titulo">
      <h2 id="destaques-titulo" class="titulo-secao"><svg aria-hidden="true"><use href="#i-fogo"/></svg> ${esc(d.destaquesTitulo ?? 'Destaques')}</h2>
      <ul class="carrossel">${destaques
        .map(
          (i) => `
        <li>
          <button type="button" class="cartaz" data-item="${i.id}" aria-haspopup="dialog">
            <img src="${base}/${i.foto}" alt="" width="360" height="360" loading="lazy" decoding="async">
            ${
              i.id === d.favorito
                ? '<span class="selo-favorito"><svg aria-hidden="true"><use href="#i-fogo"/></svg> O favorito!</span>\n            '
                : ''
            }<span class="cartaz-texto">${selos(i) ? `\n              <span class="selos">${selos(i)}</span>` : ''}
              <span class="cartaz-nome">${esc(i.nome)}</span>
              <span class="cartaz-preco">${preco(i)}</span>
            </span>${i.modelo ? '\n            <span class="selo-3d" aria-hidden="true">3D</span>' : ''}
          </button>
        </li>`,
        )
        .join('')}
      </ul>
    </section>`
    : '';

  // Chamada para a realidade aumentada: o primeiro lanche com 3D.
  const com3d = todosItens.find((i) => i.modelo);
  const chamadaRA = com3d
    ? `
    <aside class="chamada-ra">
      <div class="chamada-ra-texto">
        <p class="chamada-ra-titulo">Veja o ${esc(com3d.nome)} na sua mesa</p>
        <p>Em tamanho real, pela câmera do celular. Sem baixar nada.</p>
      </div>
      ${botao3d(com3d, 'ver-3d ver-3d-grande')}
    </aside>`
    : '';

  const nav = d.categorias.map((c) => `<a href="#${ancora(c.nome)}">${esc(c.nome)}</a>`).join('\n      ');
  const secoes = d.categorias
    .map((c) => {
      const comp = c.estilo === 'compacto';
      return `
    <section class="categoria${comp ? ' compacta' : ''}" id="${ancora(c.nome)}" aria-labelledby="${ancora(c.nome)}-titulo">
      <h2 id="${ancora(c.nome)}-titulo" class="titulo-secao">${esc(c.nome)}</h2>${
        c.descricao ? `\n      <p class="categoria-descricao">${esc(c.descricao)}</p>` : ''
      }
      <ul class="${comp ? 'linhas' : 'itens'}">${c.itens.map(comp ? compacto : item).join('')}
      </ul>
    </section>`;
    })
    .join('\n');

  const f = d.funcionamento;
  const insta = d.instagram
    ? `<a class="insta" href="https://www.instagram.com/${esc(d.instagram)}/" rel="noopener"><svg aria-hidden="true"><use href="#i-insta"/></svg> @${esc(d.instagram)}</a>`
    : '';

  return `<!doctype html>
<!-- Página montada por scripts/montar.mjs a partir de lojas/${d.loja}.json. Não edite aqui: edite o arquivo de dados e rode npm run montar. -->
<html lang="pt-BR"${t ? ` data-tema="${t.padrao}"` : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="${d.cores.fundo}"${
    t ? ` data-${t.padrao}="${d.cores.fundo}" data-${t.outro}="${t.cores.fundo}"` : ''
  }>
  <title>${esc(d.nome)} | Cardápio</title>
  <meta name="description" content="${esc(`Cardápio de ${d.nome}${d.cidade ? `, ${d.cidade}` : ''}.`)}">
  <link rel="canonical" href="https://megora.com.br${base}">${
    d.compartilhar
      ? `
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Megora">
  <meta property="og:title" content="${esc(`${d.nome} | Cardápio`)}">
  <meta property="og:description" content="${esc(`Cardápio de ${d.nome}${d.cidade ? `, ${d.cidade}` : ''}. Veja os lanches em 3D na sua mesa.`)}">
  <meta property="og:url" content="https://megora.com.br${base}">
  <meta property="og:image" content="https://megora.com.br${base}/${d.compartilhar}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">`
      : ''
  }${d.indexar === false ? '\n  <meta name="robots" content="noindex">' : ''}${
    d.fonte ? `\n  <link rel="preload" href="${base}/${d.fonte}" as="font" type="font/woff2" crossorigin>` : ''
  }
  <link rel="stylesheet" href="/cardapio/cardapio.css">${
    t ? '\n  <script src="/cardapio/tema.js"></script>' : ''
  }
  <link rel="stylesheet" href="${base}/loja.css">
  <script src="/cardapio/cardapio.js" defer></script>
</head>
<body class="loja-${d.loja}${d.whatsapp ? ' com-whats' : ''}">${icones}${
    d.capa
      ? `\n  <div class="capa"><img src="${base}/${d.capa}" alt="" width="1440" height="360" fetchpriority="high"></div>`
      : ''
  }
  <header class="topo${d.logo ? ' com-logo' : ''}${d.capa ? ' com-capa' : ''}">${
    t
      ? `\n    <button type="button" class="trocar-tema" id="trocar-tema">
      <svg class="tema-lua" aria-hidden="true"><use href="#i-lua"/></svg><svg class="tema-sol" aria-hidden="true"><use href="#i-sol"/></svg>
      <span class="so-leitor">Usar tema ${t.outro}</span>
    </button>`
      : ''
  }${
    d.logo ? `\n    <img class="logo" src="${base}/${d.logo}" alt="" width="320" height="320">` : ''
  }
    <h1>${esc(d.nome)}</h1>
    <div class="cartao-loja">${f ? `\n      <p class="status" id="status" data-abre="${esc(f.abre)}" data-fecha="${esc(f.fecha)}"${f.folga?.length ? ` data-folga="${f.folga.map((d) => DIAS.indexOf(d)).join(' ')}"` : ''} hidden></p>` : ''}
      <ul class="dados">${d.cidade ? `\n        <li><svg aria-hidden="true"><use href="#i-local"/></svg> ${esc(d.cidade)}</li>` : ''}${
        d.horario ? `\n        <li><svg aria-hidden="true"><use href="#i-relogio"/></svg> ${esc(d.horario)}</li>` : ''
      }
      </ul>${
        d.entrega || d.pedidoMinimo !== undefined
          ? `\n      <dl class="loja-info">${d.entrega ? `\n        <div><dt>Entrega</dt><dd>${esc(d.entrega)}</dd></div>` : ''}${
              d.pedidoMinimo !== undefined
                ? `\n        <div><dt>Pedido mínimo</dt><dd>${d.pedidoMinimo ? reais(d.pedidoMinimo) : 'Sem pedido mínimo'}</dd></div>`
                : ''
            }
      </dl>`
          : ''
      }
    </div>${
      d.chamada ? `\n    <p class="chamada">${esc(d.chamada)}</p>` : ''
    }${
      todosItens.length >= 15
        ? `
    <div class="busca" role="search">
      <svg aria-hidden="true"><use href="#i-lupa"/></svg>
      <label class="so-leitor" for="busca">Buscar no cardápio</label>
      <input type="search" id="busca" placeholder="Buscar no cardápio" autocomplete="off" enterkeyhint="search">
      <button type="button" class="busca-limpar" id="busca-limpar" aria-label="Limpar a busca" hidden><svg aria-hidden="true"><use href="#i-fechar"/></svg></button>
    </div>`
        : ''
    }
  </header>

  <nav class="atalhos" aria-label="Categorias">
    <div class="atalhos-trilho">
      ${nav}
    </div>
  </nav>

  <main>${chamadaRA}${secaoDestaques}${secoes}${
    todosItens.length >= 15 ? `\n    <p class="busca-vazia" id="busca-vazia" role="status"></p>` : ''
  }
  </main>

  <footer class="rodape">${d.aviso ? `\n    <p class="aviso">${esc(d.aviso)}</p>` : ''}${insta ? `\n    <p>${insta}</p>` : ''}
    <aside class="megora-ra">
      <p class="megora-ra-titulo"><svg aria-hidden="true"><use href="#i-mesa"/></svg> Quer o seu cardápio em realidade aumentada?</p>
      <p>Seus lanches em 3D, na mesa do cliente, pela câmera do celular.</p>
      <a class="megora-ra-botao" href="https://wa.me/${WHATS_MEGORA}?text=${encodeURIComponent(
        `Olá! Vi o cardápio da ${d.nome} e quero um cardápio em realidade aumentada.`,
      )}" rel="noopener"><svg aria-hidden="true"><use href="#i-whats"/></svg> Peça o seu à Megora</a>
    </aside>
    <p class="credito">Cardápio feito pela <a href="https://megora.com.br">Megora</a></p>
  </footer>${
    d.whatsapp
      ? `\n\n  <a class="whats-fixo" href="https://wa.me/${d.whatsapp}?text=${encodeURIComponent('Olá! Vim pelo cardápio digital.')}" rel="noopener"><svg aria-hidden="true"><use href="#i-whats"/></svg> Tirar dúvidas no WhatsApp</a>`
      : ''
  }

  <dialog class="detalhe" id="detalhe" aria-labelledby="detalhe-nome">
    <button type="button" class="fechar" id="detalhe-fechar" aria-label="Fechar">
      <svg aria-hidden="true"><use href="#i-fechar"/></svg>
    </button>
    <img class="detalhe-foto" id="detalhe-foto" alt="" width="360" height="360" hidden>
    <div class="detalhe-corpo">
      <p class="selos" id="detalhe-selos"></p>
      <h2 id="detalhe-nome"></h2>
      <p class="detalhe-descricao" id="detalhe-descricao"></p>
      <p class="detalhe-base" id="detalhe-base"></p>
      <div class="rodape-item">
        <p class="preco" id="detalhe-preco"></p>
        <div id="detalhe-acao"></div>
      </div>
      ${d.aviso ? `<p class="detalhe-aviso">${esc(d.aviso)}</p>` : ''}
    </div>
  </dialog>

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

// Cores da loja, mais o estilo próprio dela (lojas/<loja>.css), se tiver.
const css = (d) => {
  const t = temas(d);
  const extra = join(pastaLojas, `${d.loja}.css`);
  return `/* Cores de ${d.nome}. Montado por scripts/montar.mjs a partir de lojas/${d.loja}.json${
    existsSync(extra) ? ` e lojas/${d.loja}.css` : ''
  }. */
:root {
  --fundo: ${d.cores.fundo};
  --cartao: ${d.cores.cartao};
  --texto: ${d.cores.texto};
  --suave: ${d.cores.suave};
  --destaque: ${d.cores.destaque};
}${
    t
      ? `
:root {
  color-scheme: ${t.padrao === 'escuro' ? 'dark' : 'light'};
}
/* Tema ${t.outro}, quando o cliente toca no botão do topo */
:root[data-tema='${t.outro}'] {
  color-scheme: ${t.outro === 'escuro' ? 'dark' : 'light'};
  --fundo: ${t.cores.fundo};
  --cartao: ${t.cores.cartao};
  --texto: ${t.cores.texto};
  --suave: ${t.cores.suave};
  --destaque: ${t.cores.destaque};
}`
      : ''
  }
${existsSync(extra) ? '\n' + readFileSync(extra, 'utf8') : ''}`;
};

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
