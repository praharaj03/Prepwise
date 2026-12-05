# PrepWise

An interview practice workspace built with Next.js 16 and React 19. The existing dark UI is preserved. Adaptive interviews use Groq, optional natural voice uses ElevenLabs, and custom Clerk forms connect to Firestore session storage.

The workspace uses a dark neutral canvas with blue, cyan, violet, and amber accents. Company cards have their own brand colors and hover/focus glow. An active interview opens a full-screen meeting stage with a small camera preview, captions, compact call controls, and a device-settings panel.

## Run

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Question-bank creation, sample interviews, and solo practice work without AI credentials. [.env.example](.env.example) contains six core settings and two optional voice settings; see [SETUP.md](SETUP.md). Local credentials remain in the ignored .env.local file.

## Interview flow

1. Create a session using AI-tailored questions or the instant question bank. Choose your role, skills, experience, complexity, and optional job description.
2. Choose your built-in, USB, or headset camera and microphone. Enable them separately or together, then start the AI interview. Typed practice works without either device.
3. Ananya asks one question at a time, reacts to your answer, and adapts the next question. Speak naturally, type an answer, or use Ctrl+Enter to send. The microphone supports a pause before submission, muting, and interruption of interviewer audio.
4. Optional camera presentation feedback uses up to three small snapshots per answer. The interviewer can refer to observable framing, posture, and visible gestures. Camera presentation marks are separate from the answer score; snapshots cannot reliably establish emotion, honesty, confidence, or ability.
5. Finish to receive answer marks, remarks, strengths, improvements, and a transcript. Open the feedback page to revisit earlier attempts or retake the interview. Completed solo notes are saved too.

The final Selected/Rejected label is a mock result, based on the 70/100 answer-score threshold. It is not a company's hiring decision. Unanswered questions count as zero when ending early.

## Free service setup

- Both default and selected microphones use short clips from the enabled device, transcribed by Groq Whisper. A local input meter checks pickup; browser recognition is a fallback when recording is unavailable. No Vapi account is required.
- Optional ElevenLabs Flash voice adds natural female speech and short pauses. The server checks the free allowance, refuses paid plans and premium library voices, and falls back to browser speech. Concise spoken turns and cached replay clips reduce credit use. Free credits are finite; see [ElevenLabs pricing](https://elevenlabs.io/pricing).
- Text generation uses Groq openai/gpt-oss-20b; camera presentation uses qwen/qwen3.8-27b. Use Groq's free plan and stay within its [quotas](https://console.groq.com/docs/rate-limits). AI requests require a key, network access, and available quota; they are not unlimited.
- Optional authentication uses Clerk's free allowance with PrepWise's own sign-in, sign-up, and verification forms. No prebuilt Clerk authentication screen is used. Cloud session storage uses Firestore's [Spark plan](https://firebase.google.com/pricing), within its free limits. No Firebase browser SDK or Firebase Authentication configuration is required.
- For deployment, hosting provider eligibility and free-plan limits still apply. No billing plan is changed by this project.

Natural voice prefers a free Indian English female voice in your ElevenLabs account, then an available English female voice. Set ELEVENLABS_VOICE_ID for a personally designed voice; premium library voices cannot be used through the free API. The current voice's accent is displayed. Browser fallback prefers an installed Indian English woman's voice such as Microsoft Heera; exact voice and accent depend on device support. [Browser speech documentation](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API).

## Saved sessions and privacy

Guest practice stays in this browser. Clerk sign-in opens an account-specific library and automatically syncs completed AI sessions, feedback, and solo notes to Firestore. Guest interviews can be explicitly imported into the account. Signing out restores the separate guest library. Pending offline changes are retried on reconnection, focus, or manual retry. Cloud sessions use separate documents, and retakes do not delete earlier sessions.

Export/import backs up the current library, including session history. Browser storage and provider quotas remain finite; export a backup before clearing browser data.

Video is not recorded or streamed. With camera feedback enabled, small still images are sent to Groq for analysis and are not stored by PrepWise. Selected-microphone clips are sent to Groq for transcription and are not saved by PrepWise. Text answers are evaluated by Groq. Browser dictation may use the browser vendor's recognition service. Natural voice sends the interviewer's spoken text to ElevenLabs, whose retention policies apply; this can include a brief paraphrase of your answer. Generated clips stay in room memory for replay and are cleared on exit. Saved transcripts and feedback are scoped to the verified Clerk user.

## Checks

```sh
npm run lint
npx tsc --noEmit --incremental false
npm test
npm run build
npm run test:e2e
```

The browser suite uses installed Google Chrome with synthetic devices. It mocks AI and speech playback, and checks camera permissions, controls, answer retry, history, downloads, backups, and desktop/mobile layouts. Screenshots stay in the ignored .tmp directory.

For a real Groq interview, run npm run test:e2e -- --live; this uses configured free-plan quota. The browser suites mock voice synthesis so they do not spend ElevenLabs credits. To verify the real custom Clerk forms and cloud restore, run node scripts/verify-account-flow.mjs. It uses a reserved Clerk test email, then deletes its disposable account and records.

See [VERIFICATION.md](VERIFICATION.md) for validation evidence and limitations. Company-themed samples are independent practice sets, not official company questions; [logo attribution](public/companies/SOURCES.md).
