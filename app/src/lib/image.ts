import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const MAX_EDGE = 1568;
export const JPEG_QUALITY = 0.8;

/** Resize so the long edge is at most MAX_EDGE, encode JPEG 0.8, return the bytes. */
export async function prepareJpeg(uri: string): Promise<Uint8Array> {
  const source = await ImageManipulator.manipulate(uri).renderAsync();
  const ctx = ImageManipulator.manipulate(source);
  if (Math.max(source.width, source.height) > MAX_EDGE) {
    ctx.resize(source.width >= source.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  const res = await fetch(out.uri);
  return new Uint8Array(await res.arrayBuffer());
}
