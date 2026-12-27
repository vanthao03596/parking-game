import './ui/style.css';
import { Haptics, Sound } from './audio/audio.ts';
import type { LevelPack } from './core/types.ts';
import levels from './data/levels.json' with { type: 'json' };
import { Game } from './game/game.ts';
import { PlayLog } from './game/log.ts';
import { SaveFile, testerId } from './game/storage.ts';
import { Ui } from './ui/ui.ts';
import { Stage } from './view/stage.ts';
import { World } from './view/world.ts';

async function boot(): Promise<void> {
  const app = document.getElementById('app')!;
  const probe = document.createElement('div');
  probe.id = 'probe';
  app.append(probe);

  const player = testerId(location.search);
  const save = new SaveFile(player);
  const log = new PlayLog(player);
  const sound = new Sound();
  const haptics = new Haptics();
  sound.enabled = save.data.sound;
  haptics.enabled = save.data.vibration;

  let game: Game;
  const ui = new Ui({
    press: () => { sound.unlock(); sound.click(); haptics.buzz(10); },
    help: () => game.openHelp(),
    levels: () => game.openLevels(),
    retry: () => game.retry(),
    sound: () => {
      sound.enabled = save.data.sound = !save.data.sound;
      ui.setToggle('sound', sound.enabled);
      save.write();
      sound.click();
    },
    vibration: () => {
      haptics.enabled = save.data.vibration = !save.data.vibration;
      ui.setToggle('vibration', haptics.enabled);
      save.write();
      haptics.buzz(30);
    },
  });
  ui.setToggle('sound', sound.enabled);
  ui.setToggle('vibration', haptics.enabled);

  // Shop signs are painted with the game font, so it has to be there first. Then let the splash draw once.
  await Promise.all([document.fonts.load('800 46px "Baloo 2 Variable"', 'PHO'), document.fonts.load('800 46px "Baloo 2 Variable"', 'Ổ')]).catch(() => undefined);
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  let stage: Stage;
  try {
    stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
  } catch {
    ui.fail('Máy này chưa bật WebGL nên chưa chơi được.');
    return;
  }
  const world = new World(stage, {
    sound: (name, step = 0) => { if (name === 'fall' || name === 'land') sound[name](step); else sound[name](); },
    shout: (text, x, y) => ui.shout(text, x, y),
    boarded: () => game.boarded(),
    toppled: () => game.toppled(),
    noTopplesLeft: () => ui.flashTopples(),
    convoy: (color) => ui.convoy(color),
  });
  const serial = String([...player].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9000, 7) + 1000);
  game = new Game({ app, stage, world, ui, sound, haptics, save, log, pack: levels as LevelPack, serial });
  game.begin();

  let last = 0;
  let frame = 0;
  const loop = (now: number): void => {
    frame = requestAnimationFrame(loop);
    const ms = last ? now - last : 16;
    last = now;
    stage.watchFrameTime(ms);
    // Work out in the gaps between frames whether the level can still be won.
    game.session.think(2.5);
    world.tick(Math.min(ms / 1000, 0.1));
  };
  frame = requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (document.hidden) sound.pause(); else frame = requestAnimationFrame(loop);
  });

  let size = `${app.clientWidth}x${app.clientHeight}`;
  new ResizeObserver(() => {
    const next = `${app.clientWidth}x${app.clientHeight}`;
    if (next === size || app.clientWidth === 0) return;
    size = next;
    game.relayout();
  }).observe(app);
  document.getElementById('view')!.addEventListener('webglcontextrestored', () => { stage.relight(); });

  ui.hideSplash();
  // A small window for automated tests, only when asked for in the address.
  if (new URLSearchParams(location.search).has('test')) Object.assign(window, { doCaDan: { game, world, stage, save, log, sound, haptics } });
}

void boot();
