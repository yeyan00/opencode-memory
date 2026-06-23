import type { MemoryServer } from "./server";
export type SupervisorResult = Readonly<{
    ok: true;
    url: string;
    owner: boolean;
}> | Readonly<{
    ok: false;
    error: string;
}>;
export type MemoryWebSupervisor = Readonly<{
    ensureStarted: () => Promise<SupervisorResult>;
    stop: () => Promise<void>;
}>;
export type MemoryWebSupervisorOptions = Readonly<{
    runtimeRoot: string;
    server: MemoryServer;
    healthCheck?: (url: string) => Promise<boolean>;
    heartbeatIntervalMs?: number;
}>;
export declare function defaultMemoryWebURL(): string;
export declare function createMemoryWebSupervisor(options: MemoryWebSupervisorOptions): MemoryWebSupervisor;
//# sourceMappingURL=supervisor.d.ts.map