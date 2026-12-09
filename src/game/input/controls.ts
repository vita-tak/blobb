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
  /** Whether W is down right now, however briefly. It decides which way a jump goes. */
  isForwardDown(): boolean;
  /** Called when the ball rolls on into the next tile: a queued W is used up, a queued turn waits. */
  takeQueuedForward(): void;
  /** Uses up a queued jump, if there is one, and says whether there was. */
  takeQueuedJump(): boolean;
  hasQueuedJump(): boolean;
  /** Whether W has been down for at least the hold time, so it counts as held. */
  isForwardHeld(time: number): boolean;
  pressLook(key: LookKey): void;
  releaseLook(key: LookKey): void;
  /** Where the held arrows point, each from -1 to 1. Positive is left and up. */
  look(): { sideways: number; vertical: number };
  /** Called when the ball starts rolling: the view glides back until an arrow is pressed again. */
  stopLooking(): void;
  /**
   * Called when the level restarts or the game resumes after a pause, so nothing pressed
   * before carries over. A W held through it only counts once it is released and pressed
   * again, since the browser's repeated presses are ignored.
   */
  reset(): void;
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
      if (command === "forward") forwardDownSince = time;
      // The latest press wins, except that W never replaces a queued jump: W then only
      // decides that the jump goes forward.
      if (command === "forward" && queued === "jump") return;
      queued = command;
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
    isForwardDown() {
      return forwardDownSince !== undefined;
    },
    takeQueuedForward() {
      if (queued === "forward") queued = undefined;
    },
    hasQueuedJump() {
      return queued === "jump";
    },
    isForwardHeld,
    takeQueuedJump() {
      if (queued !== "jump") return false;
      queued = undefined;
      return true;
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
    reset() {
      queued = undefined;
      forwardDownSince = undefined;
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
