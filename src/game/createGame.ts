import testLevel from "../../content/worlds/twilight/levels/test.json";
import { createControls } from "./input/controls";
import { listenToKeyboard } from "./input/keyboard";
import { createGameState, parseLevel } from "./levels/level";
import { BALL_RADIUS } from "./render/placeholders";
import { createPlayer } from "./render/player";
import { createRenderer } from "./render/renderer";
import { DEFAULT_TUNING, type Tuning } from "./render/tuning";

export type Game = {
  dispose(): void;
};

/** Starts the game in `container`. Call dispose to stop it and free its resources. */
export function createGame(container: HTMLElement): Game {
  const level = parseLevel(testLevel, "twilight/levels/test.json");
  // One shared object, so changes in the tuning panel take effect at once.
  const tuning: Tuning = { ...DEFAULT_TUNING };
  const controls = createControls(tuning);
  const player = createPlayer(
    createGameState(level),
    controls,
    tuning,
    BALL_RADIUS,
  );

  const renderer = createRenderer(
    container,
    level.blocks.map((block) => block.pos),
    tuning,
    (dt, time) => {
      player.update(dt, time);
      return {
        ...player.view(),
        look: controls.look(),
        blocks: player.state.blocks,
      };
    },
  );

  // The same clock as the animation loop, so hold times are measured consistently.
  const now = () => performance.now() / 1000;
  const stopListening = listenToKeyboard(window, {
    press: (command) => controls.press(command, now()),
    release: (command) => controls.release(command),
    releaseAll: () => controls.releaseAll(),
    pressLook: (key) => controls.pressLook(key),
    releaseLook: (key) => controls.releaseLook(key),
  });

  let disposed = false;
  let closeTuningPanel: (() => void) | undefined;
  if (process.env.NODE_ENV === "development") {
    // Loaded on demand, so lil-gui is never part of a production build.
    void import("./render/tuningPanel").then(({ openTuningPanel }) => {
      if (!disposed) closeTuningPanel = openTuningPanel(tuning);
    });
  }

  return {
    dispose() {
      disposed = true;
      closeTuningPanel?.();
      stopListening();
      renderer.dispose();
    },
  };
}
