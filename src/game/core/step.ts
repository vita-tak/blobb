import type { BlockSet } from "./blocks";
import { cross, move, opposite, type Direction, type Vec3 } from "./direction";

/** `pos` is the block the ball rests on; `up` names the face of that block it rests on. */
export type Ball = {
  readonly pos: Vec3;
  readonly up: Direction;
  readonly forward: Direction;
};

export type GameState = {
  readonly ball: Ball;
  readonly blocks: BlockSet;
};

export type Command = "forward" | "turnLeft" | "turnRight" | "turnAround";

/** Describes what a step did, so render and audio can show it without re-deriving the rules. */
export type GameEvent =
  { type: "roll"; kind: RollKind } | { type: "turn"; turn: TurnKind };

export type RollKind = "flat" | "outerEdge" | "innerCorner";
export type TurnKind = "left" | "right" | "around";

export type StepResult = {
  state: GameState;
  events: GameEvent[];
};

export function step(state: GameState, command: Command): StepResult {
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
  }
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
  return { state: { ...state, ball }, events: [{ type: "roll", kind }] };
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
