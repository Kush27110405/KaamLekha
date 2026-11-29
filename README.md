# KaamLekha — Round 2 prototype

Voice-first digital job cards for independent Indian electricians, plumbers and appliance repair workers. Theme: Livelihoods and small business. The prototype supports Hindi/Hinglish and Indian English. It does not process payments, verify identities, or use a cloud database. Gujarati speech output is deferred to future work.

## Start

From the repository root, with Docker running, execute:

```sh
docker compose up
```

Open **http://localhost:3000** in Google Chrome on the same machine. No application API key, secret, `.env` file or payment is required. The first build pulls the official Node 22 Alpine image. Docker publishes port 3000; if that port is occupied, resolve the conflict before starting. `GET /health` returns JSON. To start without Docker, use Node 22 or later and run `node server.mjs`.

Voice input requires a compatible browser, microphone permission, and a working browser recognition service, which may require internet. Spoken responses depend on available device voices. Text readback and a clearly labelled typed accessibility fallback are available. No hardcoded transcription or prerecorded recognition is used.

## Demo workflow (fictional work details)

Select Hindi/Hinglish and check the voice-consent notice. Tap the microphone, wait for Listening, speak, then tap again to finish and use captured speech. If recognition stops on its own, tap to continue, use captured speech or cancel the capture. Wait for every readback before the next voice turn. Longer confirmation phrases are recommended. The customer role is indicated separately; in a solo demo, explain that both roles are simulated.

| Turn | Example utterance | Result |
|---|---|---|
| Worker | नया जॉब शुरू करो | Start a draft |
| Worker | Kitchen ka switchboard replace karna hai, labour charge 300 rupaye, material alag | Proposed labour ₹300; materials pending |
| Worker | हाँ सही है | Worker review; customer turn |
| Customer | हाँ मंजूर है | ₹300 approved running total |
| Worker | सामान के 250 रुपये जोड़ो | ₹550 pending; accepted amount still ₹300 |
| Worker | 250 नहीं 350 रुपये | Revised material proposal ₹350 |
| Worker | हाँ सही है | Review revised proposal |
| Customer | हाँ मंजूर है | ₹650 approved |
| Worker | काम हो गया फाइनल हिसाब बताओ | Final readback ₹650 |
| Worker | हाँ सही है | Complete, save in history, download summary |

English alternative: `Start a new job` → `Replace the kitchen switchboard, labour charge 300 rupees, materials separate` → `Yes, I confirm` → customer `I approve` → `Add material 250 rupees` → `250 change to 350` → `Yes, I confirm` → customer `I approve` → `Complete job` → `Yes, I confirm`.

`No` during approval returns the proposal to worker review without altering approved charges. `Cancel proposal` from worker review withdraws the unapproved proposal. `No materials` proposes zero material cost. Completed items can be reopened in Job history, downloaded or printed; a new job can be started separately.

## Automated tests

```sh
node --test tests/*.test.mjs
```

Tests exercise the transcript parser, integer-paise calculations, correction and rejection, worker/customer separation, completion and simulated browser capture events. They do not substitute for real microphone testing.

## Implementation and dependencies

- `public/engine.mjs`: bounded multilingual intent parser, integer-paise amounts, proposal and approval state machine.
- `public/app.mjs`: browser speech recognition/synthesis, accessible text fallback, history, summary export.
- `public/index.html`, `public/style.css`: responsive worker/customer interface.
- `server.mjs`: Node HTTP static server with no npm runtime dependencies or application API keys.
- `docker-compose.yml`, `Dockerfile`: single-command startup using Node 22 Alpine; initial image pull requires internet.
- Browser Web Speech APIs are platform dependencies: provider availability, accuracy, languages and voices can vary. Offline speech recognition and production-grade accuracy are not claimed. Future work includes additional regional languages and evaluation of local speech models.

This is project-specific AI-assisted prototype code developed during Round 2 preparation. It is not a lightly modified starter template. Any authorship declaration should accurately reflect the participant's contributions and organisers' applicable rules.

## Privacy and limitations

Use fictional data only. The app stores job cards in browser localStorage for the current origin; it does not store raw audio. The browser speech service may process audio online. Clearing browser site data removes the local records. Separate devices do not share data.

Acknowledgements are self-declared role handoffs, not verified identity, legally binding signatures or proof of payment. Commands support common phrases, not every accent or word-number form. Unrecognised or ambiguous input requires clarification, and pending charges never replace approved charges without explicit review and approval. Visual readback helps users check what the recogniser heard.

References: [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis), [Docker Compose](https://docs.docker.com/reference/cli/docker/compose/up/).
