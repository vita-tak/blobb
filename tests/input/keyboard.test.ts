import { describe, expect, it } from "vitest";
import { commandFor, listenToKeyboard } from "@/game/input/keyboard";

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
    ["Space", "jump"],
  ])("should map %s to %s", (code, command) => {
    expect(commandFor(key(code))).toBe(command);
  });

  it.each(["KeyQ", "KeyE", "ArrowUp", "Escape"])(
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

describe("listenToKeyboard", () => {
  function dispatch(target: EventTarget, type: string, code: string) {
    target.dispatchEvent(Object.assign(new Event(type), key(code)));
  }

  function record() {
    const received: string[] = [];
    const handlers = {
      press: (command: string) => received.push(`press ${command}`),
      release: (command: string) => received.push(`release ${command}`),
      releaseAll: () => received.push("releaseAll"),
      pressLook: (key: string) => received.push(`look ${key}`),
      releaseLook: (key: string) => received.push(`stop looking ${key}`),
      togglePause: () => received.push("togglePause"),
    };
    return { received, handlers };
  }

  it("should send commands to the listener until it stops listening", () => {
    const target = new EventTarget();
    const { received, handlers } = record();

    const stopListening = listenToKeyboard(target, handlers);
    dispatch(target, "keydown", "KeyW");
    dispatch(target, "keydown", "KeyQ");
    dispatch(target, "keydown", "KeyD");
    stopListening();
    dispatch(target, "keydown", "KeyW");

    expect(received).toEqual(["press forward", "press turnRight"]);
  });

  it("should report released keys", () => {
    const target = new EventTarget();
    const { received, handlers } = record();

    listenToKeyboard(target, handlers);
    dispatch(target, "keydown", "KeyW");
    dispatch(target, "keyup", "KeyW");

    expect(received).toEqual(["press forward", "release forward"]);
  });

  it("should release all keys when the window loses focus", () => {
    const target = new EventTarget();
    const { received, handlers } = record();

    listenToKeyboard(target, handlers);
    dispatch(target, "keydown", "KeyW");
    target.dispatchEvent(new Event("blur"));

    expect(received).toEqual(["press forward", "releaseAll"]);
  });

  it.each([".lil-gui", "input"])(
    "should ignore keys typed into the tuning panel or a text field (%s)",
    (selector) => {
      // Stands in for a DOM element inside the panel or a text field.
      class FakeElement extends EventTarget {
        closest(selectors: string) {
          return selectors.split(", ").includes(selector) ? this : null;
        }
      }
      const element = new FakeElement();
      const { received, handlers } = record();

      listenToKeyboard(element, handlers);
      dispatch(element, "keydown", "KeyW");
      dispatch(element, "keyup", "KeyW");

      expect(received).toEqual(["release forward"]);
    },
  );

  it("should report held and released arrows, ignoring repeats from a held arrow", () => {
    const target = new EventTarget();
    const { received, handlers } = record();

    listenToKeyboard(target, handlers);
    dispatch(target, "keydown", "ArrowLeft");
    target.dispatchEvent(
      Object.assign(new Event("keydown"), key("ArrowLeft", { repeat: true })),
    );
    dispatch(target, "keyup", "ArrowLeft");

    expect(received).toEqual(["look left", "stop looking left"]);
  });

  it("should stop arrow keys from scrolling the page", () => {
    const target = new EventTarget();
    const { handlers } = record();
    listenToKeyboard(target, handlers);

    const arrow = Object.assign(
      new Event("keydown", { cancelable: true }),
      key("ArrowDown"),
    );
    target.dispatchEvent(arrow);

    expect(arrow.defaultPrevented).toBe(true);
  });

  it("should stop Space from scrolling the page", () => {
    const target = new EventTarget();
    const { handlers } = record();
    listenToKeyboard(target, handlers);

    const space = Object.assign(
      new Event("keydown", { cancelable: true }),
      key("Space"),
    );
    target.dispatchEvent(space);

    expect(space.defaultPrevented).toBe(true);
  });

  it("should report Esc as a pause toggle, ignoring repeats and Esc with a modifier", () => {
    const target = new EventTarget();
    const { received, handlers } = record();

    listenToKeyboard(target, handlers);
    dispatch(target, "keydown", "Escape");
    target.dispatchEvent(
      Object.assign(new Event("keydown"), key("Escape", { repeat: true })),
    );
    target.dispatchEvent(
      Object.assign(new Event("keydown"), key("Escape", { ctrlKey: true })),
    );
    dispatch(target, "keyup", "Escape");
    dispatch(target, "keydown", "Escape");

    expect(received).toEqual(["togglePause", "togglePause"]);
  });

  it("should ignore Esc typed into the tuning panel", () => {
    class PanelElement extends EventTarget {
      closest(selectors: string) {
        return selectors.split(", ").includes(".lil-gui") ? this : null;
      }
    }
    const element = new PanelElement();
    const { received, handlers } = record();

    listenToKeyboard(element, handlers);
    dispatch(element, "keydown", "Escape");

    expect(received).toEqual([]);
  });
});
