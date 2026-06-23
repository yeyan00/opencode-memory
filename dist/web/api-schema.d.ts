import { z } from "zod";
import type { MemoryScope, UpdateMemoryInput } from "../types";
declare const ListRequestSchema: z.ZodObject<{
    scope: z.ZodOptional<z.ZodEnum<{
        global: "global";
        user: "user";
        project: "project";
        session: "session";
    }>>;
}, z.core.$strip>;
declare const SearchRequestSchema: z.ZodObject<{
    q: z.ZodString;
}, z.core.$strip>;
declare const CreateRequestSchema: z.ZodObject<{
    scope: z.ZodDefault<z.ZodEnum<{
        global: "global";
        user: "user";
        project: "project";
        session: "session";
    }>>;
    content: z.ZodString;
    tags: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
declare const UpdateRequestSchema: z.ZodObject<{
    content: z.ZodString;
    tags: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export type ListRequest = z.infer<typeof ListRequestSchema>;
export type SearchRequest = z.infer<typeof SearchRequestSchema>;
export type CreateRequest = z.infer<typeof CreateRequestSchema>;
export type UpdateRequest = z.infer<typeof UpdateRequestSchema>;
export declare function parseListRequest(input: unknown): {
    scope?: MemoryScope;
};
export declare function parseSearchRequest(input: unknown): {
    query: string;
};
export declare function parseCreateRequest(input: unknown): CreateRequest;
export declare function parseUpdateRequest(id: string, input: unknown): UpdateMemoryInput;
export declare function parseDeleteRequest(id: string): string;
export {};
//# sourceMappingURL=api-schema.d.ts.map