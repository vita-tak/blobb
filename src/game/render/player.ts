import {
  step,
  type Ball,
  type Command,
  type GameState,
} from "@/game/core/step";
import * as THREE from "three";
import {
  frameAt,
  rollPath,
  rollRotation,
  type Frame,
  type RollPath,
} from "./motion";
import { ballCenter } from "./placement";
import { advance, type Progress, type SpeedTuning } from "./speed";

/** Where the moves come from. The keyboard controls in `src/game/input` have this shape. */
export type MoveSource = {
  next(time: number): Command | undefined;
  continuesForward(time: number): boolean;
  takeQueuedForward(): void;
  /** Called when the ball starts rolling from rest, so the view glides back. */
  stopLooking(): void;
};

export type PlayerTuning = SpeedTuning & {
  /** Seconds W must be down before it counts as held rather than tapped. */
  holdTime: number;
  turnDuration: number;
  /** 0 turns at an even pace, 1 eases in and out fully. */
  turnSoftness: number;
};

type Roll = { kind: "roll"; from: Ball; path: RollPath; progress: Progress };
type Turn = { kind: "turn"; from: Ball; elapsed: number };

/** What to draw this frame. */
export type View = {
  center: THREE.Vector3;
  orientation: THREE.Quaternion;
  frame: Frame;
};

export type Player = {
  /** The rules' view: where the ball is going, or has arrived. */
  readonly state: GameState;
  readonly speed: number;
  update(dt: number, time: number): void;
  view(): View;
};

/** Plays the moves from `source` as continuous motion, one frame at a time. */
export function createPlayer(
  initial: GameState,
  source: MoveSource,
  tuning: PlayerTuning,
  radius: number,
): Player {
  let state = initial;
  let move: Roll | Turn | undefined;
  // How the ball was turned when the current move started.
  let orientation = new THREE.Quaternion();

  function startRoll(distance: number, speed: number) {
    const result = step(state, "forward");
    const event = result.events[0];
    const kind = event.type === "roll" ? event.kind : "flat";
    move = {
      kind: "roll",
      from: state.ball,
      path: rollPath(state.ball, kind, radius),
      progress: { distance, speed, committed: false },
    };
    state = result.state;
  }

  function startNext(time: number) {
    const command = source.next(time);
    if (command === "forward") {
      source.stopLooking();
      startRoll(0, 0);
    } else if (command) {
      move = { kind: "turn", from: state.ball, elapsed: 0 };
      state = step(state, command).state;
    }
  }

  function updateRoll(roll: Roll, dt: number, time: number) {
    const result = advance(
      roll.progress,
      roll.path.length,
      dt,
      source.continuesForward(time),
      tuning,
    );
    roll.progress = result.progress;
    if (!result.finished) return;

    orientation = rollRotation(roll.from, roll.path.length, radius).multiply(
      orientation,
    );
    move = undefined;
    const { speed } = result.progress;
    if (speed > 0) {
      source.takeQueuedForward();
      startRoll(result.leftover, speed);
    }
  }

  return {
    get state() {
      return state;
    },
    get speed() {
      return move?.kind === "roll" ? move.progress.speed : 0;
    },
    update(dt, time) {
      if (!move) startNext(time);
      if (move?.kind === "roll") {
        updateRoll(move, dt, time);
      } else if (move?.kind === "turn") {
        move.elapsed += dt;
        if (move.elapsed >= tuning.turnDuration) move = undefined;
      }
    },
    view() {
      if (move?.kind === "roll") {
        const { distance } = move.progress;
        return {
          center: move.path.centerAt(distance),
          orientation: rollRotation(move.from, distance, radius).multiply(
            orientation,
          ),
          frame: frameAt(
            move.from,
            state.ball,
            ease(distance / move.path.length, 1),
          ),
        };
      }
      // The ball itself does not spin when it turns, only its direction (and the camera) does.
      const progress =
        move?.kind === "turn"
          ? ease(
              Math.min(move.elapsed / tuning.turnDuration, 1),
              tuning.turnSoftness,
            )
          : 1;
      return {
        center: new THREE.Vector3(...ballCenter(state.ball, radius)),
        orientation: orientation.clone(),
        frame: frameAt(move?.from ?? state.ball, state.ball, progress),
      };
    },
  };
}

/** Blends an even pace with smootherstep, which starts and ends gently. */
function ease(t: number, softness: number): number {
  const smooth = t * t * t * (t * (t * 6 - 15) + 10);
  return t + (smooth - t) * softness;
}
