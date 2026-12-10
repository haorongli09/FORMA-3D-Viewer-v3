// Rebuild the transport asset for the homepage from the five catalog masters.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Document, NodeIO } from '@gltf-transform/core';
import { mergeDocuments, unpartition } from '@gltf-transform/functions';
import sharp from 'sharp';
import { FIGURINES } from '../src/models/catalog.js';

const root = new URL('../', import.meta.url);
const io = new NodeIO();
const result = new Document();
const ensemble = result.createScene('Exhibition');
result.getRoot().setDefaultScene(ensemble);
for (const entry of FIGURINES) {
  const source = await io.readBinary(await readFile(new URL(entry.file, root)));
  // The catalog uses opaque base-color maps. Keep the original geometry, UVs and material factors.
  for (const material of source.getRoot().listMaterials()) {
    if (material.getAlphaMode() !== 'OPAQUE') throw new Error('Expected opaque catalog material in ' + entry.id);
    const texture = material.getBaseColorTexture();
    const image = await sharp(texture.getImage()).resize({width:1024, withoutEnlargement:true})
      .removeAlpha().jpeg({quality:94, chromaSubsampling:'4:4:4'}).toBuffer();
    texture.setImage(image).setMimeType('image/jpeg');
  }
  const mapping = mergeDocuments(result, source);
  const scene = mapping.get(source.getRoot().getDefaultScene() || source.getRoot().listScenes()[0]);
  const group = result.createNode(entry.id).setExtras({figurineId:entry.id});
  for (const node of scene.listChildren()) group.addChild(node);
  ensemble.addChild(group);
  scene.dispose();
}
await result.transform(unpartition());
const asset = gzipSync(await io.writeBinary(result), {level:9});
const destination = new URL('assets/curatorial-home/ensemble.glb.gz', root);
await writeFile(destination, asset);
console.log(fileURLToPath(destination), asset.byteLength + ' bytes');
