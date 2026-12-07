import { z } from "zod";
import { createBlockSet } from "@/game/core/blocks";
import { sameFace, type Face } from "@/game/core/items";
import {
  DIRECTIONS,
  move,
  opposite,
  type Direction,
  type Vec3,
} from "@/game/core/direction";
import type { GameState } from "@/game/core/step";
import { parseOrThrow } from "./parse";

const position = z.tuple([z.int(), z.int(), z.int()]);
const direction = z.enum(DIRECTIONS);
const face = z.strictObject({ pos: position, face: direction });

export const levelSchema = z
  .strictObject({
    id: z.string().min(1),
    version: z.literal(1),
    blocks: z.array(z.strictObject({ pos: position })),
    start: z.strictObject({ pos: position, up: direction, forward: direction }),
    // Only keys for now; other item types are rejected until they exist.
    items: z
      .array(z.strictObject({ type: z.literal("key"), ...face.shape }))
      .default([]),
    exit: face,
  })
  // Zod skips these rules when the structure is wrong (for example a missing field), so they can
  // rely on every field being present.
  .superRefine((level, ctx) => {
    const firstIndexByPos = new Map<string, number>();
    level.blocks.forEach(({ pos }, i) => {
      const key = formatPos(pos);
      const first = firstIndexByPos.get(key);
      if (first === undefined) {
        firstIndexByPos.set(key, i);
      } else {
        ctx.addIssue({
          code: "custom",
          path: ["blocks", i, "pos"],
          message: `duplicate block at ${key} (same as blocks[${first}])`,
        });
      }
    });

    const blocks = createBlockSet(level.blocks.map((block) => block.pos));
    const { start } = level;

    // Something can only rest on a face of a block that exists, and that no block covers.
    const checkFreeFace = (
      pos: Vec3,
      face: Direction,
      path: (string | number)[],
      faceField: string,
    ) => {
      if (!blocks.has(pos)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "pos"],
          message: `no block at ${formatPos(pos)}`,
        });
      }
      const covering = move(pos, face);
      if (blocks.has(covering)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, faceField],
          message: `the "${face}" face of ${formatPos(pos)} is covered by the block at ${formatPos(covering)}`,
        });
      }
    };

    checkFreeFace(start.pos, start.up, ["start"], "up");
    checkFreeFace(level.exit.pos, level.exit.face, ["exit"], "face");

    // Nothing may sit where the ball starts: it would be taken or reached before the first move.
    const startFace: Face = { pos: start.pos, face: start.up };
    if (sameFace(level.exit, startFace)) {
      ctx.addIssue({
        code: "custom",
        path: ["exit"],
        message: "must not be on the start face",
      });
    }

    level.items.forEach((item, i) => {
      checkFreeFace(item.pos, item.face, ["items", i], "face");
      const first = level.items.findIndex((other) => sameFace(other, item));
      if (first !== i) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i],
          message: `a key is already on this face (items[${first}])`,
        });
      }
      if (sameFace(item, level.exit)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i],
          message: "must not be on the exit's face",
        });
      }
      if (sameFace(item, startFace)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i],
          message: "must not be on the start face",
        });
      }
    });

    if (start.forward === start.up || start.forward === opposite(start.up)) {
      ctx.addIssue({
        code: "custom",
        path: ["start", "forward"],
        message: `must be perpendicular to start.up ("${start.up}")`,
      });
    }
  });

function formatPos(pos: readonly number[]): string {
  return `[${pos.join(", ")}]`;
}

export type Level = z.infer<typeof levelSchema>;

export function parseLevel(data: unknown, source: string): Level {
  return parseOrThrow(levelSchema, data, `level "${source}"`);
}

export function createGameState(level: Level): GameState {
  return {
    ball: level.start,
    blocks: createBlockSet(level.blocks.map((block) => block.pos)),
    keysLeft: level.items.map(({ pos, face }) => ({ pos, face })),
    exit: level.exit,
  };
}
