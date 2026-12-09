import { describe, expect, it } from "vitest";
import { listenToMenuKeys, menuActionFor, nextFocus } from "@/app/menuKeys";

function key(code: string, extra: Partial<KeyboardEventInit> = {}) {
  return {
    code,
    repeat: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...extra,
  };
}

describe("nextFocus", () => {
  it("should move to the next button, and from the last back to the first", () => {
    expect(nextFocus(0, 2, 1)).toBe(1);
    expect(nextFocus(1, 2, 1)).toBe(0);
  });

  it("should move to the previous button, and from the first round to the last", () => {
    expect(nextFocus(1, 2, -1)).toBe(0);
    expect(nextFocus(0, 2, -1)).toBe(1);
  });

  it("should start from the first button going on, and from the last going back, when no button has focus", () => {
    expect(nextFocus(undefined, 2, 1)).toBe(0);
    expect(nextFocus(undefined, 2, -1)).toBe(1);
  });
});

describe("menuActionFor", () => {
  it.each([
    ["ArrowUp", "previous"],
    ["ArrowLeft", "previous"],
    ["KeyW", "previous"],
    ["KeyA", "previous"],
    ["ArrowDown", "next"],
    ["ArrowRight", "next"],
    ["KeyS", "next"],
    ["KeyD", "next"],
  ])("should move focus with %s (%s)", (code, action) => {
    expect(menuActionFor(key(code))).toBe(action);
  });

  it.each(["Enter", "NumpadEnter", "Space"])(
    "should choose the focused button with %s",
    (code) => {
      expect(menuActionFor(key(code))).toBe("choose");
    },
  );

  it("should close the menu with Esc", () => {
    expect(menuActionFor(key("Escape"))).toBe("close");
  });

  it("should ignore repeated presses from a held key, such as a W held into the pause", () => {
    expect(menuActionFor(key("KeyW", { repeat: true }))).toBeUndefined();
  });

  it.each(["ctrlKey", "altKey", "metaKey"])(
    "should leave keys with %s to the browser, so that Ctrl+W still closes the tab",
    (modifier) => {
      expect(menuActionFor(key("KeyW", { [modifier]: true }))).toBeUndefined();
    },
  );
});

describe("listenToMenuKeys", () => {
  /**
   * The menu's listener, then the game's. In the browser the menu listens in the capture
   * phase on the window, which runs before the game's listener there.
   */
  function listen(target: EventTarget) {
    const actions: string[] = [];
    const reachedGame: string[] = [];
    const stop = listenToMenuKeys(target, (action) => actions.push(action));
    target.addEventListener("keydown", (event) =>
      reachedGame.push((event as KeyboardEvent).code),
    );
    return { actions, reachedGame, stop };
  }

  function press(target: EventTarget, code: string) {
    const event = Object.assign(
      new Event("keydown", { cancelable: true }),
      key(code),
    );
    target.dispatchEvent(event);
    return event;
  }

  it("should act on menu keys and keep them from the game and from scrolling the page", () => {
    const target = new EventTarget();
    const { actions, reachedGame } = listen(target);

    const pressed = ["ArrowDown", "KeyW", "Space", "Escape"].map((code) =>
      press(target, code),
    );

    expect(actions).toEqual(["next", "previous", "choose", "close"]);
    expect(reachedGame).toEqual([]);
    expect(pressed.every((event) => event.defaultPrevented)).toBe(true);
  });

  it("should leave keys typed into the tuning panel or a text field to it", () => {
    // Stands in for a DOM element inside the panel.
    class PanelElement extends EventTarget {
      closest(selectors: string) {
        return selectors.split(", ").includes(".lil-gui") ? this : null;
      }
    }
    const element = new PanelElement();
    const { actions } = listen(element);

    const arrow = press(element, "ArrowUp");

    expect(actions).toEqual([]);
    expect(arrow.defaultPrevented).toBe(false);
  });

  it("should let other keys through to the game, and stop catching keys once the menu closes", () => {
    const target = new EventTarget();
    const { actions, reachedGame, stop } = listen(target);

    press(target, "KeyQ");
    stop();
    const space = press(target, "Space");

    expect(actions).toEqual([]);
    expect(reachedGame).toEqual(["KeyQ", "Space"]);
    expect(space.defaultPrevented).toBe(false);
  });
});
