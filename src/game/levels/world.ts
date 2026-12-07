import { z } from "zod";
import { parseOrThrow } from "./parse";

export const worldSchema = z.strictObject({
  name: z.string().min(1),
  levels: z
    .array(z.string())
    .min(1, "must list at least one level")
    .superRefine((levels, ctx) => {
      levels.forEach((level, i) => {
        const first = levels.indexOf(level);
        if (first !== i) {
          ctx.addIssue({
            code: "custom",
            path: [i],
            message: `"${level}" is already listed at levels[${first}]`,
          });
        }
      });
    }),
});

export type World = z.infer<typeof worldSchema>;

export function parseWorld(data: unknown, source: string): World {
  return parseOrThrow(worldSchema, data, `world "${source}"`);
}

/** The level after `level` in the level order, or undefined when the world is complete. */
export function nextLevel(world: World, level: string): string | undefined {
  const index = world.levels.indexOf(level);
  if (index === -1) {
    throw new Error(
      `Level "${level}" is not in the level order of world "${world.name}"`,
    );
  }
  return world.levels[index + 1];
}
