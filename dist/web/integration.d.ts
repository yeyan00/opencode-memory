import type { LocalMemoryStore } from "../store/local-store";
export type CommandExecuteInput = Readonly<{
    command: string;
    args: readonly string[];
}>;
export type CommandExecuteOutput = {
    parts: Array<{
        type: string;
        text?: string;
    }>;
};
export type CommandExecuteResult = Readonly<{
    handled: boolean;
}>;
export type ToolInput = Readonly<{
    mode: string;
}>;
export type ToolResult = Readonly<{
    ok: true;
    url: string;
}> | Readonly<{
    ok: false;
    error: string;
}>;
export type ConfigInput = {
    command?: Record<string, unknown>;
    commands?: Record<string, unknown>;
    [key: string]: unknown;
};
export type WebIntegration = Readonly<{
    config: (cfg: ConfigInput) => void;
    ensureStarted: () => Promise<ToolResult>;
    handleTool: (input: ToolInput) => Promise<ToolResult>;
    stop: () => Promise<void>;
}>;
export declare function createWebIntegration(store: LocalMemoryStore, runtimeRoot: string): WebIntegration;
//# sourceMappingURL=integration.d.ts.map