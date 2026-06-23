import type { OpenCodeExtractionClient } from "./extraction/opencode-adapter";
import { MemoryManager } from "./manager";
import type { ModelRef } from "./types";
export type MemoryToolMode = "add" | "search" | "list" | "delete";
export type OpenCodeMemoryPlugin = Readonly<{
    tool: Readonly<{
        memory: (payload: unknown) => Promise<unknown>;
    }>;
    chat: Readonly<{
        message: <Output>(payload: unknown, output: Output) => Promise<Output>;
    }>;
    experimental: Readonly<{
        chat: Readonly<{
            system: Readonly<{
                transform: <Output>(payload: unknown, output: Output) => Promise<Output>;
            }>;
        }>;
        text: Readonly<{
            complete: <Output>(payload: unknown, output: Output) => Promise<Output>;
        }>;
    }>;
    event: (payload: unknown) => Promise<void>;
}>;
export type CreateMemoryPluginOptions = Readonly<{
    manager?: MemoryManager;
    client?: OpenCodeExtractionClient;
    modelOverride?: ModelRef;
    directory?: string;
}>;
export declare function createMemoryPlugin(options?: CreateMemoryPluginOptions | MemoryManager): OpenCodeMemoryPlugin;
export type { ModelRef };
//# sourceMappingURL=plugin.d.ts.map