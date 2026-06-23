import type { Hooks } from "@opencode-ai/plugin";
import type { OpenCodeExtractionClient } from "./extraction/opencode-adapter";
export declare const pluginID = "opencode-memory";
type MemoryPluginInput = Readonly<{
    client: OpenCodeExtractionClient;
    directory: string;
}>;
export declare function createMemoryPluginServer(input: MemoryPluginInput): Promise<Hooks>;
declare const pluginModule: {
    id: string;
    server: typeof createMemoryPluginServer;
};
export default pluginModule;
//# sourceMappingURL=plugin-server.d.ts.map