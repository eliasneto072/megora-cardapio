// Cardápio da Megora: abre o lanche em 3D quando o cliente toca em "Ver na mesa".
// O model-viewer (Google) só é baixado nesse toque, para o cardápio abrir rápido no 4G.
// Tudo vem da própria Megora: o decodificador Draco fica em /cardapio/vendor/draco/.
(() => {
  'use strict';

  const visor = document.getElementById('visor');
  if (!visor) return;
  const palco = document.getElementById('palco');
  const titulo = document.getElementById('visor-titulo');
  const estado = document.getElementById('visor-estado');
  const medida = document.getElementById('visor-medida');
  const dica = document.getElementById('visor-dica');

  const ua = navigator.userAgent;
  // Navegador de dentro do Instagram, Facebook, WhatsApp, TikTok e afins: a câmera em realidade
  // aumentada costuma não abrir aí.
  const dentroDeApp = /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|TikTok|musical_ly|Line\/|; wv\)/i.test(ua);
  const celular = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

  const textos = {
    carregando: 'Carregando o lanche em 3D…',
    erro: 'Não deu para carregar o 3D. Confira a internet e tente de novo.',
    girar: 'Arraste com o dedo para girar o lanche.',
    abrirNavegador:
      'Para ver o lanche na sua mesa, abra esta página no navegador: toque nos três pontinhos no canto da tela e escolha "Abrir no navegador" (ou "Abrir no Chrome" / "Abrir no Safari").',
    semRA: 'Este celular não tem a câmera de realidade aumentada, mas você pode girar o lanche com o dedo para ver todos os lados.',
    computador: 'No computador o lanche aparece só na tela. Abra o cardápio pelo celular para ver na mesa.',
    falhou: 'A câmera não abriu neste celular. Você ainda pode girar o lanche com o dedo.',
    deNovo: 'Toque em "Ver na mesa" de novo para abrir a câmera.',
  };

  // Alguns Android não abrem o Scene Viewer (o app Google falta, está desativado ou velho): o
  // celular mostra uma página branca e volta ao cardápio. Isso fica guardado no aparelho, e daí
  // em diante o "Ver na mesa" vai direto pelo WebXR do Chrome.
  const FALHA_SV = '#model-viewer-no-ar-fallback';
  const SEM_SV = 'cardapio-sem-scene-viewer';
  const REABRIR = 'cardapio-reabrir';
  const guardar = (onde, chave, valor) => {
    try {
      valor == null ? onde.removeItem(chave) : onde.setItem(chave, valor);
    } catch {}
  };
  const ler = (onde, chave) => {
    try {
      return onde.getItem(chave);
    } catch {
      return null;
    }
  };
  // O WebXR vem primeiro: em celular onde ele funciona (o Chrome confere antes), abre a câmera
  // direto; se não, o model-viewer passa para o Scene Viewer.
  const modosAR = () => (ler(localStorage, SEM_SV) ? 'webxr quick-look' : 'webxr scene-viewer quick-look');

  let carregarVisualizador;
  function visualizador() {
    if (!carregarVisualizador) {
      self.ModelViewerElement = Object.assign(self.ModelViewerElement || {}, {
        dracoDecoderLocation: '/cardapio/vendor/draco/',
      });
      carregarVisualizador = import('/cardapio/vendor/model-viewer.min.js')
        .then(() => customElements.whenDefined('model-viewer'))
        .catch((e) => {
          carregarVisualizador = null;
          throw e;
        });
    }
    return carregarVisualizador;
  }

  function mostrarDica(texto) {
    dica.textContent = texto;
    dica.hidden = !texto;
  }

  async function abrir(botao, depoisDaFalha = false) {
    const d = botao.dataset;
    titulo.textContent = d.nome;
    medida.textContent = d.medida ? `Tamanho real: ${d.medida}.` : '';
    estado.textContent = textos.carregando;
    mostrarDica('');
    palco.replaceChildren();
    visor.showModal();

    try {
      await visualizador();
    } catch {
      estado.textContent = textos.erro;
      return;
    }
    if (!visor.open) return;

    const mv = document.createElement('model-viewer');
    const atributos = {
      src: d.modelo,
      alt: `${d.nome} em 3D`,
      ar: '',
      // Android: primeiro a RA do próprio Chrome (WebXR); se o celular não tiver, o Scene Viewer
      // do app Google. No Galaxy A16 o app Google não abre o 3D e o WebXR abre. iPhone: AR Quick Look.
      'ar-modes': modosAR(),
      // Tamanho real travado: o cliente não consegue aumentar o lanche.
      'ar-scale': 'fixed',
      'ar-placement': 'floor',
      'camera-controls': '',
      // Sem olhar por baixo: o scan não tem o fundo do pão (ele estava no prato).
      'max-camera-orbit': 'auto 95deg auto',
      'auto-rotate': '',
      'touch-action': 'pan-y',
      'shadow-intensity': '1',
      'interaction-prompt': 'none',
      exposure: '1',
    };
    // iPhone: se o arquivo gerado na hora ficar ruim, a loja entrega o USDZ exportado do KIRI.
    if (d.ios) atributos['ios-src'] = d.ios;
    if (d.poster) atributos.poster = d.poster;
    for (const [nome, valor] of Object.entries(atributos)) mv.setAttribute(nome, valor);

    const botaoAR = document.createElement('button');
    botaoAR.type = 'button';
    botaoAR.slot = 'ar-button';
    botaoAR.className = 'botao-ar';
    botaoAR.innerHTML = '<svg aria-hidden="true"><use href="#i-mesa"/></svg> Ver na mesa';
    mv.append(botaoAR);
    // Se o Scene Viewer falhar e o navegador recarregar o cardápio, este lanche abre de novo.
    botaoAR.addEventListener('click', () => guardar(sessionStorage, REABRIR, d.nome));

    let pronto = false;
    mv.addEventListener('progress', (e) => {
      const p = Math.round(e.detail.totalProgress * 100);
      if (!pronto && p < 100) estado.textContent = `${textos.carregando} ${p}%`;
    });
    mv.addEventListener('load', () => {
      pronto = true;
      estado.textContent = textos.girar;
      if (dentroDeApp) mostrarDica(textos.abrirNavegador);
      else if (!mv.canActivateAR) mostrarDica(celular ? textos.semRA : textos.computador);
      else if (depoisDaFalha) mostrarDica(textos.deNovo);
    });
    mv.addEventListener('error', () => {
      estado.textContent = textos.erro;
    });
    mv.addEventListener('ar-status', (e) => {
      if (e.detail.status !== 'failed') return;
      // Falhou o Scene Viewer sem recarregar a página: o próximo toque já vai pelo WebXR.
      if (ler(localStorage, SEM_SV) && mv.getAttribute('ar-modes') !== modosAR()) {
        mv.setAttribute('ar-modes', modosAR());
        mostrarDica(textos.deNovo);
      } else mostrarDica(dentroDeApp ? textos.abrirNavegador : textos.falhou);
    });

    palco.append(mv);
  }

  document.addEventListener('click', (e) => {
    const botao = e.target.closest('.ver-3d');
    if (botao) abrir(botao);
  });
  document.getElementById('visor-fechar').addEventListener('click', () => visor.close());
  // Toque fora da caixa fecha.
  visor.addEventListener('click', (e) => {
    if (e.target === visor) visor.close();
  });
  // Ao fechar, tira o 3D da página (libera memória em celular simples).
  visor.addEventListener('close', () => palco.replaceChildren());

  // Quem volta do Scene Viewer sem conseguir abrir chega com este final no endereço.
  addEventListener('hashchange', () => {
    if (location.hash === FALHA_SV) guardar(localStorage, SEM_SV, '1');
  });
  const reabrir = ler(sessionStorage, REABRIR);
  guardar(sessionStorage, REABRIR, null);
  if (location.hash === FALHA_SV) {
    guardar(localStorage, SEM_SV, '1');
    history.replaceState(null, '', location.pathname);
    const botao = reabrir && [...document.querySelectorAll('.ver-3d')].find((b) => b.dataset.nome === reabrir);
    if (botao) abrir(botao, true);
  }
})();

// Detalhe do lanche, categoria ativa na barra e "Aberto agora".
(() => {
  'use strict';

  // Detalhe: toque no lanche (ou num cartaz dos mais pedidos) abre a foto grande e a descrição inteira.
  const detalhe = document.getElementById('detalhe');
  if (detalhe) {
    const foto = document.getElementById('detalhe-foto');
    const selos = document.getElementById('detalhe-selos');
    const nome = document.getElementById('detalhe-nome');
    const descricao = document.getElementById('detalhe-descricao');
    const preco = document.getElementById('detalhe-preco');
    const baseEl = document.getElementById('detalhe-base');
    const acao = document.getElementById('detalhe-acao');

    const abrirDetalhe = (li) => {
      const img = li.querySelector('.foto');
      foto.hidden = !img;
      if (img) foto.src = img.src;
      const s = li.querySelector('.selos');
      selos.replaceChildren(...(s ? [...s.children].map((n) => n.cloneNode(true)) : []));
      selos.hidden = !s;
      nome.textContent = li.querySelector('h3').textContent;
      const d = li.querySelector('.descricao');
      descricao.textContent = d ? d.textContent : '';
      descricao.hidden = !d;
      // O que vale para a categoria toda (pão, peso da carne) também aparece no detalhe.
      const base = li.closest('.categoria')?.querySelector('.categoria-descricao');
      baseEl.textContent = base ? base.textContent : '';
      baseEl.hidden = !base;
      preco.innerHTML = li.querySelector('.preco').innerHTML;
      const b = li.querySelector('.ver-3d');
      acao.replaceChildren(...(b ? [b.cloneNode(true)] : []));
      detalhe.showModal();
      detalhe.scrollTop = 0;
    };

    document.addEventListener('click', (e) => {
      if (e.target.closest('.ver-3d')) return;
      const abrir = e.target.closest('.abrir');
      if (abrir) return abrirDetalhe(abrir.closest('.item'));
      const cartaz = e.target.closest('.cartaz');
      if (cartaz) {
        const li = document.getElementById(cartaz.dataset.item);
        if (li) abrirDetalhe(li);
      }
    });
    document.getElementById('detalhe-fechar').addEventListener('click', () => detalhe.close());
    detalhe.addEventListener('click', (e) => {
      if (e.target === detalhe) detalhe.close();
    });
  }

  // Barra de categorias: marca a categoria que está na tela e rola o botão dela para aparecer.
  const links = [...document.querySelectorAll('.atalhos a')];
  const secoes = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  if (secoes.length) {
    let atual;
    const marcar = (id) => {
      if (id === atual) return;
      atual = id;
      for (const a of links) {
        const ativo = a.hash === `#${id}`;
        a.setAttribute('aria-current', String(ativo));
        if (ativo) {
          const trilho = a.parentElement;
          trilho.scrollTo({ left: a.offsetLeft - trilho.clientWidth / 2 + a.clientWidth / 2, behavior: 'smooth' });
        }
      }
    };
    // A categoria ativa é a última cujo título já passou da barra.
    let pedido = false;
    const conferir = () => {
      pedido = false;
      const limite = (document.querySelector('.atalhos')?.offsetHeight ?? 60) + 40;
      let ativa = null;
      for (const s of secoes) if (!s.hidden && s.getBoundingClientRect().top <= limite) ativa = s;
      if (ativa) marcar(ativa.id);
      else if (atual) {
        atual = null;
        for (const a of links) a.setAttribute('aria-current', 'false');
      }
    };
    addEventListener(
      'scroll',
      () => {
        if (!pedido) {
          pedido = true;
          requestAnimationFrame(conferir);
        }
      },
      { passive: true },
    );
    conferir();
  }

  // "Aberto agora": pelo relógio do celular, com o horário da loja.
  const status = document.getElementById('status');
  if (status) {
    const min = (h) => {
      const [a, b] = h.split(':').map(Number);
      return a * 60 + b;
    };
    const abre = min(status.dataset.abre);
    const fecha = min(status.dataset.fecha);
    const agora = new Date();
    const m = agora.getHours() * 60 + agora.getMinutes();
    // Dias de folga da loja (0 é domingo). Depois da meia-noite, o expediente ainda é o do dia anterior.
    const folga = (status.dataset.folga ?? '').split(' ').filter(Boolean).map(Number);
    const hoje = agora.getDay();
    const deFolga = (dia) => folga.includes(((dia % 7) + 7) % 7);
    const madrugada = fecha <= abre && m < fecha;
    const diaDoTurno = madrugada ? hoje - 1 : hoje;
    // Fecha depois da meia-noite (ex.: 18:00 às 01:00)
    const noHorario = fecha > abre ? m >= abre && m < fecha : m >= abre || m < fecha;
    const aberto = noHorario && !deFolga(diaDoTurno);
    const hora = (t) => t.replace(/:00$/, 'h').replace(':', 'h');
    // Próximo dia em que abre: hoje (se ainda não abriu e não é folga), amanhã ou o dia da semana.
    const nomes = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    let espera = m < abre && !deFolga(hoje) ? 0 : 1;
    while (espera < 7 && deFolga(hoje + espera)) espera++;
    const quando = espera === 0 ? 'hoje' : espera === 1 ? 'amanhã' : nomes[(hoje + espera) % 7];
    status.textContent = aberto ? `Aberto agora · até ${hora(status.dataset.fecha)}` : `Fechado agora · abre ${quando} às ${hora(status.dataset.abre)}`;
    status.classList.toggle('fechado', !aberto);
    status.hidden = false;
  }
})();

// Botão de tema claro / escuro (só nas lojas com os dois temas). A escolha fica guardada no celular.
(() => {
  'use strict';
  const botao = document.getElementById('trocar-tema');
  if (!botao) return;
  const raiz = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  const rotulo = botao.querySelector('.so-leitor');
  const aplicar = (tema) => {
    raiz.dataset.tema = tema;
    rotulo.textContent = tema === 'escuro' ? 'Usar tema claro' : 'Usar tema escuro';
    if (meta?.dataset[tema]) meta.content = meta.dataset[tema];
  };
  aplicar(raiz.dataset.tema === 'escuro' ? 'escuro' : 'claro');
  botao.addEventListener('click', () => {
    const tema = raiz.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    aplicar(tema);
    try {
      localStorage.setItem('cardapio-tema', tema);
    } catch {
      // Sem localStorage: troca só nesta visita.
    }
  });
})();

// Busca: filtra os lanches pelo nome e pela descrição, sem acento e sem diferença de maiúscula.
(() => {
  'use strict';
  const campo = document.getElementById('busca');
  if (!campo) return;
  const limpar = document.getElementById('busca-limpar');
  const vazio = document.getElementById('busca-vazia');
  const normal = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const itens = [...document.querySelectorAll('.categoria .item, .categoria .linha')].map((li) => ({ li, texto: normal(li.textContent) }));
  const secoes = [...document.querySelectorAll('.categoria')];
  const extras = [...document.querySelectorAll('.chamada-ra, .destaques')];

  const filtrar = () => {
    const termos = normal(campo.value).split(/\s+/).filter(Boolean);
    const buscando = termos.length > 0;
    document.body.classList.toggle('buscando', buscando);
    limpar.hidden = !buscando;
    for (const el of extras) el.hidden = buscando;
    let achados = 0;
    for (const { li, texto } of itens) {
      const ok = termos.every((t) => texto.includes(t));
      li.hidden = !ok;
      if (ok) achados++;
    }
    for (const s of secoes) s.hidden = buscando && !s.querySelector('.item:not([hidden]), .linha:not([hidden])');
    // Na barra de categorias ficam só as que têm resultado.
    for (const link of document.querySelectorAll('.atalhos a')) {
      link.hidden = document.getElementById(link.hash.slice(1))?.hidden ?? false;
    }
    dispatchEvent(new Event('scroll'));
    vazio.textContent = buscando && !achados ? `Nada encontrado para "${campo.value.trim()}".` : '';
  };

  campo.addEventListener('input', filtrar);
  // Ao começar a buscar, a lista sobe para logo abaixo do campo.
  campo.addEventListener('focus', () => {
    const topo = campo.getBoundingClientRect().top + scrollY - 12;
    if (scrollY < topo) scrollTo({ top: topo, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  limpar.addEventListener('click', () => {
    campo.value = '';
    filtrar();
    campo.focus();
  });
})();
