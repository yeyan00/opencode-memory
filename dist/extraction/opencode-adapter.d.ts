import type { ModelRef } from "../types";
import type { MemoryExtractor } from "./schema";
export type OpenCodePromptPart = Readonly<{
    type: "text";
    text: string;
}>;
type OpenCodePromptBody = Readonly<{
    system: string;
    parts: OpenCodePromptPart[];
    model?: ModelRef;
}>;
export type OpenCodeCreateInput = Readonly<{
    body: Readonly<{
        title: string;
        parentID?: string;
    }>;
    query?: Readonly<{
        directory: string;
    }>;
}>;
export type OpenCodePromptInput = Readonly<{
    path: Readonly<{
        id: string;
    }>;
    query?: Readonly<{
        directory: string;
    }>;
    body: OpenCodePromptBody;
}>;
export interface OpenCodeExtractionClient {
    readonly session: Readonly<{
        create(input: OpenCodeCreateInput): Promise<unknown>;
        prompt(input: OpenCodePromptInput): Promise<unknown>;
    }>;
}
export type OpenCodeExtractorOptions = Readonly<{
    client: OpenCodeExtractionClient;
    model?: ModelRef;
    directory?: string;
    parentSessionID?: string;
}>;
export declare function createOpenCodeExtractor(options: OpenCodeExtractorOptions): MemoryExtractor;
export {};
//# sourceMappingURL=opencode-adapter.d.ts.map