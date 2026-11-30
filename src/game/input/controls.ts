import type { Command } from "@/game/core/step";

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
};

/**
 * Remembers at most one queued move (the latest press wins) and whether W is held.
 * W only counts as held once it has been down for `holdTime`, so a short tap never
 * becomes more than one move.
 */
export function createControls(tuning: { holdTime: number }): Controls {
  let queued: Command | undefined;
  let forwardDownSince: number | undefined;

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
  };
}
