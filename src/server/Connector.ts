/**
 * Connector — this game's engine connection. The transport, the round history
 * and the replay queue live in @naskistudios/slot-kit; here the game only names itself
 * and its response shapes.
 */
import { Connector as KitConnector } from "@naskistudios/slot-kit";
import type { InitResponse, SpinResponse } from "./types";
import { guestPlayerId } from "./player";

const DEFAULT_GAME_ID = "3-piggy-pots";

export class Connector extends KitConnector<InitResponse, SpinResponse> {
  constructor() {
    super({ gameId: DEFAULT_GAME_ID, playerId: guestPlayerId() });
  }
}
