# Sol Heredit and Ocellus trainers

[**Play Sol Heredit**](https://x0xp.github.io/ColosseumTrainer/) · [**Play Ocellus Phase 4**](https://x0xp.github.io/ColosseumTrainer/ocellus/)

Two Old School RuneScape encounters you can practise in your browser. Jump straight to the Sol phase that ends your Colosseum runs, or learn when to cross the flooded floor in the Fractured Archive.

## Sol Heredit: practise a specific attack

Open **Attack sequences** in the controls and choose what Sol can use. If spears and shields are giving you trouble, leave those on and turn off **Triple Parry** and **Grapple**. Right-click Sol to jump to the phase you want. After the fight, compare **Spears dodged** with **Shields dodged** to see which one to practise next.

Working on the waves before Sol instead? Open [Colosseum Waves](https://x0xp.github.io/ColosseumTrainer/waves.html), choose a wave and press **Start**.

## Ocellus: learn the floor, then add the fight

Start with the floor: move **out** of the five-by-five centre for the inner void and **into** the ring around Ocellus for the outer void. In a normal attempt you'll also dodge marked explosions, recover lifeforce fragments, switch protection prayers and attack Void Rifts before their yellow charge bars fill. This experimental trainer covers **Phase 4 only**; timings and interactions are still being checked against the live encounter.

**Optional tutorial.** If your build shows **Tutorial** in the arena, open it and choose any of the ten drills. Try **Inner void** and **Outer void** first, then **Recover lifeforce**: stand on the fragment when it turns solid and watch for the green heal. Other drills cover explosions, the outer fragment, three protection prayers, rifts and switching attack style against Deflect Range. The trainer checks what you do with the normal movement, gear and prayer controls.

Opening the lesson list pauses your attempt; closing it without choosing a drill resumes it. Starting or retrying a drill resets the arena. Use **Exit tutorial** during a drill or **Back to normal fight** after it to start a fresh Phase 4 attempt.

## Run the trainers locally

| Trainer | Setup |
| --- | --- |
| Sol (Node.js 20) | Follow the [cache asset setup](assets.md#local-setup) for the matching SDK and reader. From the configured trainer checkout, run `npm run assets`, then `npm run start`. |
| Ocellus (Node.js 22) | Follow the [Ocellus build instructions](OCELLUS_DEVELOPMENT.md#development) for its pinned SDK and cache reader. After building, run `python3 -m http.server 8000 --directory dist` and open `http://127.0.0.1:8000/`. |

Both encounters are developed for `main`. The [GitHub Pages workflow](.github/workflows/publish-x0xp.yml) builds them from the same commit with their own dependencies, tests Ocellus in Chromium, and packages one site with Sol at the root and Ocellus at `/ocellus/`.

## Credits and licence

[Supalosa created the original ColosseumTrainer](https://github.com/Supalosa/ColosseumTrainer), including its engine and encounter logic. x0XP maintains this project independently. Sol's in-game credits also recognise Tesla Owner for engine work, KiwiIskadda for detailed feedback, Syndra, Varadium, ro0bo and zyth for early testing and feedback, and kattykoo for Colosseum tips.

The Ocellus encounter was implemented independently. [Julian-Dasilva's ArchiveOcellusTrainer](https://github.com/Julian-Dasilva/ArchiveOcellusTrainer) and its timing research from RuneLite fight logs and community footage informed the mechanics; the reference trainer is not a runtime dependency. See the [research notes](OCELLUS_DEVELOPMENT.md#research-and-attribution).

The original project's [GNU General Public License v3.0](LICENSE) and copyright notices are retained. RuneScape and its game assets belong to Jagex. This is an unofficial fan project, not affiliated with Jagex.
