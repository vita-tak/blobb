import type { Command } from "@/game/core/step";

export type LookKey = "left" | "right" | "up" | "down";

export type Controls = {
  press(command: Command, time: number): void;
  release(command: Command): void;
  /** Called when the window loses focus, since key releases are not reported then. */
  releaseAll(): void;
  next(time: number): Command | undefined;
  /** Whether a rolling ball should carry on into the next tile instead of braking. */
  continuesForward(time: number): boolean;
  /** Called when the ball rolls on into the next tile: a queued W is used up, a queued turn waits. */
  takeQueuedForward(): void;
  pressLook(key: LookKey): void;
  releaseLook(key: LookKey): void;
  /** Where the held arrows point, each from -1 to 1. Positive is left and up. */
  look(): { sideways: number; vertical: number };
  /** Called when the ball starts rolling: the view glides back until an arrow is pressed again. */
  stopLooking(): void;
};

/**
 * Remembers at most one queued move (the latest press wins) and whether W is held.
 * W only counts as held once it has been down for `holdTime`, so a short tap never
 * becomes more than one move.
 */
export function createControls(tuning: { holdTime: number }): Controls {
  let queued: Command | undefined;
  let forwardDownSince: number | undefined;
  const lookKeys = new Set<LookKey>();
  const held = (key: LookKey) => (lookKeys.has(key) ? 1 : 0);

  function isForwardHeld(time: number) {
    return (
      forwardDownSince !== undefined &&
      time - forwardDownSince >= tuning.holdTime
    );
  }

  return {
    press(command, time) {
      queued = command;
      if (command === "forward") forwardDownSince = time;
    },
    release(command) {
      if (command === "forward") forwardDownSince = undefined;
    },
    releaseAll() {
      forwardDownSince = undefined;
      lookKeys.clear();
    },
    next(time) {
      const command = queued;
      queued = undefined;
      return command ?? (isForwardHeld(time) ? "forward" : undefined);
    },
    continuesForward(time) {
      if (queued) return queued === "forward";
      return isForwardHeld(time);
    },
    takeQueuedForward() {
      if (queued === "forward") queued = undefined;
    },
    pressLook(key) {
      lookKeys.add(key);
    },
    releaseLook(key) {
      lookKeys.delete(key);
    },
    stopLooking() {
      lookKeys.clear();
    },
    look() {
      return {
        sideways: held("left") - held("right"),
        vertical: held("up") - held("down"),
      };
    },
  };
}
