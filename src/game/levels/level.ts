import { z } from "zod";
import { createBlockSet } from "@/game/core/blocks";
import { DIRECTIONS, move, opposite } from "@/game/core/direction";
import type { GameState } from "@/game/core/step";
import { parseOrThrow } from "./parse";

const position = z.tuple([z.int(), z.int(), z.int()]);
const direction = z.enum(DIRECTIONS);

export const levelSchema = z
  .strictObject({
    id: z.string().min(1),
    version: z.literal(1),
    blocks: z.array(z.strictObject({ pos: position })),
    start: z.strictObject({ pos: position, up: direction, forward: direction }),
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

    if (!blocks.has(start.pos)) {
      ctx.addIssue({
        code: "custom",
        path: ["start", "pos"],
        message: `no block at ${formatPos(start.pos)}`,
      });
    }

    const above = move(start.pos, start.up);
    if (blocks.has(above)) {
      ctx.addIssue({
        code: "custom",
        path: ["start", "up"],
        message: `the "${start.up}" face of ${formatPos(start.pos)} is covered by the block at ${formatPos(above)}`,
      });
    }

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
  };
}
