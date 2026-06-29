declare module 'pptx-browser' {
  export default class PptxRenderer {
    slideCount: number;
    load(source: ArrayBuffer | Uint8Array | Buffer): Promise<void>;
    renderSlide(slideIndex: number, canvas: HTMLCanvasElement, width?: number): Promise<void>;
    destroy(): void;
  }
}
