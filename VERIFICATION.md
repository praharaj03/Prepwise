# PrepWise verification

Verified on 5 December 2026 with Next.js 16.4.6, React 19.2.9, the local production server, and installed Google Chrome.

## Checks

| Check | Result |
| --- | --- |
| npm run lint | Passed |
| npx tsc --noEmit --incremental false | Passed |
| npm test | 58 tests passed |
| npm run build | Passed; all routes and Proxy built |
| Local development server | Restarted with updated dependencies; localhost:3000 custom sign-in and voice availability endpoints return 200 |
| npm run test:e2e -- --media-only | Passed, including microphone input checks, native recording, device selection, natural-voice controls, and interview-ending cleanup |
| Real Groq interview | Generated questions, five adaptive answer turns, vision feedback, final report, and persistence passed |
| Real Clerk and Firestore | Custom sign-up, email verification, password sign-in, cloud saving, fresh-browser restore, sign-out, and unauthorized access checks passed |
| Real ElevenLabs voice | Audio generation, Chrome decoding/playback, cached replay, and interruption passed |
| Real transcription | A synthetic speech recording returned the expected answer through the Groq Whisper endpoint |
| Credential scan | No configured secret values in tracked or unignored source files; .env.local is ignored |
| Build-warning fixes | npm install dry run with an injected legacy cache-dir variable, all three approved install scripts, lint, and the direct Next.js build pass without the reported warnings on Node 22 |

The extended live run returned a practice result of REJECTED at 48/100, consistent with the 70-point answer-score threshold. Its final asset assertion identified Clerk's legitimate security CDN. After correcting that test allowlist, the complete controlled browser suite passed. The live model checks had already completed successfully and were not repeated for this test-only change.

## User flows

The meeting-layout update was checked at desktop and mobile sizes: an active room fills the viewport, workspace navigation is hidden during the call, the camera remains a small inset, and captions and device settings can be toggled. Brand-card checks confirm Netflix red and NVIDIA green, including the rendered hover shadow. The media checks cover camera continuity and cleanup when using the new meeting navigation.

Interview completion now cancels the question audio, stops capture, and plays one short, generic farewell before displaying the completed report. Regression checks cover automatic completion, early ending, skipping the farewell, and delayed audio callbacks. A bounded timeout prevents failed playback from holding the results screen open.

The microphone update sends both default and selected devices through their enabled audio track. Regression checks cover quiet speech, a two-second thinking pause, manual completion below the automatic threshold, suspended audio meters, silent input, and cancellation during transcription. Final recorder data arrives before its cloned track is released. The local input meter shows device pickup without uploading audio.

A native Chrome MediaRecorder check produced a valid WebM upload, forwarded the transcript to the interview, and released capture on exit. A separate real-provider check supplied synthetic speech through a looping audio track: Groq returned “I keep state close to the component that owns it, and test edge cases before releasing a feature.” The same text reached the interview turn. No personal microphone audio was uploaded.

| Flow | Evidence |
| --- | --- |
| Guest practice | Entry with a stale legacy cookie, ten company samples, question-bank creation, solo practice, and separate local history pass. |
| Interview creation | Role, skills, experience, difficulty, job description, and the actual generated questions are retained. AI failures preserve the form instead of fabricating a result. |
| Camera and microphone | Independent permission requests, blocked-permission guidance, exact external-device constraints, live switching, device disconnect, and capture cleanup pass. Typed answers remain available. |
| Default and selected microphones | Both paths clone the enabled track for recording and reach transcription; the clone stops afterward while the original stays live. Quiet input, a local input meter, audio processing constraints, and switching back to the system default pass. |
| Adaptive conversation | Prepared topics, contextual follow-ups, answer retry, mute/unmute, interruption, stale callback guards, and final marks/remarks pass. No real candidate audio or video was sent in these tests. |
| Camera feedback | Bounded JPEG snapshots reach the vision endpoint. Unusable frames receive no invented presentation score. Presentation feedback remains separate from answer marks. |
| Reports and history | Both practice outcomes, full transcripts, retakes, older attempts, solo notes, downloads, backups, import/delete, and reload persistence pass. Unit coverage retains more than ten retakes without trimming. |
| Accounts | PrepWise's own forms and verification screen are used. No prebuilt Clerk sign-in/sign-up screen is mounted. Sessions are scoped to the verified Clerk user. A fresh browser context with cookies but no local storage restored saved notes from Firestore. Disposable test accounts and their records were deleted. |
| Natural voice | A real ElevenLabs clip played in Chrome. Replay reused the same clip without another synthesis request. Synthetic checks cover interruption, navigation cleanup, free-quota fallback, and rejection of paid plans and premium voices. |
| Layout | Desktop/mobile workspace, creation, interview, result, guide, and custom auth layouts pass the browser checks. |

## Free usage and privacy

Only seven settings are currently populated locally: the Groq key, two Clerk keys, three Firestore Admin settings, and the ElevenLabs key. The optional ELEVENLABS_VOICE_ID is supported but unnecessary for automatic selection. Unused Vapi and Firebase browser-auth settings and packages were removed.

ElevenLabs uses the free account allowance. The application refuses synthesis on paid plans, checks the remaining allowance, caches replay clips in room memory, and falls back to browser speech on quota or provider failure. Spoken acknowledgements are limited to 5–12 words in the prompt, followed by one concise question; detailed marks remain on screen. Generative model adherence to word targets can vary.

The currently available free female voice has an American accent. A personally designed Indian English female voice can be selected with ELEVENLABS_VOICE_ID. Premium Indian library voices cannot be used by this free-only integration. Browser fallback depends on installed voices.

Camera snapshots and microphone clips are not saved by PrepWise. They are sent to Groq only for the requested analysis/transcription. Interviewer text is sent to ElevenLabs for natural speech; provider retention policies apply. Saved text transcripts and reports are stored under the authenticated account.

## Remaining limits

Browser tests use synthetic media. Built-in camera and microphone access were also checked on localhost and immediately stopped; no personal recording was retained or uploaded. External USB/headset hardware behavior is simulated because those physical devices were not available to test. Real spoken-word accuracy, audible voice quality, and the exact accent still need the user's listening check.

The last dependency audit after compatible fixes reports 0 critical, 0 high, and 7 moderate findings in the Firebase Admin/Google dependency chain. Its offered complete fix requires a major Firebase Admin upgrade, which was not forced.

This verifies local production behavior, not a deployed website. Hosting needs its configured environment settings and HTTPS. Service and browser storage limits still apply. Screenshots, downloaded reports, and the short voice preview are in the ignored .tmp directory.

Repeat the checks using [README.md](README.md) and [SETUP.md](SETUP.md).
