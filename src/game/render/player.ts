import { crumble, isCrumbling } from "@/game/core/hazards";
import {
  isComplete,
  isOnSpikes,
  step,
  type Ball,
  type Command,
  type GameState,
  type RollKind,
} from "@/game/core/step";
import * as THREE from "three";
import {
  DROP_ACCELERATION,
  dropPath,
  frameAt,
  jumpPath,
  landingDrop,
  rollPath,
  rollRotation,
  type Frame,
  type JumpPath,
  type RollPath,
} from "./motion";
import {
  opposite,
  vectorOf,
  type Direction,
  type Vec3,
} from "@/game/core/direction";
import { ballCenter } from "./placement";
import { advance, type Progress, type SpeedTuning } from "./speed";

/** Where the moves come from. The keyboard controls in `src/game/input` have this shape. */
export type MoveSource = {
  next(time: number): Command | undefined;
  continuesForward(time: number): boolean;
  takeQueuedForward(): void;
  /** Whether W is down right now. A jump goes forward if it is, and straight up if not. */
  isForwardDown(): boolean;
  takeQueuedJump(): boolean;
  hasQueuedJump(): boolean;
  /** Whether W has been down long enough to count as held. */
  isForwardHeld(time: number): boolean;
  /** Called when the ball starts rolling from rest, so the view glides back. */
  stopLooking(): void;
  /**
   * Called when the level restarts or the game resumes after a pause, so nothing pressed
   * before it carries over.
   */
  reset(): void;
};

export type PlayerTuning = SpeedTuning & {
  /** Seconds W must be down before it counts as held rather than tapped. */
  holdTime: number;
  turnDuration: number;
  /** 0 turns at an even pace, 1 eases in and out fully. */
  turnSoftness: number;
  jumpDuration: number;
  /** Tiles above the straight line that a jump rises halfway. */
  jumpHeight: number;
  /** Seconds the ball falls before the level restarts. */
  fallDuration: number;
  /** Seconds within which W and Space count as pressed together, for a jump forward. */
  jumpComboWindow: number;
  /** A jump from a roll keeps the ball's speed, but takes no less and no more than this. */
  runningJumpMin: number;
  runningJumpMax: number;
  /** Seconds after passing the middle of a tile in which Space still jumps from that tile. */
  lateJumpMargin: number;
  /** Seconds from the ball reaching a crumbling block until the block falls. */
  crumbleDelay: number;
};

type Roll = {
  kind: "roll";
  rollKind: RollKind;
  from: Ball;
  to: Ball;
  /** The roll just before, when this one carried on from it without stopping. */
  previous?: Roll;
  /** The state in the middle of the tile the roll started from, and when it started. */
  before: GameState;
  startedAt: number;
  fromRest: boolean;
  path: RollPath;
  progress: Progress;
};
type Turn = { kind: "turn"; from: Ball; elapsed: number };
type Jump = {
  kind: "jump";
  from: Ball;
  path: JumpPath;
  elapsed: number;
  duration: number;
  /** Tiles per second forward, carried into a roll if W is held on landing. */
  speed: number;
  /** Set for a jump straight up: when it started, and the state before it. */
  straightUp?: { time: number; before: GameState };
};
// The ball came to rest on spikes and waits there for the restart.
type Hit = { kind: "hit"; elapsed: number };
type Fall = {
  kind: "fall";
  from: Ball;
  path: JumpPath;
  elapsed: number;
  duration: number;
  speed: number;
  /** The level restarts when `elapsed` reaches this. */
  restartAt: number;
};

/** A crumbling block the ball has reached: it falls `crumbleDelay` seconds after that. */
type CrumbleTimer = {
  pos: Vec3;
  /** The direction it falls: away from the face the ball first reached. */
  away: Direction;
  elapsed: number;
  fallen: boolean;
};

/** A crumbling block counting down or falling, for drawing it. */
export type CrumblingView = { pos: Vec3; away: Direction; elapsed: number };

/** The ball as it is seen right now, without what the view adds about the level. */
type Seen = Omit<View, "restarted" | "crumbling" | "paused">;

/** What to draw this frame. */
export type View = {
  center: THREE.Vector3;
  orientation: THREE.Quaternion;
  frame: Frame;
  /** The ball is falling into the void; the camera stays and watches. */
  falling: boolean;
  /** The ball is on spikes, waiting for the restart. */
  hit: boolean;
  /** Every crumbling block the ball has reached since the level started. */
  crumbling: CrumblingView[];
  /** The level has just restarted, so the camera should jump to the start view. */
  restarted: boolean;
  /** The game is paused, so nothing moves, the camera included. */
  paused: boolean;
};

export type Player = {
  /** The rules' view: where the ball is going, or has arrived. */
  readonly state: GameState;
  /**
   * Where the ball has actually got to: updated when it reaches the middle of a tile or
   * lands, not when a move starts. Keys and the exit are shown from this.
   */
  readonly arrived: GameState;
  readonly speed: number;
  readonly paused: boolean;
  /** Stops everything, the crumbling timers included, until `resume`. */
  pause(): void;
  /** Carries on where the pause stopped, with nothing pressed before or during it. */
  resume(): void;
  /** Back to the start at once, also during a fall or a pause, which it does not end. */
  restart(): void;
  /**
   * Moves the game on by `dt` seconds. `time` is the game's own clock, which must stand still
   * while paused. While paused, nothing happens.
   */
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
  let arrived = initial;
  let move: Roll | Turn | Jump | Fall | Hit | undefined;
  // How the ball was turned when the current move started.
  let orientation = new THREE.Quaternion();
  let restarted = false;
  let paused = false;
  let timers: CrumbleTimer[] = [];

  // The ball has come to rest on a face. Reaching a crumbling block starts its timer, once.
  function arrive(next: GameState) {
    arrived = next;
    const { pos, up } = next.ball;
    if (isCrumbling(next, pos) && !timers.some((t) => samePos(t.pos, pos))) {
      timers.push({ pos, away: opposite(up), elapsed: 0, fallen: false });
    }
  }

  function updateTimers(dt: number) {
    for (const timer of timers) {
      timer.elapsed += dt;
      if (!timer.fallen && timer.elapsed >= tuning.crumbleDelay) {
        timer.fallen = true;
        dropBlock(timer);
      }
    }
  }

  function dropBlock(timer: CrumbleTimer) {
    const result = crumble(state, timer.pos);
    // The other states keep their ball and only lose the block, so nothing later jumps off
    // it, and the ball arrives below only when it gets there.
    const withoutBlock = (other: GameState): GameState => ({
      ...other,
      blocks: result.state.blocks,
      crumbling: result.state.crumbling,
      spikes: result.state.spikes,
    });
    arrived = withoutBlock(arrived);
    if (move?.kind === "roll") {
      move.before = withoutBlock(move.before);
      if (move.previous)
        move.previous.before = withoutBlock(move.previous.before);
    }
    // A ball already on its way out of the level is not moved again.
    if (move?.kind === "fall" || move?.kind === "hit") {
      state = withoutBlock(state);
      return;
    }
    // Where the ball is now, before the rules move it.
    const seen = currentView();
    state = result.state;
    const types = result.events.map((e) => e.type);
    if (types.includes("drop")) dropOntoBlockBelow(timer, seen);
    else if (types.includes("fall")) fallWithBlock(timer, seen);
  }

  // Unless the block falls the same way as the ball, the ball waits until it is out of the way.
  function waitForBlock(timer: CrumbleTimer): number {
    return timer.away === opposite(state.ball.up)
      ? 0
      : Math.sqrt((2 * (1 + radius)) / DROP_ACCELERATION);
  }

  // The rules have already put the ball on the block below; it now gets there, and arrives
  // as after a jump.
  function dropOntoBlockBelow(timer: CrumbleTimer, seen: Seen) {
    const { center, orientation: turned } = seen;
    orientation = turned;
    const drop = dropPath(
      center,
      new THREE.Vector3(...ballCenter(state.ball, radius)),
      new THREE.Vector3(...vectorOf(state.ball.up)),
      waitForBlock(timer),
    );
    move = {
      kind: "jump",
      from: state.ball,
      path: { centerAt: (progress) => drop.centerAt(progress * drop.duration) },
      elapsed: 0,
      duration: drop.duration,
      // Comes to a stop: a held W starts a new roll from rest.
      speed: 0,
    };
  }

  // In the air the ball carries on along its arc past where it would have landed; otherwise
  // it drops from where it is, with nothing to stop it.
  function fallWithBlock(timer: CrumbleTimer, seen: Seen) {
    if (move?.kind === "jump") {
      const { from, path, elapsed, duration, speed } = move;
      move = {
        kind: "fall",
        from,
        path,
        elapsed,
        duration,
        speed,
        restartAt: elapsed + tuning.fallDuration,
      };
      return;
    }
    const { center, orientation: turned } = seen;
    orientation = turned;
    const up = new THREE.Vector3(...vectorOf(state.ball.up));
    const farBelow = new THREE.Vector3(
      ...ballCenter(state.ball, radius),
    ).addScaledVector(up, -1000);
    move = {
      kind: "fall",
      from: state.ball,
      path: dropPath(center, farBelow, up, waitForBlock(timer)),
      elapsed: 0,
      // The drop path is measured in seconds.
      duration: 1,
      speed: 0,
      restartAt: tuning.fallDuration,
    };
  }

  function startRoll(
    distance: number,
    speed: number,
    time: number,
    fromRest = false,
    previous?: Roll,
  ) {
    // Only one roll back is ever needed, so the chain is cut there and cannot grow while the
    // ball keeps rolling.
    if (previous) previous.previous = undefined;
    const result = step(state, "forward");
    const event = result.events[0];
    const rollKind = event.type === "roll" ? event.kind : "flat";
    move = {
      kind: "roll",
      rollKind,
      from: state.ball,
      to: result.state.ball,
      previous,
      before: state,
      startedAt: time,
      fromRest,
      path: rollPath(state.ball, rollKind, radius),
      progress: { distance, speed, committed: false },
    };
    state = result.state;
  }

  /**
   * A Space pressed just after the ball passed the middle of a tile still counts from that
   * tile. Returns the roll that started from it, or nothing if the Space is not late but
   * early, for the middle of the next tile.
   */
  function rollJustLeft(roll: Roll, time: number): Roll | undefined {
    const { distance } = roll.progress;
    const withinMargin = (r: Roll) =>
      time - r.startedAt <= tuning.lateJumpMargin;

    // Climbing a wall straight after an inner corner: at a wall two blocks high or more the
    // jump from the tile in front of it lands on the second block, which is where this
    // climb ends, so the ball only ever carries on up to it.
    const corner = roll.previous;
    if (
      corner?.rollKind === "innerCorner" &&
      withinMargin(corner) &&
      sameBall(jumpTarget(corner), roll.to)
    ) {
      return corner;
    }

    switch (roll.rollKind) {
      case "flat":
        return withinMargin(roll) && distance <= roll.path.length / 2
          ? roll
          : undefined;
      case "outerEdge":
        // Until the ball starts over the edge (half a tile in), whatever the time: a jump
        // from the side of the block, the alternative, nearly always ends in a fall.
        return distance <= 0.5 ? roll : undefined;
      case "innerCorner":
        // At a wall one block high the jump from the tile in front of it puts the ball
        // where the corner ends, so it would pull the ball back once it touches the wall.
        if (sameBall(jumpTarget(roll), roll.to)) {
          return distance <= roll.path.length / 2 ? roll : undefined;
        }
        return withinMargin(roll) ? roll : undefined;
    }
  }

  function jumpTarget(roll: Roll): Ball {
    return step(roll.before, "jump").state.ball;
  }

  function startNext(time: number) {
    const command = source.next(time);
    if (command === "forward") {
      source.stopLooking();
      startRoll(0, 0, time, true);
    } else if (command === "jump") {
      startJump(source.isForwardDown() ? "jump" : "jumpUp", time);
    } else if (command) {
      move = { kind: "turn", from: state.ball, elapsed: 0 };
      state = step(state, command).state;
    }
  }

  /**
   * Starts a jump from the middle of the tile in `before` (by default the current state). A
   * jump out of a roll passes `rollingSpeed`: it then keeps that speed instead of taking the
   * usual time. `startAt` is where the ball is, when it is not in the middle of that tile.
   */
  function startJump(
    command: "jump" | "jumpUp",
    time: number,
    options: {
      before?: GameState;
      startAt?: THREE.Vector3;
      rollingSpeed?: number;
    } = {},
  ) {
    const before = options.before ?? state;
    const result = step(before, command);
    const event = result.events[0];
    const from = before.ball;
    const kind = event.type === "jump" ? event.kind : "fall";
    const path = jumpPath(
      from,
      result.state.ball,
      kind,
      radius,
      tuning.jumpHeight,
      options.startAt,
    );
    const forward = new THREE.Vector3(...vectorOf(from.forward));
    const ahead = Math.abs(path.centerAt(1).sub(path.centerAt(0)).dot(forward));
    const duration =
      options.rollingSpeed === undefined
        ? tuning.jumpDuration
        : Math.min(
            Math.max(ahead / options.rollingSpeed, tuning.runningJumpMin),
            tuning.runningJumpMax,
          );
    const speed = ahead / duration;
    const landing = landingDrop(
      path,
      duration,
      new THREE.Vector3(...ballCenter(result.state.ball, radius)),
      new THREE.Vector3(...vectorOf(from.up)),
    );
    move =
      kind === "fall"
        ? {
            kind: "fall",
            from,
            path,
            elapsed: 0,
            duration,
            speed,
            restartAt: tuning.fallDuration,
          }
        : {
            kind: "jump",
            from,
            path: {
              centerAt: (p) => landing.centerAt(p * landing.duration),
            },
            elapsed: 0,
            duration: landing.duration,
            speed,
            straightUp: command === "jumpUp" ? { time, before } : undefined,
          };
    state = result.state;
  }

  // Back to the start, with nothing pressed carried over: after a fall or spikes, or when
  // the player asks for it.
  function restart() {
    state = initial;
    arrived = initial;
    timers = [];
    orientation = new THREE.Quaternion();
    move = undefined;
    source.reset();
    restarted = true;
  }

  function updateRoll(roll: Roll, dt: number, time: number) {
    // W and then Space within the window: a jump forward from where the ball stood. It has
    // only moved a few centimetres, so the roll is simply undone.
    if (
      roll.fromRest &&
      time - roll.startedAt <= tuning.jumpComboWindow &&
      standsOn(roll.before) &&
      source.takeQueuedJump()
    ) {
      // A standing jump, but from where the ball has got to, so it never moves back.
      const { distance } = roll.progress;
      orientation = rollRotation(roll.from, distance, radius).multiply(
        orientation,
      );
      startJump("jump", time, {
        before: roll.before,
        startAt: roll.path.centerAt(distance),
      });
      return;
    }
    // A late Space: the jump counts from the tile just left, starting from where the ball
    // has got to, at its speed and turned the way it is, so nothing jumps back.
    const late = source.hasQueuedJump() ? rollJustLeft(roll, time) : undefined;
    // A block that has crumbled away cannot be jumped from: the Space then counts for the
    // middle of the next tile instead.
    if (late && standsOn(late.before)) {
      source.takeQueuedJump();
      const { distance, speed } = roll.progress;
      orientation = rollRotation(roll.from, distance, radius).multiply(
        orientation,
      );
      startJump("jump", time, {
        before: late.before,
        startAt: roll.path.centerAt(distance),
        rollingSpeed: speed,
      });
      return;
    }
    // A jump pressed during a roll happens without stopping: the ball keeps its speed
    // (or speeds up, with W held) to the middle of the next tile and jumps from there.
    const jumpQueued = source.hasQueuedJump();
    // Rolling onto the open exit or onto spikes: the ball always stops there.
    const intent =
      isComplete(state) || isOnSpikes(state)
        ? "brake"
        : jumpQueued
          ? source.isForwardHeld(time)
            ? "continue"
            : "hold"
          : source.continuesForward(time)
            ? "continue"
            : "brake";
    const result = advance(roll.progress, roll.path.length, dt, intent, tuning);
    roll.progress = result.progress;
    if (!result.finished) return;

    orientation = rollRotation(roll.from, roll.path.length, radius).multiply(
      orientation,
    );
    move = undefined;
    arrive(state);
    const { speed } = result.progress;
    if (isOnSpikes(state)) {
      move = { kind: "hit", elapsed: 0 };
      return;
    }
    if (isComplete(state)) return;
    if (source.takeQueuedJump()) {
      startJump("jump", time, {
        startAt: roll.path.centerAt(roll.path.length + result.leftover),
        rollingSpeed: speed,
      });
    } else if (speed > 0) {
      source.takeQueuedForward();
      startRoll(result.leftover, speed, time, false, roll);
    }
  }

  return {
    get state() {
      return state;
    },
    get arrived() {
      return arrived;
    },
    get speed() {
      if (move?.kind === "roll") return move.progress.speed;
      if (move?.kind === "jump" || move?.kind === "fall") return move.speed;
      return 0;
    },
    get paused() {
      return paused;
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
      // As after a restart: keys pressed before or during the pause count only once they
      // are pressed again.
      source.reset();
    },
    restart,
    update(dt, time) {
      if (paused) return;
      updateTimers(dt);
      if (!move && !isComplete(state)) startNext(time);
      if (move?.kind === "roll") {
        updateRoll(move, dt, time);
      } else if (move?.kind === "turn") {
        move.elapsed += dt;
        if (move.elapsed >= tuning.turnDuration) {
          move = undefined;
          arrive(state);
        }
      } else if (move?.kind === "jump") {
        // Space and then W within the window: the jump straight up becomes a jump forward
        // from where the ball stood. W is used up; held on, it rolls on after the landing.
        const { straightUp } = move;
        if (
          straightUp &&
          time - straightUp.time <= tuning.jumpComboWindow &&
          source.isForwardDown()
        ) {
          state = straightUp.before;
          source.takeQueuedForward();
          startJump("jump", time);
          return;
        }
        move.elapsed += dt;
        if (move.elapsed >= move.duration) {
          // Landed with W held: roll on at the jump's speed, without stopping first.
          const { speed } = move;
          move = undefined;
          arrive(state);
          if (isOnSpikes(state)) {
            move = { kind: "hit", elapsed: 0 };
          } else if (
            speed > 0 &&
            !isComplete(state) &&
            source.continuesForward(time)
          ) {
            source.takeQueuedForward();
            startRoll(0, speed, time);
          }
        }
      } else if (move?.kind === "fall") {
        move.elapsed += dt;
        if (move.elapsed >= move.restartAt) restart();
      } else if (move?.kind === "hit") {
        move.elapsed += dt;
        if (move.elapsed >= tuning.fallDuration) restart();
      }
    },
    view() {
      const justRestarted = restarted;
      restarted = false;
      return {
        ...currentView(),
        crumbling: timers.map(({ pos, away, elapsed }) => ({
          pos,
          away,
          elapsed,
        })),
        restarted: justRestarted,
        paused,
      };
    },
  };

  function currentView(): Seen {
    if (move?.kind === "jump" || move?.kind === "fall") {
      const progress = move.elapsed / move.duration;
      // A fall carries on along the arc past where it would have landed.
      const pathProgress =
        move.kind === "fall" ? progress : Math.min(progress, 1);
      const to = move.kind === "jump" ? state.ball : move.from;
      return {
        center: move.path.centerAt(pathProgress),
        orientation: orientation.clone(),
        frame: frameAt(move.from, to, ease(Math.min(progress, 1), 1)),
        falling: move.kind === "fall",
        hit: false,
      };
    }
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
        falling: false,
        hit: false,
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
      frame: frameAt(
        move?.kind === "turn" ? move.from : state.ball,
        state.ball,
        progress,
      ),
      falling: false,
      hit: move?.kind === "hit",
    };
  }
}

/** Whether the block the ball rests on in `state` is still there. */
function standsOn(state: GameState): boolean {
  return state.blocks.has(state.ball.pos);
}

function samePos(a: Vec3, b: Vec3): boolean {
  return a.every((v, i) => v === b[i]);
}

function sameBall(a: Ball, b: Ball): boolean {
  return (
    a.up === b.up &&
    a.forward === b.forward &&
    a.pos.every((v, i) => v === b.pos[i])
  );
}

/** Blends an even pace with smootherstep, which starts and ends gently. */
function ease(t: number, softness: number): number {
  const smooth = t * t * t * (t * (t * 6 - 15) + 10);
  return t + (smooth - t) * softness;
}
