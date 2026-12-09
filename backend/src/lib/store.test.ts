import { afterEach, describe, expect, it, vi } from "vitest";

const { queryRawMock } = vi.hoisted(() => ({
  queryRawMock: vi.fn(),
}));

vi.mock("./prisma.js", () => ({
  prisma: { $queryRaw: queryRawMock },
}));

describe("isDatabaseReady", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("shares failed checks and caches the result briefly", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/shopnest");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITEST", "false");
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    queryRawMock.mockRejectedValue(new Error("database unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { isDatabaseReady } = await import("./store.js");
    const checks = await Promise.all(
      Array.from({ length: 8 }, () => isDatabaseReady()),
    );

    expect(checks).toEqual(Array(8).fill(false));
    expect(queryRawMock).toHaveBeenCalledTimes(1);

    await isDatabaseReady();
    expect(queryRawMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    await isDatabaseReady();
    expect(queryRawMock).toHaveBeenCalledTimes(2);
  });
});
