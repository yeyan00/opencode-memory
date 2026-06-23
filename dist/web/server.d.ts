import type { LocalMemoryStore } from "../store/local-store";
export type MemoryServer = {
    start: () => Promise<string>;
    stop: () => Promise<void>;
    getURL: () => string;
};
export declare function getMemoryServer(store: LocalMemoryStore): MemoryServer;
export declare function stopMemoryServer(): Promise<void>;
//# sourceMappingURL=server.d.ts.map