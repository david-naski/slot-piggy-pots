/** A minimal object pool. `reset` runs on every acquire so pooled state never leaks between uses. */
export class Pool<T> {
  private free: T[] = [];

  constructor(
    private readonly create: () => T,
    private readonly reset: (item: T) => void,
    prewarm = 0,
  ) {
    for (let i = 0; i < prewarm; i++) this.free.push(create());
  }

  acquire(): T {
    const item = this.free.pop() ?? this.create();
    this.reset(item);
    return item;
  }

  release(item: T): void {
    this.free.push(item);
  }

  get size(): number {
    return this.free.length;
  }
}
