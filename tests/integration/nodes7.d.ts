// Khai báo kiểu tối thiểu cho nodes7 (thư viện CJS không có type riêng) —
// chỉ API mà test interop S7 dùng (theo README + nodeS7.js).
declare module 'nodes7' {
  export interface Nodes7ConnectionOptions {
    port?: number;
    host?: string;
    rack?: number;
    slot?: number;
    debug?: boolean;
    timeout?: number;
    localTSAP?: number;
    remoteTSAP?: number;
    doNotOptimize?: boolean;
  }

  export default class NodeS7 {
    initiateConnection(options: Nodes7ConnectionOptions, callback: (err?: Error) => void): void;
    setTranslationCB(cb: (tag: string) => string | undefined): void;
    addItems(items: string | string[]): void;
    removeItems(items: string | string[]): void;
    readAllItems(callback: (anythingBad: boolean, values: Record<string, unknown>) => void): void;
    writeItems(items: string | string[], values: unknown, callback: (anythingBad: boolean) => void): void;
    dropConnection(callback?: () => void): void;
  }
}
