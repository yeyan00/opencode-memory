import type { LocalMemoryStore } from "../store/local-store";
type HTTPMethod = "GET" | "POST" | "PUT" | "DELETE";
export type APIRequest = Readonly<{
    method: HTTPMethod;
    path: string;
    body: string | null;
}>;
export type APIResponse = Readonly<{
    status: number;
    body: string;
    headers?: Record<string, string>;
}>;
export declare function createAPIHandler(store: LocalMemoryStore): (request: APIRequest) => Promise<APIResponse>;
export {};
//# sourceMappingURL=api.d.ts.map