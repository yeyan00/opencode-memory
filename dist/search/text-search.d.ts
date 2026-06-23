import type { MemoryRecord, MemoryScope, MemorySearchResult } from "../types";
export type SearchMemoriesInput = Readonly<{
    records: readonly MemoryRecord[];
    query: string;
    scope?: MemoryScope;
}>;
export declare function tokenizeText(value: string): readonly string[];
export declare function searchMemories(input: SearchMemoriesInput): readonly MemorySearchResult[];
export declare function scopesEqual(left: MemoryScope, right: MemoryScope): boolean;
//# sourceMappingURL=text-search.d.ts.map