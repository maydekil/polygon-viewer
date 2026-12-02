import { expect, test } from "vitest";
import { nextExpiry } from "./polygonCache";

test("expiry follows the next local calendar date, including year rollover", () => {
  for (const hour of [0, 12, 23]) {
    expect(nextExpiry(new Date(2026, 11, 31, hour, 59, 59))).toBe(new Date(2027, 0, 1, 0, 0, 1).getTime());
  }
});