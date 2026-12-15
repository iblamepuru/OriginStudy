# One phone, one misconception, one follow-up

**The opening question**  
“If I hum louder, does the pitch go up? Let's predict it, listen, and see what the tutor should ask me tomorrow.”

## A 90-second demo

Start in a fresh browser profile with the server connected. The default learner, Ravi, has illustrative history. Keep the volume low. The example tone works in a noisy hall. Give the service worker time to finish its first load.

| Time | Show on the phone | What to say |
|---|---|---|
| 0–12 s | Overview → Twin insight | Ravi passed frequency and amplitude, but the model estimates his recall is fading. Here is a two-minute check. |
| 12–28 s | Open Pocket Lab → Use microphone. Hum a steady note, or keep the example. Select **It sounds higher** as a deliberate misconception. | The phone estimates the pitch locally. The graph is a pure tone at that frequency. |
| 28–43 s | Move amplitude from 25% to 50% and tap **Play tone**. Compare peak spacing to the dotted reference. | The wave gets taller. The spacing stays the same. I changed the strength of the sound while keeping pitch fixed. |
| 43–58 s | Try a new example → **Cycles per second** | The flute question checks whether I can apply the idea to a different sound. |
| 58–73 s | Show all three estimates and the next review. Select **View my twin** → **Timeline** → **Versions**. | The first answer lowers the estimate. The second brings it back up. Course mastery stays unchanged. I need a later check without the graph. |
| 73–90 s | Disconnect from the server after the first visit, reopen the app and answer a revision question. Open the offline sound experiment. | A learner can keep practising when connectivity drops. Scoring and saved progress resume when the server is available. Offline answers stay in this session. |

If the recommendation changes, open Pocket Lab via **More**. Only the first completed attempt per experiment each day updates the twin. A fresh demo profile is useful between rehearsals. Use the browser's regular reload for offline practice.

**Second route** — In Aliasing, reduce the sample rate to 1.5 samples per cycle. The dashed slow wave meets the same sample points. The independent question uses a 600 Hz tone sampled at 800 Hz. The alias is 200 Hz. An incorrect response offers a trace to the first missing prerequisite.

**Camera backup** — Under Snap & Learn, keep the first problem, load [this example](snap-test.png), tap **Read text**, inspect the OCR and choose **Check my working**. It should flag step three. Rehearse with the server available so the English recogniser can load.

| Dashboard | Experiment | Result |
|---|---|---|
| ![Ravi's dashboard](dashfinal.png) | ![330 Hz synthetic test tone](experiment.png) | ![Knowledge estimates and follow-up](result.png) |

These screenshots use demo history and a simulated microphone input. The percentages illustrate model behaviour. A school pilot would need to establish whether students retain the concept.

## Why this direction

- [Smart India Hackathon 2025 problem list, SIH25048](https://rec.ac.in/images/Smart-India-Hackathon-2025/Smart-India-Hackathon_Problem-Statements.pdf) lists the Government of Odisha's *Gamified Learning Platform for Rural Education*. Pocket Lab borrows the access challenge. A learner can run a physics experiment using a phone speaker, a simple slider and an optional microphone. The same idea connects school sound lessons to engineering sampling theory. This is an independent prototype.
- [phyphox audio autocorrelation](https://phyphox.org/experiment/audio-autocorrelation/) describes the signal-processing principle behind finding the period of a repeated sound. Noise and competing voices can interfere, which is why the example tone is available.
- [Retrieval practice](https://www.retrievalpractice.org/why-it-works) motivated the separate follow-up question and later revision task. The model treats the immediate result as limited evidence.
- The [Builders Cup](https://iqoobuilderscup.reskilll.com/) gives 60 final points to operation on the phone, use of AI and phone capabilities, and HackTracker performance and integrity. Show a real interaction and the resulting data. Use only actual device readings when presenting performance.

## A small pilot to propose

Offer individual practice free. Test whether a school or coaching centre would pay for teacher-reviewed packs, class reports and support. Start with two classes and the same concepts and time budget. Compare a normal explanation with the experiment, then ask both groups unseen questions the next day and after one week. Rotate groups on the next topic. Record completion, delayed accuracy, teacher preparation minutes, offline failures and cost per active learner. Use consent and anonymous study IDs. Pricing and learning impact are open questions.

For the final device rehearsal, record cold start and time to first pitch in quiet and noisy rooms. Check permission denial, network loss, reconnection and repeat scoring. Measure memory, battery and frame timing on the competition device under the organisers' rules. Keep the simulated EdgeSense readings clearly separate.
