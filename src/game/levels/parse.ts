import type { z } from "zod";

/**
 * Parses data with a schema and throws one readable error listing every problem,
 * so a mistake in a hand-written file can be fixed without guessing.
 */
export function parseOrThrow<T>(
  schema: z.ZodType<T>,
  data: unknown,
  description: string,
): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  const lines = result.error.issues.map((issue) =>
    issue.path.length > 0
      ? `- ${formatPath(issue.path)}: ${issue.message}`
      : `- ${issue.message}`,
  );
  throw new Error([`Invalid ${description}:`, ...lines].join("\n"));
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((key, i) =>
      typeof key === "number"
        ? `[${key}]`
        : `${i > 0 ? "." : ""}${String(key)}`,
    )
    .join("");
}
