import testLevel from "../../content/worlds/twilight/levels/test.json";
import { step } from "./core/step";
import { listenForCommands } from "./input/keyboard";
import { createGameState, parseLevel } from "./levels/level";
import { createRenderer } from "./render/renderer";

export type Game = {
  dispose(): void;
};

/** Starts the game in `container`. Call dispose to stop it and free its resources. */
export function createGame(container: HTMLElement): Game {
  const level = parseLevel(testLevel, "twilight/levels/test.json");
  let state = createGameState(level);

  const renderer = createRenderer(
    container,
    level.blocks.map((block) => block.pos),
  );
  renderer.render(state);

  const stopListening = listenForCommands(window, (command) => {
    state = step(state, command).state;
    renderer.render(state);
  });

  return {
    dispose() {
      stopListening();
      renderer.dispose();
    },
  };
}
