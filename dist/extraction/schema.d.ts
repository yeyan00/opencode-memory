import { z } from "zod";
export declare const ExtractionPayloadSchema: z.ZodObject<{
    operations: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"add">;
        scope: z.ZodPreprocess<z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"global">;
        }, z.core.$strip>, z.ZodObject<{
            kind: z.ZodLiteral<"user">;
            userId: z.ZodString;
        }, z.core.$strip>, z.ZodObject<{
            kind: z.ZodLiteral<"project">;
            projectId: z.ZodString;
        }, z.core.$strip>, z.ZodObject<{
            kind: z.ZodLiteral<"session">;
            sessionId: z.ZodString;
        }, z.core.$strip>], "kind">>;
        content: z.ZodString;
        tags: z.ZodDefault<z.ZodArray<z.ZodString>>;
        confidence: z.ZodNumber;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"noop">;
        reason: z.ZodString;
    }, z.core.$strip>], "type">>;
}, z.core.$strip>;
export type ExtractionOperation = z.infer<typeof ExtractionPayloadSchema>["operations"][number];
export type ExtractionAddOperation = Extract<ExtractionOperation, {
    readonly type: "add";
}>;
export type ExtractionResult = Readonly<{
    kind: "captured";
    operations: readonly ExtractionOperation[];
}> | Readonly<{
    kind: "no-operations";
}>;
export type ExtractionContext = Readonly<{
    previousMemories: readonly string[];
    request: string;
    assistantResponse: string;
    toolsUsed: readonly string[];
}>;
export interface MemoryExtractor {
    extract(context: ExtractionContext): Promise<ExtractionResult>;
}
export declare function parseExtractionText(value: string): ExtractionResult;
export declare function parseExtractionUnknown(value: unknown): ExtractionResult;
//# sourceMappingURL=schema.d.ts.map