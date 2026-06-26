function emptyRect(): DOMRect {
  return {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    toJSON() {
      return this;
    },
  } as DOMRect;
}

const testWindow = globalThis.window;

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function getStorage(name: "localStorage" | "sessionStorage"): Storage | undefined {
  try {
    return testWindow?.[name] ?? globalThis[name];
  } catch {
    return undefined;
  }
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  const storage = getStorage(name) ?? createMemoryStorage();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: storage,
  });
  if (testWindow) {
    Object.defineProperty(testWindow, name, {
      configurable: true,
      value: storage,
    });
  }
}

if (typeof Range !== "undefined") {
  if (!Range.prototype.getClientRects) {
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: () => [] as unknown as DOMRectList,
    });
  }

  if (!Range.prototype.getBoundingClientRect) {
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: emptyRect,
    });
  }
}
