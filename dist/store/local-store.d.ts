import type { AddMemoryInput, DeleteMemoryResult, MemoryRecord, MemoryScope, MemorySearchResult, UpdateMemoryInput, UpdateMemoryResult } from "../types";
export type LocalMemoryStoreOptions = Readonly<{
    storagePath: string;
}>;
export type ListMemoriesInput = Readonly<{
    scope?: MemoryScope;
}>;
export type SearchStoreInput = Readonly<{
    query: string;
    scope?: MemoryScope;
}>;
export declare class LocalMemoryStore {
    #private;
    constructor(options: LocalMemoryStoreOptions);
    add(input: AddMemoryInput): Promise<MemoryRecord>;
    list(input?: ListMemoriesInput): Promise<readonly MemoryRecord[]>;
    search(input: SearchStoreInput): Promise<readonly MemorySearchResult[]>;
    delete(id: string): Promise<DeleteMemoryResult>;
    update(input: UpdateMemoryInput): Promise<UpdateMemoryResult>;
}
//# sourceMappingURL=local-store.d.ts.map