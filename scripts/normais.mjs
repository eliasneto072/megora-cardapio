// Normais suaves para o modelo 3D. O scan do KIRI vem sem normais, e sem elas o iPhone
// (AR Quick Look) mostra o lanche cinza e apagado, e o Android desenha em facetas.
// Uso: node scripts/normais.mjs public/cardapio/<loja>/3d/x.glb [...]   (também roda dentro do otimizar)
import { fileURLToPath } from 'node:url';

export function normaisSuaves() {
  return (doc) => {
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        if (prim.getAttribute('NORMAL') || prim.getMode() !== 4) continue;
        const pos = prim.getAttribute('POSITION');
        if (!pos) continue;
        const n = pos.getCount();
        const p = pos.getArray();
        const indices = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i);
        const acc = new Float32Array(n * 3);
        for (let t = 0; t < indices.length; t += 3) {
          const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
          const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
          const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
          // Produto vetorial: o tamanho dá peso pela área do triângulo.
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          for (const v of [a, b, c]) {
            acc[v] += nx;
            acc[v + 1] += ny;
            acc[v + 2] += nz;
          }
        }
        for (let i = 0; i < n * 3; i += 3) {
          const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1;
          acc[i] /= l;
          acc[i + 1] /= l;
          acc[i + 2] /= l;
          if (l === 1 && acc[i] === 0 && acc[i + 1] === 0 && acc[i + 2] === 0) acc[i + 1] = 1;
        }
        const buffer = doc.getRoot().listBuffers()[0];
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(acc).setBuffer(buffer));
      }
    }
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const draco3d = (await import('draco3dgltf')).default;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });
  for (const arquivo of process.argv.slice(2)) {
    const doc = await io.read(arquivo);
    await doc.transform(normaisSuaves());
    await io.write(arquivo, doc);
    console.log(`Normais ok: ${arquivo}`);
  }
}
