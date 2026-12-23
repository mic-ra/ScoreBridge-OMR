declare module 'jpeg-js' {
  export interface RawImageData {
    width: number;
    height: number;
    data: Uint8Array;
  }
  export function decode(
    jpegData: ArrayLike<number> | Buffer | Uint8Array,
    opts?: { useTArray?: boolean; colorTransform?: boolean; formatAsRGBA?: boolean }
  ): RawImageData;
}
