export type Platform = "win32" | "darwin" | "linux";
export type SpawnFunction = (command: string, args: string[]) => Promise<void>;
export type OpenURLOptions = Readonly<{
    platform?: Platform;
    spawn?: SpawnFunction;
}>;
export declare function getOpenCommand(platform: Platform): string[];
export declare function createOpenURL(options?: OpenURLOptions): (url: string) => Promise<void>;
export declare function openURL(url: string): Promise<void>;
//# sourceMappingURL=open-url.d.ts.map