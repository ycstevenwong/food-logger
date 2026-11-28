import { ImageManipulator } from 'expo-image-manipulator';
import { prepareJpeg } from '../../src/lib/image';

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));

const manipulate = jest.mocked(ImageManipulator.manipulate);

function setup(width: number, height: number) {
  const resize = jest.fn();
  const saveAsync = jest.fn().mockResolvedValue({ uri: 'file:///out.jpg' });
  const source = { width, height };
  const ctx = { resize, renderAsync: jest.fn().mockResolvedValue({ saveAsync }) };
  manipulate.mockImplementation(((arg: unknown) =>
    typeof arg === 'string' ? { renderAsync: async () => source } : ctx) as never);
  globalThis.fetch = jest.fn().mockResolvedValue({ arrayBuffer: async () => new Uint8Array([9, 8]).buffer }) as never;
  return { resize, saveAsync };
}

beforeEach(() => jest.resetAllMocks());

it('resizes a large landscape image to width 1568', async () => {
  const { resize } = setup(4000, 3000);
  await prepareJpeg('file:///a.jpg');
  expect(resize).toHaveBeenCalledWith({ width: 1568 });
});

it('resizes a large portrait image to height 1568', async () => {
  const { resize } = setup(3000, 4000);
  await prepareJpeg('file:///a.jpg');
  expect(resize).toHaveBeenCalledWith({ height: 1568 });
});

it('does not upscale a small image', async () => {
  const { resize } = setup(1000, 800);
  await prepareJpeg('file:///a.jpg');
  expect(resize).not.toHaveBeenCalled();
});

it('encodes JPEG at 0.8 and returns the file bytes', async () => {
  const { saveAsync } = setup(1000, 800);
  const bytes = await prepareJpeg('file:///a.jpg');
  expect(saveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.8 });
  expect(globalThis.fetch).toHaveBeenCalledWith('file:///out.jpg');
  expect(Array.from(bytes)).toEqual([9, 8]);
});
