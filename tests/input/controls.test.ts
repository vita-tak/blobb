import { describe, expect, it } from "vitest";
import { createControls, type Controls } from "@/game/input/controls";

const HOLD_TIME = 0.15;

describe("controls", () => {
  it("should give a pressed command as the next move", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("turnLeft", 0);

    expect(controls.next(0)).toBe("turnLeft");
  });

  it("should keep only the latest press", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("turnLeft", 0);
    controls.press("turnRight", 0.05);

    expect(controls.next(0.1)).toBe("turnRight");
    expect(controls.next(0.1)).toBeUndefined();
  });

  it("should keep giving forward while W is held", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);

    expect(controls.next(0)).toBe("forward");
    expect(controls.next(0.5)).toBe("forward");
    expect(controls.next(1)).toBe("forward");
  });

  it("should stop giving forward when W is released", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.next(0);
    controls.release("forward");

    expect(controls.next(0.5)).toBeUndefined();
  });

  it("should give a queued turn before a held W", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.next(0);
    controls.press("turnRight", 0.5);

    expect(controls.next(0.6)).toBe("turnRight");
    expect(controls.next(0.7)).toBe("forward");
  });

  it("should use up a queued W, but not a queued turn, when the ball rolls on", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.release("forward");
    controls.takeQueuedForward();
    expect(controls.next(0.1)).toBeUndefined();

    controls.press("turnLeft", 0.2);
    controls.takeQueuedForward();
    expect(controls.next(0.3)).toBe("turnLeft");
  });

  it("should not continue rolling when a jump is queued", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.next(0);
    controls.press("jump", 0.5);

    expect(controls.continuesForward(0.6)).toBe(false);
    expect(controls.next(0.6)).toBe("jump");
  });

  it("should forget queued moves, a held W and held arrows when reset", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.next(0);
    controls.pressLook("left");
    controls.press("turnRight", 0.5);
    controls.reset();

    expect(controls.next(1)).toBeUndefined();
    expect(controls.continuesForward(1)).toBe(false);
    expect(controls.look()).toEqual({ sideways: 0, vertical: 0 });
  });

  it("should forget held keys when the window loses focus", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.next(0);
    controls.releaseAll();

    expect(controls.next(1)).toBeUndefined();
  });
});

describe("controls.continuesForward", () => {
  it.each([
    {
      situation: "W has been held for the hold time",
      act: (c: Controls) => (c.press("forward", 0), c.next(0)),
      time: HOLD_TIME,
      expected: true,
    },
    {
      situation: "W has been down for less than the hold time",
      act: (c: Controls) => (c.press("forward", 0), c.next(0)),
      time: HOLD_TIME - 0.01,
      expected: false,
    },
    {
      situation: "a new W press is queued",
      act: (c: Controls) => (c.press("forward", 0), c.release("forward")),
      time: 0.01,
      expected: true,
    },
    {
      situation: "a turn is queued while W is held",
      act: (c: Controls) => (
        c.press("forward", 0),
        c.next(0),
        c.press("turnLeft", 0.5)
      ),
      time: 0.6,
      expected: false,
    },
    {
      situation: "nothing is pressed",
      act: () => {},
      time: 1,
      expected: false,
    },
  ])(
    "should continue rolling only while W is held or forward is queued ($situation)",
    ({ act, time, expected }) => {
      const controls = createControls({ holdTime: HOLD_TIME });
      act(controls);

      expect(controls.continuesForward(time)).toBe(expected);
    },
  );
});

describe("controls.look", () => {
  it("should look towards held arrows and stop when they are released", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.pressLook("left");
    controls.pressLook("down");
    expect(controls.look()).toEqual({ sideways: 1, vertical: -1 });

    controls.releaseLook("left");
    controls.releaseLook("down");
    expect(controls.look()).toEqual({ sideways: 0, vertical: 0 });
  });

  it("should stop looking when a move starts until the arrow is pressed again", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.pressLook("right");
    controls.stopLooking();
    // The arrow is still held, but the camera glides back.
    expect(controls.look()).toEqual({ sideways: 0, vertical: 0 });

    controls.pressLook("right");
    expect(controls.look()).toEqual({ sideways: -1, vertical: 0 });
  });

  it("should forget held arrows when the window loses focus", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.pressLook("up");
    controls.releaseAll();

    expect(controls.look()).toEqual({ sideways: 0, vertical: 0 });
  });
});

describe("controls for jumping", () => {
  it("should report W as down from the moment it is pressed until it is released", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    expect(controls.isForwardDown()).toBe(false);
    controls.press("forward", 0);
    expect(controls.isForwardDown()).toBe(true);
    controls.release("forward");
    expect(controls.isForwardDown()).toBe(false);
  });

  it("should not report W as down after a reset until it is pressed again", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);
    controls.reset();

    expect(controls.isForwardDown()).toBe(false);
  });

  it("should use up a queued jump, and only a jump", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("turnLeft", 0);
    expect(controls.takeQueuedJump()).toBe(false);
    expect(controls.next(0)).toBe("turnLeft");

    controls.press("jump", 1);
    expect(controls.takeQueuedJump()).toBe(true);
    expect(controls.next(1)).toBeUndefined();
  });

  it("should keep a queued jump when W is pressed after it", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("jump", 0);
    controls.press("forward", 0.05);

    expect(controls.next(0.1)).toBe("jump");
    // W still counts as down, so the jump can go forward.
    expect(controls.isForwardDown()).toBe(true);
  });

  it.each(["turnLeft", "turnRight", "turnAround"] as const)(
    "should let %s replace a queued jump",
    (turn) => {
      const controls = createControls({ holdTime: HOLD_TIME });

      controls.press("jump", 0);
      controls.press(turn, 0.05);

      expect(controls.next(0.1)).toBe(turn);
    },
  );

  it("should tell whether a jump is queued without using it up", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    expect(controls.hasQueuedJump()).toBe(false);
    controls.press("jump", 0);
    expect(controls.hasQueuedJump()).toBe(true);
    expect(controls.next(0)).toBe("jump");
  });

  it("should count W as held only once it has been down for the hold time", () => {
    const controls = createControls({ holdTime: HOLD_TIME });

    controls.press("forward", 0);

    expect(controls.isForwardHeld(HOLD_TIME - 0.01)).toBe(false);
    expect(controls.isForwardHeld(HOLD_TIME)).toBe(true);
  });
});
