// Teste do "Ver na mesa": abre o mesmo balde de pipoca por cada caminho de RA, separado, e mostra
// o que o celular diz suportar. Quando o app Google não abre, o Android volta para esta página com
// ?falhou=... no endereço.
(() => {
  'use strict';
  const modelo = new URL('/cardapio/fireburguer/3d/balde-pipoca.glb', location.href).href;
  const aqui = location.origin + location.pathname;
  const info = document.getElementById('info');
  const linhas = [];
  const anotar = (texto) => {
    linhas.push(texto);
    info.textContent = linhas.join('\n');
  };

  function intent(modo, nome) {
    const q = new URLSearchParams({ file: modelo, mode: modo, title: 'Balde de pipoca', resizable: 'false' });
    const volta = `${aqui}?falhou=${nome}`;
    return (
      `intent://arvr.google.com/scene-viewer/1.2?${q}#Intent;scheme=https;` +
      'package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;' +
      `S.browser_fallback_url=${encodeURIComponent(volta)};end;`
    );
  }
  document.getElementById('sv-3d').href = intent('3d_only', 'teste1');
  document.getElementById('sv-ra').href = intent('ar_only', 'teste2');

  const falhou = new URLSearchParams(location.search).get('falhou');
  if (falhou) {
    anotar(`>>> O app Google NÃO abriu no ${falhou === 'teste1' ? 'teste 1' : 'teste 2'} (o celular voltou para cá).`);
    history.replaceState(null, '', aqui);
  }

  anotar(`Navegador: ${navigator.userAgent}`);
  let guardada = null;
  try {
    guardada = localStorage.getItem('cardapio-sem-scene-viewer');
  } catch {}
  anotar(`Falha do Scene Viewer guardada: ${guardada ? 'sim' : 'não'}`);
  if (!navigator.xr) anotar('RA do Chrome (WebXR): este navegador não tem');
  else
    navigator.xr
      .isSessionSupported('immersive-ar')
      .then((sim) => anotar(`RA do Chrome (WebXR): ${sim ? 'suporta' : 'não suporta (falta o Google Play Services para RA?)'}`))
      .catch((e) => anotar(`RA do Chrome (WebXR): erro ${e.name}`));

  document.getElementById('limpar').addEventListener('click', () => {
    try {
      localStorage.removeItem('cardapio-sem-scene-viewer');
    } catch {}
    anotar('Falha guardada apagada.');
  });

  // Teste 3: o model-viewer só com o WebXR.
  let mv;
  document.getElementById('webxr').addEventListener('click', async () => {
    if (mv) {
      mv.activateAR();
      return;
    }
    anotar('Teste 3: carregando o 3D…');
    self.ModelViewerElement = Object.assign(self.ModelViewerElement || {}, {
      dracoDecoderLocation: '/cardapio/vendor/draco/',
    });
    await import('/cardapio/vendor/model-viewer.min.js');
    await customElements.whenDefined('model-viewer');
    mv = document.createElement('model-viewer');
    for (const [k, v] of Object.entries({ src: modelo, ar: '', 'ar-modes': 'webxr', 'ar-scale': 'fixed', 'camera-controls': '', alt: 'Balde de pipoca' }))
      mv.setAttribute(k, v);
    mv.addEventListener('load', () => anotar(`Teste 3: 3D carregou. Pode abrir a câmera: ${mv.canActivateAR ? 'sim' : 'não'}. Toque no botão 3 de novo.`));
    mv.addEventListener('error', (e) => anotar(`Teste 3: erro ao carregar (${e.detail?.type})`));
    mv.addEventListener('ar-status', (e) => anotar(`Teste 3: câmera ${e.detail.status}`));
    mv.addEventListener('ar-tracking', (e) => anotar(`Teste 3: rastreio ${e.detail.status}`));
    document.getElementById('palco').append(mv);
  });
})();
