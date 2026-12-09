import { describe, expect, it } from "vitest";
import { frameSeconds } from "@/game/render/renderer";

describe("frameSeconds", () => {
  it("should give no time on the first frame", () => {
    expect(frameSeconds(12.5, undefined)).toBe(0);
  });

  it("should give the time since the last frame", () => {
    expect(frameSeconds(10.016, 10)).toBeCloseTo(0.016, 6);
  });

  it("should cap a long gap, such as a tab that was hidden for a minute, at a tenth of a second", () => {
    expect(frameSeconds(70, 10)).toBe(0.1);
  });
});
