export class TTLCache<T> {
  private cache = new Map<string, { data: T; expires: number; lastUsed: number }>();

  constructor(private ttlMs: number, private maxSize = 500) {}

  get(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.cache.delete(key);
      return undefined;
    }
    entry.lastUsed = Date.now();
    return entry.data;
  }

  set(key: string, data: T): void {
    if (this.cache.size >= this.maxSize && !this.cache.has(key)) {
      // evict least recently used entry
      let lruKey: string | undefined;
      let lruTime = Infinity;
      for (const [k, v] of this.cache) {
        if (v.lastUsed < lruTime) {
          lruTime = v.lastUsed;
          lruKey = k;
        }
      }
      if (lruKey) this.cache.delete(lruKey);
    }
    this.cache.set(key, { data, expires: Date.now() + this.ttlMs, lastUsed: Date.now() });
  }

  delete(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

