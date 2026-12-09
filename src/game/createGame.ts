import twilightWorld from "../../content/worlds/twilight/world.json";
import testLevel from "../../content/worlds/twilight/levels/test.json";
import { isComplete, isExitOpen } from "./core/step";
import { createControls } from "./input/controls";
import { listenToKeyboard } from "./input/keyboard";
import { createGameState, parseLevel } from "./levels/level";
import { nextLevel, parseWorld } from "./levels/world";
import { BALL_RADIUS } from "./render/placeholders";
import { createPlayer } from "./render/player";
import { createRenderer } from "./render/renderer";
import { DEFAULT_TUNING, type Tuning } from "./render/tuning";

// Level files are imported at build time, so each level in the level order needs an entry here.
const TWILIGHT_LEVELS: Record<string, unknown> = { test: testLevel };

export type Game = {
  dispose(): void;
};

export type GameEvents = {
  /** Called at the start and whenever the ball collects a key or the level restarts. */
  onKeysChange(collected: number, total: number): void;
  onWorldComplete(): void;
};

/** Starts the game in `container`. Call dispose to stop it and free its resources. */
export function createGame(container: HTMLElement, events: GameEvents): Game {
  const world = parseWorld(twilightWorld, "twilight/world.json");
  const levelName = world.levels[0];
  const levelFile = `twilight/levels/${levelName}.json`;
  const level = parseLevel(TWILIGHT_LEVELS[levelName], levelFile);
  const keyCount = level.items.length;

  // One shared object, so changes in the tuning panel take effect at once.
  const tuning: Tuning = { ...DEFAULT_TUNING };
  const controls = createControls(tuning);
  const player = createPlayer(
    createGameState(level),
    controls,
    tuning,
    BALL_RADIUS,
  );

  let collected = 0;
  events.onKeysChange(collected, keyCount);
  let completed = false;

  const renderer = createRenderer(
    container,
    {
      blocks: level.blocks.map((block) => block.pos),
      crumbling: level.blocks
        .filter((block) => block.type === "crumbling")
        .map((block) => block.pos),
      spikes: level.hazards,
      keys: level.items,
      exit: level.exit,
    },
    tuning,
    (dt, time) => {
      player.update(dt, time);
      const { arrived } = player;
      const keysLeft = arrived.keysLeft ?? [];

      if (keyCount - keysLeft.length !== collected) {
        collected = keyCount - keysLeft.length;
        events.onKeysChange(collected, keyCount);
      }
      if (!completed && isComplete(arrived)) {
        completed = true;
        const next = nextLevel(world, levelName);
        if (next !== undefined) {
          throw new Error(
            `Moving on to the next level ("${next}") is not supported yet`,
          );
        }
        events.onWorldComplete();
      }

      return {
        ...player.view(),
        look: controls.look(),
        blocks: player.state.blocks,
        keysLeft,
        exitOpen: isExitOpen(arrived),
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
