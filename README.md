# Megora: cardápio digital com lanches em 3D

O cardápio da loja abre pela plaquinha da mesa (QR e NFC). Os lanches que mais vendem têm o botão **Ver na mesa**: a câmera abre e o lanche aparece em cima da mesa, no tamanho real, sem baixar aplicativo.

- **[megora.com.br/cardapio/demo](https://megora.com.br/cardapio/demo):** a página-modelo da Fase 0, com uma hamburgueria de exemplo. O hambúrguer e o açaí em 3D são modelos de teste feitos com formas simples (`scripts/criar-exemplos.mjs`), até chegarem os scans do KIRI.
- Cada loja vai ficar em `megora.com.br/cardapio/<loja>`.

---

## Como funciona

- **Cloudflare Workers, só com arquivos** (Workers Static Assets), como o `megora-cartao`. Não tem código rodando no servidor: pedido de arquivo estático é grátis e sem limite.
- **Rota só em `megora.com.br/cardapio` e `megora.com.br/cardapio/*`.** O resto de megora.com.br continua no site, e o `/cartao` no `megora-cartao`. `/cardapio` sozinho leva para o site.
- **Cada loja é um arquivo de dados** (`lojas/<loja>.json`: nome, cores, categorias, itens, preços, fotos e lanches em 3D). O `npm run montar` monta a página da loja a partir dele.
- **O 3D só carrega quando o cliente toca em Ver na mesa.** Antes disso o cardápio pesa uns 35 KB. No toque baixa o visualizador (cerca de 290 KB comprimido), o decodificador (60 KB) e o lanche (até 5 MB).
- **Visualizador:** model-viewer, do Google, hospedado aqui mesmo (`public/cardapio/vendor/`).
  - **iPhone:** abre o AR Quick Look da Apple. O arquivo do iPhone (USDZ) é gerado na hora; se ficar ruim, a loja entrega o USDZ exportado do KIRI (campo `usdz`).
  - **Android:** abre pelo Chrome (WebXR) ou pelo Scene Viewer do Google, em celular com ARCore.
  - **Celular sem realidade aumentada ou computador:** o lanche fica em 3D na tela, girando com o dedo.
  - **Dentro do Instagram, WhatsApp e afins:** a página explica como "Abrir no navegador".
- **Tamanho travado no real** (`ar-scale="fixed"`): o cliente não consegue aumentar o lanche.
- **Regra de segurança (CSP) fechada**, como a do cartão: nada de script ou estilo dentro do HTML e nada buscado fora da Megora. As únicas liberações são para o 3D e estão explicadas em `public/_headers`.

```
lojas/
└── demo.json                os dados da loja (editar aqui)
public/
├── _headers                 regra de segurança e cache dos modelos 3D
├── _redirects               /cardapio sozinho leva para o site
└── cardapio/
    ├── cardapio.css, cardapio.js    o mesmo para todas as lojas
    ├── vendor/              model-viewer e decodificador Draco (npm run vendor)
    └── demo/
        ├── index.html, loja.css     montados pelo npm run montar (não editar à mão)
        ├── fotos/           fotos do cardápio (webp, até 60 KB)
        └── 3d/              modelos otimizados (glb, até 5 MB; usdz opcional)
scripts/
├── otimizar.mjs             deixa o modelo leve (glTF Transform: 50 mil triângulos + textura JPEG)
├── montar.mjs               monta a página de cada loja
├── conferir.mjs             a conferência (npm run verificar)
├── copiar-vendor.mjs        copia o model-viewer e o Draco para vendor/
└── criar-exemplos.mjs       os lanches de teste (só para a Fase 0)
```

---

## Do scan ao cardápio

1. No KIRI: processar, cortar prato, mesa e fundo, **reescalar pela medida da régua** e exportar GLB (e USDZ, se for usar no iPhone).
2. Deixar leve:

   ```bash
   npm run otimizar -- C:/Users/.../x-bacon-bruto.glb public/cardapio/<loja>/3d/x-bacon.glb
   ```

   O script mostra o tamanho do lanche em centímetros: **confira com a medida da régua**. Se não bater, rode de novo com `--largura-cm 11,5` (a largura medida, vista de cima). Sai com até 50 mil triângulos, textura JPEG de até 2048 px e **sem Draco**, porque o Scene Viewer do Android pode não abrir modelo com Draco. O script também cria as normais que o scan do KIRI não traz (sem elas o lanche fica cinza no iPhone); para um modelo já otimizado, `node scripts/normais.mjs arquivo.glb`. Para o iPhone, gere também o USDZ: `node scripts/usdz.mjs public/cardapio/<loja>/3d/x.glb` e ponha `"usdz": "3d/x.usdz"` no item; sem ele, o Quick Look acende o scan só com a luz do ambiente e o lanche fica escuro e acinzentado (`--brilho`, de 0 a 1, padrão 0,5). O alvo é até 3 MB; se passar, use `--textura 1024` (o `--draco` existe, mas só para quem não precisa do Android).
3. Foto do cardápio em `public/cardapio/<loja>/fotos/` (webp, até 60 KB).
4. No `lojas/<loja>.json`, no item: `"modelo": "3d/x-bacon.glb"`, `"medida": "11 cm de largura"` e, se tiver, `"usdz": "3d/x-bacon.usdz"`.
5. `npm run montar` e `npm run verificar`.

## Trocar preço, nome ou descrição

Editar `lojas/<loja>.json`, rodar `npm run montar`, conferir e publicar. A conferência para se a página estiver diferente do arquivo de dados.

## Loja nova

Copiar `lojas/demo.json` para `lojas/<loja>.json`, trocar `"loja"` (vira o endereço), nome, cores e itens, criar `public/cardapio/<loja>/fotos/` e `3d/`, e rodar `npm run montar`. A plaquinha da mesa é do tipo "outro link" no sistema das plaquinhas, apontando para `https://megora.com.br/cardapio/<loja>`.


Campos opcionais da loja: `"logo": "fotos/logo.webp"` (aparece redondo no topo), `"horario"` (texto), `"funcionamento": {"abre": "18:00", "fecha": "23:00"}` (mostra "Aberto agora"; com `"folga": ["ter"]` a loja fica fechada nesses dias: dom, seg, ter, qua, qui, sex, sab), `"instagram"` (só o perfil, sem @), `"destaques": ["id", …]` com `"destaquesTitulo"` (cartazes grandes no começo), `"fonte": "fontes/x.woff2"` (fonte própria, hospedada na Megora). `"coresClaras"` (loja escura que também tem o tema claro) ou `"coresEscuras"` (loja clara que também tem o escuro), com as mesmas cinco cores: o cardápio abre nas `"cores"` e ganha um botão de sol ou lua no topo para o cliente trocar; a escolha fica guardada no celular. No `lojas/<loja>.css`, ajustes só de um tema vão em `[data-tema='claro'] …` ou `[data-tema='escuro'] …`. Lojas com 15 itens ou mais ganham também a busca no topo. Outros campos da loja: `"capa": "fotos/capa.webp"` (faixa de fotos no alto, 1440×360), `"entrega": "35 a 60 min"` e `"pedidoMinimo": 0` (no cartão da loja; 0 mostra "Sem pedido mínimo"), `"whatsapp": "5583999990000"` (botão fixo "Tirar dúvidas no WhatsApp") e `"compartilhar": "fotos/compartilhar.jpg"` (foto da prévia do link no WhatsApp; gere com `node scripts/compartilhar.mjs <loja>`, que junta a capa e o logo) e `"favorito": "id"` (um dos destaques, com o selo "O favorito!"). O rodapé de toda loja traz a chamada da Megora para quem quer o próprio cardápio em realidade aumentada; o botão abre o WhatsApp da Megora (`WHATS_MEGORA` no `scripts/montar.mjs`) com uma mensagem que já cita a loja. No item: `"aPartir": true` (mostra "a partir de" antes do preço, para lanche com adicionais), `"precoDe"` (preço antigo riscado, com o selo de desconto) e `"selo"` ("Novo", "Picante"…). Na categoria: `"descricao"` e `"estilo": "compacto"` (uma linha por item, para bebidas e molhos). Estilo próprio da loja: `lojas/<loja>.css`, que o `npm run montar` junta no `loja.css` dela.

Lojas no ar: `demo` (exemplo) e `fireburguer` (Fire Burguer, Alagoa Grande, ainda com `"indexar": false`; o Fire Bacon já é o scan real do KIRI). Em preparo: `divinorecheio` (Divino Recheio, Alagoa Grande, com `"indexar": false`; o X-Tudão e o pastel montável já são scans reais do KIRI).
---

## Publicar (no PC do Elias)

Primeira vez:

```bash
cd /c/dev
git clone https://github.com/eliasneto072/megora-cardapio.git
cd megora-cardapio
npm install
npm run deploy
```

Das próximas vezes:

```bash
cd /c/dev/megora-cardapio
git pull
npm run deploy
```

O `npm run deploy` roda antes a conferência (`npm run verificar`), que para tudo se a configuração sair de `megora.com.br/cardapio`, se a página da loja estiver desatualizada, se apontar para arquivo que não existe, se tiver script ou estilo dentro do HTML, se a regra de segurança abrir para fora, se um modelo passar de 5 MB ou não estiver comprimido, ou se uma foto passar de 60 KB.

## Atualizar o model-viewer

Trocar a versão de `@google/model-viewer` (e de `three`, na versão que ele pede) no `package.json`, depois `npm install` e `npm run vendor`. A conferência mostra a "impressão digital" nova do estilo do model-viewer para pôr no `public/_headers`.

---

## Fase 0: o que testar nos celulares

Com a demo publicada, em megora.com.br/cardapio/demo:

- [ ] **iPhone (Safari):** Ver na mesa abre o Quick Look, o lanche fica no tamanho certo (régua do lado) e não dá para aumentar.
- [ ] **iPhone dentro do Instagram e do WhatsApp:** aparece a dica de abrir no navegador; seguindo a dica, funciona.
- [ ] **Android (Chrome):** Ver na mesa abre a câmera, tamanho certo, sem aumentar.
- [ ] **Android (Samsung Internet), que é o navegador que o QR costuma abrir no Samsung:** aqui pode abrir pelo Scene Viewer do Google. O Scene Viewer só abre textura JPEG ou PNG de até 2048 px e pode recusar Draco: o `npm run otimizar` já sai assim, e a conferência barra modelo com textura WebP ou maior.
- [ ] **Android simples, no 4G:** tempo do toque até o lanche aparecer (meta: poucos segundos).
- [ ] **iPhone com o USDZ gerado na hora:** cor e textura parecidas com o 3D da tela; se ficar ruim, testar com o USDZ do KIRI.
- [ ] **iPhone antigo (iOS 16.3 ou anterior):** o visualizador pode aparecer sem estilo por causa da regra de segurança; anotar se acontecer.

## Próximos passos

1. Trocar os lanches de teste pelos scans do hambúrguer e do açaí (Fase 0).
2. Contador de toques no Ver na mesa (para a meta de 20% do piloto).
3. Primeira loja do piloto em `lojas/<loja>.json`.
