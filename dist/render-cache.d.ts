import type { RenderCacheEntry, RenderInput } from "./types";
/** Session keyed cache; mutation is the purpose of this type. */
export declare class RenderCache {
    #private;
    render(input: RenderInput): string;
    get(sessionID: string): RenderCacheEntry | undefined;
}
//# sourceMappingURL=render-cache.d.ts.map