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
  };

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

  async function abrir(botao) {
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
      // Android: Chrome (WebXR) ou Scene Viewer do Google. iPhone: AR Quick Look da Apple.
      'ar-modes': 'webxr scene-viewer quick-look',
      // Tamanho real travado: o cliente não consegue aumentar o lanche.
      'ar-scale': 'fixed',
      'ar-placement': 'floor',
      'camera-controls': '',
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
    });
    mv.addEventListener('error', () => {
      estado.textContent = textos.erro;
    });
    mv.addEventListener('ar-status', (e) => {
      if (e.detail.status === 'failed') mostrarDica(dentroDeApp ? textos.abrirNavegador : textos.falhou);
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
  if (location.hash === '#model-viewer-no-ar-fallback') history.replaceState(null, '', location.pathname);
})();
