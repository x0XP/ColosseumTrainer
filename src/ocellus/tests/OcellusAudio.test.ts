import {
  OCELLUS_AUDIO_KEY, DEFAULT_OCELLUS_AUDIO,
  parseOcellusAudio, readOcellusAudio, saveOcellusAudio,
} from "../OcellusAudio";

describe("Ocellus's own audio settings", () => {
  test("defaults both OSRS sound channels to enabled", () => {
    expect(parseOcellusAudio(null)).toEqual({ effects: true, area: true });
    expect(DEFAULT_OCELLUS_AUDIO).toEqual({ effects: true, area: true });
  });

  test("preserves explicit mute and mixed sound preferences", () => {
    expect(parseOcellusAudio('{"effects":false,"area":false}'))
      .toEqual({ effects: false, area: false });
    expect(parseOcellusAudio('{"effects":false,"area":true}'))
      .toEqual({ effects: false, area: true });
  });

  test("rejects corrupt or nonboolean settings instead of coercing them", () => {
    for (const raw of ['oops', 'null', '[]', '{"effects":"false","area":true}', '{}']) {
      expect(parseOcellusAudio(raw)).toEqual(DEFAULT_OCELLUS_AUDIO);
    }
  });

  test("reads and writes only the Ocellus key, never shared SDK audio", () => {
    const data: Record<string, string> = {
      "osrs-sdk:settings": '{"playsAudio":false,"playsAreaAudio":false}',
    };
    const storage = {
      getItem: jest.fn((key: string) => data[key] ?? null),
      setItem: jest.fn((key: string, value: string) => { data[key] = value; }),
    };
    expect(readOcellusAudio(storage)).toEqual(DEFAULT_OCELLUS_AUDIO);
    saveOcellusAudio(storage, { effects: false, area: true });
    expect(storage.setItem).toHaveBeenCalledWith(
      OCELLUS_AUDIO_KEY, '{"effects":false,"area":true}',
    );
    expect(readOcellusAudio(storage)).toEqual({ effects: false, area: true });
    expect(data["osrs-sdk:settings"]).toBe('{"playsAudio":false,"playsAreaAudio":false}');
  });

  test("keeps the session usable when browser storage is blocked", () => {
    expect(readOcellusAudio({ getItem: () => { throw new Error("blocked"); } }))
      .toEqual(DEFAULT_OCELLUS_AUDIO);
    expect(() => saveOcellusAudio({
      setItem: () => { throw new Error("blocked"); },
    }, { effects: false, area: false })).not.toThrow();
  });
});

import {OCELLUS_SERVER_SOUND_IDS,preloadOcellusServerSounds} from "../OcellusAudio";
import {presentationAt} from "../OcellusPresentation";
import {stageAt} from "../Phase4Rules";

test("all server sound IDs used by every transition style are in the startup preload",()=>{
 const actual=new Set<number>();
 for(const seed of [0,1,5,42])for(let tick=0;tick<128;tick++)
  for(const cue of presentationAt(stageAt(tick),seed).sounds)actual.add(cue.id);
 expect([...actual].sort((a,b)=>a-b)).toEqual([...OCELLUS_SERVER_SOUND_IDS].sort((a,b)=>a-b));
});
test("startup waits for all nine actual decoded buffers including the first random attack",async()=>{
 let finish!:()=>void;
 const slow=new Promise<{length:number}>(resolve=>{finish=()=>resolve({length:22050});});
 const load=jest.fn((id:number)=>id===12572?slow:Promise.resolve({length:22050}));
 let ready=false;
 const pending=preloadOcellusServerSounds(true,load).then(()=>{ready=true;});
 await Promise.resolve();await Promise.resolve();
 expect(load.mock.calls.map(([id])=>id)).toEqual([...OCELLUS_SERVER_SOUND_IDS]);
 expect(ready).toBe(false);
 finish();await pending;expect(ready).toBe(true);
});
test("unsupported WebAudio skips warmup but missing packaged sound rejects readiness",async()=>{
 const load=jest.fn(async()=>null);
 await preloadOcellusServerSounds(false,load);expect(load).not.toHaveBeenCalled();
 await expect(preloadOcellusServerSounds(true,load)).rejects.toThrow("Missing Ocellus server sound buffer");
 await expect(preloadOcellusServerSounds(true,async()=>({length:0}))).rejects.toThrow("Missing Ocellus server sound buffer");
});
