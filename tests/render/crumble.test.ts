import { describe, expect, it } from "vitest";
import { crumbleLook } from "@/game/render/crumble";

const DELAY = 2;

describe("crumbleLook", () => {
  it("should show no cracks and stand still the moment the ball arrives", () => {
    const look = crumbleLook(0, DELAY);

    expect(look.cracks).toBe(0);
    expect(look.shake).toBe(0);
    expect(look.drop).toBe(0);
    expect(look.opacity).toBe(1);
  });

  it("should crack and shake more and more until the block falls", () => {
    const early = crumbleLook(0.5, DELAY);
    const late = crumbleLook(1.9, DELAY);

    expect(late.cracks).toBeGreaterThan(early.cracks);
    expect(late.shake).toBeGreaterThan(early.shake);
    expect(late.drop).toBe(0);
    expect(late.opacity).toBe(1);
  });

  it("should fall away and fade out after the delay", () => {
    const soon = crumbleLook(DELAY + 0.2, DELAY);
    const later = crumbleLook(DELAY + 0.6, DELAY);

    expect(soon.cracks).toBe(1);
    expect(later.drop).toBeGreaterThan(soon.drop);
    expect(soon.drop).toBeGreaterThan(0);
    expect(later.opacity).toBeLessThan(soon.opacity);
    expect(later.gone).toBe(false);
  });

  it("should be gone once the fall is over", () => {
    expect(crumbleLook(DELAY + 5, DELAY).gone).toBe(true);
  });
});
