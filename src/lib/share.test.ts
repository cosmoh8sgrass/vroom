import { afterEach, expect, test, vi } from "vitest";
import { holdUntil } from "./share";

afterEach(() => { vi.useRealTimers(); });

test("keeps the podium held for as long as the share sheet is open, and no longer", async () => {
  vi.useFakeTimers();
  let holds = 0;
  let close: (copied: boolean) => void = () => undefined;
  const sheet = new Promise<boolean>((done) => { close = done; });
  const shared = holdUntil(sheet, () => { holds++; }, 5000);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(holds).toBe(7);
  close(false);
  expect(await shared).toBe(false);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(holds).toBe(7);
});
