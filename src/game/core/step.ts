import { firstBlockFrom, type BlockSet } from "./blocks";
import { cross, move, opposite, type Direction, type Vec3 } from "./direction";
import { sameFace, type Face } from "./items";

/** `pos` is the block the ball rests on; `up` names the face of that block it rests on. */
export type Ball = {
  readonly pos: Vec3;
  readonly up: Direction;
  readonly forward: Direction;
};

export type GameState = {
  readonly ball: Ball;
  readonly blocks: BlockSet;
  /** Keys not collected yet. Left out when the level has none. */
  readonly keysLeft?: readonly Face[];
  /** Opens when no keys are left. A state without one cannot be completed. */
  readonly exit?: Face;
  /** Faces with spikes on blocks still standing. Left out when the level has none. */
  readonly spikes?: readonly Face[];
  /** Crumbling blocks still standing. Left out when the level has none. */
  readonly crumbling?: BlockSet;
};

export type Command =
  | "forward"
  | "turnLeft"
  | "turnRight"
  | "turnAround"
  // A jump forward (the case table in docs/game-design.md) or a jump straight up.
  | "jump"
  | "jumpUp";

/** Describes what a step did, so render and audio can show it without re-deriving the rules. */
export type GameEvent =
  | { type: "roll"; kind: RollKind }
  | { type: "turn"; turn: TurnKind }
  | { type: "jump"; kind: JumpKind }
  // Nothing to land on or attach to: the ball falls and the level restarts.
  | { type: "fall" }
  | { type: "key" }
  // The last key was collected.
  | { type: "exitOpen" }
  | { type: "complete" }
  // The ball came to rest on spikes: the level restarts.
  | { type: "spikes" }
  // A crumbling block fell (see `crumble`).
  | { type: "crumble" }
  // The block under the ball fell, and the ball dropped one level onto the block below it.
  | { type: "drop" };

export type RollKind = "flat" | "outerEdge" | "innerCorner";
export type TurnKind = "left" | "right" | "around";
export type JumpKind = "land" | "wall" | "ceiling" | "up";

export type StepResult = {
  state: GameState;
  events: GameEvent[];
};

export function step(state: GameState, command: Command): StepResult {
  if (isComplete(state) || isOnSpikes(state)) return { state, events: [] };
  const { ball } = state;
  switch (command) {
    case "forward":
      return rollForward(state);
    case "turnLeft":
      return turn(state, cross(ball.up, ball.forward), "left");
    case "turnRight":
      return turn(state, cross(ball.forward, ball.up), "right");
    case "turnAround":
      return turn(state, opposite(ball.forward), "around");
    case "jump":
      return jump(state);
    case "jumpUp":
      return jumpUp(state);
  }
}

// The jump rules in docs/game-design.md. The arc reaches one tile up and lands two tiles
// ahead; the first surface it reaches wins, so cells one tile ahead are checked before
// cells two tiles ahead, and walls and ceilings before the landing.
function jump(state: GameState): StepResult {
  const { ball, blocks } = state;
  // The cell `f` tiles forward and `h` tiles up from the ball's block.
  const cell = (f: number, h: number) =>
    moveTimes(moveTimes(ball.pos, ball.forward, f), ball.up, h);
  const ontoWall = (pos: Vec3) =>
    jumped(
      state,
      { pos, up: opposite(ball.forward), forward: ball.up },
      "wall",
    );
  // Under a ceiling up is turned upside down, and forward keeps its direction in the world.
  const ontoCeiling = (pos: Vec3) =>
    jumped(state, { ...ball, pos, up: opposite(ball.up) }, "ceiling");

  if (blocks.has(cell(1, 1))) {
    // The second block from the floor, or else the lowest one. The ball can only reach the
    // second block if the tile above it is free.
    const reachesSecond = blocks.has(cell(1, 2)) && !blocks.has(cell(0, 2));
    return ontoWall(reachesSecond ? cell(1, 2) : cell(1, 1));
  }
  if (blocks.has(cell(1, 2))) {
    return ontoCeiling(cell(1, 2));
  }
  if (blocks.has(cell(2, 1))) {
    return ontoWall(blocks.has(cell(2, 2)) ? cell(2, 2) : cell(2, 1));
  }
  if (blocks.has(cell(2, 2))) {
    return ontoCeiling(cell(2, 2));
  }
  if (blocks.has(cell(2, 0))) {
    return jumped(state, { ...ball, pos: cell(2, 0) }, "land");
  }
  // With no floor two tiles ahead the ball carries on down, however deep: first below the tile
  // two ahead, then below the tile just ahead, starting with that tile's own floor.
  const down = opposite(ball.up);
  const below =
    firstBlockFrom(blocks, cell(2, -1), down) ??
    firstBlockFrom(blocks, cell(1, 0), down);
  if (below) return jumped(state, { ...ball, pos: below }, "land");
  return { state, events: [{ type: "fall" }] };
}

// Straight up: the ball attaches to a ceiling one tile up, the same reach as a jump forward,
// or else lands on the same tile.
function jumpUp(state: GameState): StepResult {
  const { ball, blocks } = state;
  const above = moveTimes(ball.pos, ball.up, 2);
  if (blocks.has(above)) {
    return jumped(
      state,
      { ...ball, pos: above, up: opposite(ball.up) },
      "ceiling",
    );
  }
  return jumped(state, ball, "up");
}

function jumped(state: GameState, ball: Ball, kind: JumpKind): StepResult {
  return arrive({ ...state, ball }, [{ type: "jump", kind }]);
}

/** Moves `count` steps along `direction`, or backwards along it when `count` is negative. */
function moveTimes(pos: Vec3, direction: Direction, count: number): Vec3 {
  const step = count < 0 ? opposite(direction) : direction;
  let result = pos;
  for (let i = 0; i < Math.abs(count); i++) result = move(result, step);
  return result;
}

// Checked in this order, so a wall wins over the floor in front of it and a roll is never blocked.
function rollForward(state: GameState): StepResult {
  const { ball, blocks } = state;
  const wall = move(move(ball.pos, ball.up), ball.forward);
  const ahead = move(ball.pos, ball.forward);

  // A block at the ball's own height: the ball attaches to the face turned towards it, without
  // leaving the empty cell it is in.
  if (blocks.has(wall)) {
    return roll(
      state,
      { pos: wall, up: opposite(ball.forward), forward: ball.up },
      "innerCorner",
    );
  }
  if (blocks.has(ahead)) {
    return roll(state, { ...ball, pos: ahead }, "flat");
  }
  // Nothing ahead: the ball rolls over the edge onto the front face of its own block.
  return roll(
    state,
    { pos: ball.pos, up: ball.forward, forward: opposite(ball.up) },
    "outerEdge",
  );
}

function roll(state: GameState, ball: Ball, kind: RollKind): StepResult {
  return arrive({ ...state, ball }, [{ type: "roll", kind }]);
}

/** The ball has come to rest on a face: whatever sits there takes effect. */
export function arrive(state: GameState, events: GameEvent[]): StepResult {
  const here: Face = { pos: state.ball.pos, face: state.ball.up };
  const keysLeft = state.keysLeft?.filter((key) => !sameFace(key, here));
  if (keysLeft && keysLeft.length < (state.keysLeft?.length ?? 0)) {
    state = { ...state, keysLeft };
    events = [...events, { type: "key" }];
    if (isExitOpen(state) && state.exit) {
      events = [...events, { type: "exitOpen" }];
    }
  }
  if (isComplete(state)) events = [...events, { type: "complete" }];
  if (isOnSpikes(state)) events = [...events, { type: "spikes" }];
  return { state, events };
}

/** Whether the ball rests on a face with spikes. */
export function isOnSpikes({ spikes, ball }: GameState): boolean {
  return (
    spikes?.some((face) => sameFace(face, { pos: ball.pos, face: ball.up })) ??
    false
  );
}

/** The exit opens once every key is collected, so a level without keys has it open from the start. */
export function isExitOpen(state: GameState): boolean {
  return (state.keysLeft?.length ?? 0) === 0;
}

/** The level is complete when the ball rests on the open exit. */
export function isComplete(state: GameState): boolean {
  const { exit, ball } = state;
  return (
    exit !== undefined &&
    isExitOpen(state) &&
    sameFace(exit, { pos: ball.pos, face: ball.up })
  );
}

function turn(
  state: GameState,
  forward: Direction,
  turn: TurnKind,
): StepResult {
  return {
    state: { ...state, ball: { ...state.ball, forward } },
    events: [{ type: "turn", turn }],
  };
}
