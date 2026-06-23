export type QueueFailure = Readonly<{
    message: string;
    occurredAt: string;
}>;
export type QueueJob = () => Promise<void>;
export declare class SerialQueue {
    #private;
    enqueue(job: QueueJob): Promise<void>;
    failures(): readonly QueueFailure[];
    drain(timeoutMs: number): Promise<readonly QueueFailure[]>;
}
//# sourceMappingURL=queue.d.ts.map