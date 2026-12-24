import type { CampaignSnapshot } from "./simulation.js";

const magic = 0x53545231;
const grids = ["material", "temperature", "integrity", "objective", "fog", "revealed", "remaining", "rockDensity"] as const;
type Metadata = Omit<CampaignSnapshot, typeof grids[number]>;

export async function exportCampaignFile(snapshot: CampaignSnapshot) {
  const { material, temperature, integrity, objective, fog, revealed, remaining, rockDensity, ...metadata } = snapshot;
  const arrays = [material, temperature, integrity, objective, fog, revealed, remaining, rockDensity];
  const json = new TextEncoder().encode(JSON.stringify(metadata));
  const header = new ArrayBuffer(8 + 4 * grids.length);
  const view = new DataView(header);
  view.setUint32(0, magic);
  view.setUint32(4, json.byteLength);
  const contents = arrays.flatMap((array, index) => {
    view.setUint32(8 + index * 4, array?.byteLength ?? 0);
    return array ? [array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength) as ArrayBuffer] : [];
  });
  const file = new Blob([header, json, ...contents]);
  return new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

export async function readCampaignFile(file: ArrayBuffer) {
  const raw = await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const headerLength = 8 + 4 * grids.length;
  const header = new DataView(raw);
  if (raw.byteLength < headerLength || header.getUint32(0) !== magic) throw new Error("Fichier Strates incompatible.");
  const jsonEnd = headerLength + header.getUint32(4);
  if (jsonEnd > raw.byteLength) throw new Error("Fichier Strates incomplet.");
  const metadata = JSON.parse(new TextDecoder().decode(raw.slice(headerLength, jsonEnd))) as Metadata;
  let cursor = jsonEnd;
  const read = (index: number) => {
    const bytes = header.getUint32(8 + index * 4);
    const end = cursor + bytes;
    if (end > raw.byteLength) throw new Error("Fichier Strates incomplet.");
    const data = raw.slice(cursor, end);
    cursor = end;
    return data;
  };
  const material = new Uint8Array(read(0));
  const temperature = new Uint8Array(read(1));
  const integrity = new Uint8Array(read(2));
  const objective = new Uint8Array(read(3));
  const fog = new Uint8Array(read(4));
  const revealed = new Uint8Array(read(5));
  const remaining = new Uint16Array(read(6));
  const density = read(7);
  if (cursor !== raw.byteLength) throw new Error("Fichier Strates incompatible.");
  return {
    ...metadata, material, temperature, integrity, objective, fog, revealed, remaining,
    ...(density.byteLength ? { rockDensity: new Uint8Array(density) } : {}),
  } satisfies CampaignSnapshot;
}
