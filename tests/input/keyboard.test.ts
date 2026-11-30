import { describe, expect, it } from "vitest";
import { commandFor, listenForCommands } from "@/game/input/keyboard";

function key(
  code: string,
  extra: Partial<Parameters<typeof commandFor>[0]> = {},
) {
  return {
    code,
    repeat: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...extra,
  };
}

describe("commandFor", () => {
  it.each([
    ["KeyW", "forward"],
    ["KeyA", "turnLeft"],
    ["KeyS", "turnAround"],
    ["KeyD", "turnRight"],
  ])("should map %s to %s", (code, command) => {
    expect(commandFor(key(code))).toBe(command);
  });

  it.each(["KeyQ", "Space", "ArrowUp", "Escape"])(
    "should ignore other keys (%s)",
    (code) => {
      expect(commandFor(key(code))).toBeUndefined();
    },
  );

  it("should ignore repeated key presses from a held key", () => {
    expect(commandFor(key("KeyW", { repeat: true }))).toBeUndefined();
  });

  it.each(["ctrlKey", "altKey", "metaKey"] as const)(
    "should ignore keys pressed with Ctrl, Alt or Cmd (%s)",
    (modifier) => {
      expect(commandFor(key("KeyW", { [modifier]: true }))).toBeUndefined();
    },
  );
});

describe("listenForCommands", () => {
  function pressKey(target: EventTarget, code: string) {
    target.dispatchEvent(Object.assign(new Event("keydown"), key(code)));
  }

  it("should send commands to the listener until it stops listening", () => {
    const target = new EventTarget();
    const received: string[] = [];

    const stopListening = listenForCommands(target, (command) =>
      received.push(command),
    );
    pressKey(target, "KeyW");
    pressKey(target, "KeyQ");
    pressKey(target, "KeyD");
    stopListening();
    pressKey(target, "KeyW");

    expect(received).toEqual(["forward", "turnRight"]);
  });
});
