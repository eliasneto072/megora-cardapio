// Copia o model-viewer (Google) e o decodificador Draco para public/cardapio/vendor/, para tudo
// sair da própria Megora (a regra de segurança não deixa a página buscar nada fora).
// Rodar depois de atualizar @google/model-viewer ou three no package.json:
//   npm install && npm run vendor
// A conferência (npm run verificar) avisa se a cópia ficar diferente do node_modules.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const destino = join(raiz, 'public', 'cardapio', 'vendor');

export const arquivos = [
  ['node_modules/@google/model-viewer/dist/model-viewer.min.js', 'model-viewer.min.js'],
  ['node_modules/@google/model-viewer/LICENSE', 'LICENSE-model-viewer.txt'],
  ['node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm', 'draco/draco_decoder.wasm'],
  ['node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js', 'draco/draco_wasm_wrapper.js'],
  ['node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js', 'draco/draco_decoder.js'],
  ['node_modules/three/LICENSE', 'LICENSE-three.txt'],
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(destino, 'draco'), { recursive: true });
  for (const [de, para] of arquivos) copyFileSync(join(raiz, de), join(destino, para));
  const versoes = ['@google/model-viewer', 'three']
    .map((p) => `${p} ${JSON.parse(readFileSync(join(raiz, 'node_modules', p, 'package.json'), 'utf8')).version}`)
    .join('\n');
  writeFileSync(join(destino, 'VERSOES.txt'), versoes + '\n');
  console.log(`Copiado para public/cardapio/vendor/:\n${versoes}`);
}
