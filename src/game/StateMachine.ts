/**
 * A tiny finite-state machine for the game flow (same kernel as instant-cave
 * and Gannicus).
 *
 * States are registered by key and reference each other by key (never by
 * importing the concrete classes), so there are no circular deps. Each state
 * owns its own subscriptions + timers: it wires them up in `enter()` and tears
 * them down in `exit()`. A transition is `current.exit()` → `next.enter()`.
 *
 * Branch logic lives inside the states (they call `fsm.go(...)` based on the
 * shared GameContext); GameScene only registers the states and starts the flow.
 */

/**
 * Every state key in the flow.
 *
 *   Boot → Idle ─► Spinning ─► Stopping ─► CollectCoins ─► Win ─► CollectScatters ─► RoundEnd ─► Idle
 *                                                                                      │
 *                                     BonusIntro ◄─────────────────────────────────────┘ (MAIN_TO_HOLD)
 *                                         └─► BonusSpin ⟲ (one respin per request) ─► BonusOutro ─► Idle
 */
import { StateMachine as KitStateMachine } from "@naskistudios/slot-kit";

export const S = {
  Boot: "boot",
  Idle: "idle",
  Spinning: "spinning",
  Stopping: "stopping",
  CollectCoins: "collectCoins",
  Win: "win",
  CollectScatters: "collectScatters",
  RoundEnd: "roundEnd",
  BonusIntro: "bonusIntro",
  BonusSpin: "bonusSpin",
  BonusOutro: "bonusOutro",
} as const;

export type StateKey = (typeof S)[keyof typeof S];

export type { State } from "@naskistudios/slot-kit";

/** The flow machine of this game: the shared kernel over this game's state keys. */
export class StateMachine extends KitStateMachine<StateKey> {}
