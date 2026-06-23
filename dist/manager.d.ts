import type { MemoryExtractor } from "./extraction/schema";
import { formatMemoryBlock } from "./format";
import { RenderCache } from "./render-cache";
import { LocalMemoryStore } from "./store/local-store";
import type { DeleteMemoryResult, MemoryRecord, MemoryScope, ModelResolution } from "./types";
export type ManagerScopeInput = MemoryScope | MemoryScope["kind"] | undefined;
export type ManagerModelResolver = () => Promise<ModelResolution>;
export type MemoryManagerOptions = Readonly<{
    store?: LocalMemoryStore;
    renderCache?: RenderCache;
    modelResolver: ManagerModelResolver;
    extractor?: MemoryExtractor;
}>;
export type ManagerAddMemoryInput = Readonly<{
    content: string;
    scope?: ManagerScopeInput;
    tags?: readonly string[];
    source?: string;
}>;
export type ManagerSearchMemoryInput = Readonly<{
    query: string;
    scope?: ManagerScopeInput;
    limit?: number;
}>;
export type ManagerListMemoryInput = Readonly<{
    scope?: ManagerScopeInput;
    limit?: number;
}>;
export type ChatMessageInput = Readonly<{
    sessionID: string;
    prompt: string;
}>;
export type SystemTransformInput = Readonly<{
    sessionID: string;
    refresh?: boolean;
}>;
export type SystemTransformOutput = Readonly<{
    system: string;
}>;
export declare class MemoryManager {
    #private;
    constructor(options: MemoryManagerOptions);
    addMemory(input: ManagerAddMemoryInput): Promise<MemoryRecord>;
    searchMemory(input: ManagerSearchMemoryInput): Promise<readonly MemoryRecord[]>;
    listMemories(input?: ManagerListMemoryInput): Promise<readonly MemoryRecord[]>;
    deleteMemory(input: Readonly<{
        id: string;
    }>): Promise<DeleteMemoryResult>;
    onChatMessage<Output>(input: ChatMessageInput, output: Output): Promise<Output>;
    onSystemTransform(input: SystemTransformInput, output: SystemTransformOutput): Promise<SystemTransformOutput>;
    onSessionIdle(sessionID: string): Promise<void>;
    onAssistantTextComplete(sessionID: string, text: string): Promise<void>;
    extractLatestForSession(sessionID: string): Promise<void>;
    drain(timeoutMs: number): Promise<readonly unknown[]>;
    getLatestPrompt(sessionID: string): string | undefined;
}
export { formatMemoryBlock };
//# sourceMappingURL=manager.d.ts.map