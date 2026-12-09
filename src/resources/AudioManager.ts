/** Shared code: lives in @naskistudios/slot-kit. */
import { sound } from "@pixi/sound";
export { audio, AudioManager, type SoundHandle } from "@naskistudios/slot-kit";

// Until the kit release that does this: @pixi/sound's blur pause resumes sprite regions from a
// wrong offset ("End time is before start time"), and the broken instance then throws on stop().
sound.disableAutoPause = true;
