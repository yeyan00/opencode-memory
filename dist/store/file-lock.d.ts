export type FileLockOptions = Readonly<{
    staleMs?: number;
    timeoutMs?: number;
}>;
export declare function withFileLock<T>(filePath: string, run: () => Promise<T>, options?: FileLockOptions): Promise<T>;
//# sourceMappingURL=file-lock.d.ts.map