import type { ModelRef, ModelResolution } from "./types";
export type ResolveModelInput = Readonly<{
    hookModel?: ModelRef;
    defaultModelResolver?: () => Promise<ModelRef | undefined>;
    modelOverride?: ModelRef;
}>;
export declare function resolveModel(input: ResolveModelInput): Promise<ModelResolution>;
//# sourceMappingURL=model-resolver.d.ts.map