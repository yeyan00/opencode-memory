export type QueueFailure = Readonly<{
  message: string;
  occurredAt: string;
}>;

export type QueueJob = () => Promise<void>;

export class SerialQueue {
  readonly #failures: QueueFailure[] = [];
  #tail: Promise<void> = Promise.resolve();
  #pending = 0;

  enqueue(job: QueueJob): Promise<void> {
    this.#pending += 1;
    this.#tail = this.#tail.then(() => this.#run(job));
    return this.#tail;
  }

  failures(): readonly QueueFailure[] {
    return this.#failures;
  }

  async drain(timeoutMs: number): Promise<readonly QueueFailure[]> {
    let timeout: Timer | undefined
    const timeoutPromise = new Promise<"timeout">((resolve) => {
      timeout = setTimeout(() => resolve("timeout"), timeoutMs)
    })
    await Promise.race([this.#tail, timeoutPromise])
    if (timeout !== undefined) {
      clearTimeout(timeout)
    }
    return this.#failures
  }

  async #run(job: QueueJob): Promise<void> {
    try {
      await job();
    } catch (error: unknown) {
      this.#failures.push({
        message: error instanceof Error ? error.message : "Unknown queue failure",
        occurredAt: new Date().toISOString(),
      });
    } finally {
      this.#pending -= 1;
    }
  }
}
