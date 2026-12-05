# PrepWise setup

## Six core settings, two optional voice settings

Copy .env.example to .env.local for a new checkout. Keep existing credentials when updating an installed copy. No Vapi or Gemini key is required.

| Setting | Purpose |
| --- | --- |
| GROQ_API_KEY | Interview generation, adaptive answers, camera feedback, and microphone transcription |
| NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY | Custom PrepWise sign-in and sign-up forms |
| CLERK_SECRET_KEY | Server-side account verification |
| FIREBASE_PROJECT_ID | Firestore project for session storage |
| FIREBASE_CLIENT_EMAIL | Firebase Admin service-account email |
| FIREBASE_PRIVATE_KEY | Firebase Admin service-account private key |
| ELEVENLABS_API_KEY | Optional server-side natural voice |
| ELEVENLABS_VOICE_ID | Optional free premade or personally designed voice; otherwise selected automatically |

Only the Clerk publishable key belongs in NEXT_PUBLIC_. Keep secret keys in .env.local, outside Git. Restart the development server after changing settings, and rebuild deployments after changing the public Clerk key. Clerk URLs and AI models have working defaults in code; additional URL or model environment settings are unnecessary.

## AI and camera feedback

Create a Groq free-plan key and set GROQ_API_KEY. The app uses openai/gpt-oss-20b for questions and evaluation and qwen/qwen3.8-27b for optional camera feedback. Both are listed in Groq's [free-plan limits](https://console.groq.com/docs/rate-limits). Exhausted quota produces a retry message; the app does not purchase credits or switch to a paid provider.

Camera feedback is optional. It sends at most three small JPEG snapshots per submitted answer. Disable the checkbox before starting to keep the camera as a local preview. Camera-off answers do not send snapshots. Feedback addresses visible presentation, not personal characteristics or inferred emotions. The final camera score is separate from the answer score.

## Optional sign-in and cloud saving

1. In Clerk, enable email/password sign-in and email-code verification. Use a development instance for localhost, and copy its publishable and secret keys to .env.local without trailing slashes or backslashes.
2. PrepWise uses custom forms and an in-app verification-code step. The routes /sign-in and /sign-up are configured in code. No prebuilt Clerk UI or hosted sign-in redirect is required.
3. Use a Firebase project on the Spark/free plan and create its default Cloud Firestore database.
4. Set the three server-side Admin settings from a service account for that project. Use a quoted private key with escaped newline sequences if entering it on one line. Browser Firebase settings and Firebase Authentication are not used.

The backend verifies the session and derives the user ID from it. Interviews and separate session records are stored under users/{uid}. Browsers use the authenticated /api/library endpoint; they do not write cloud records directly. Guest and account libraries remain separate. Use Import guest interviews to move guest practice into the signed-in library.

Sign-in is optional. Without Clerk configuration, guest practice remains available. Without Firestore configuration, account cloud saving shows a retryable error and keeps local changes. Cloud saving retries offline changes when connected; the sidebar and overview show pending-sync status.

## Voice

Create an ElevenLabs key with Text to Speech: Access, Voices: Read, and User: Access. Leave unrelated permissions disabled, set a per-refresh credit cap, and save it as ELEVENLABS_API_KEY in .env.local. The server uses eleven_flash_v2_5 with controlled pauses and a natural female voice. It checks that the account is on the free tier and the text fits the remaining allowance before synthesis. It never upgrades a plan or requests overage credits.

For an Indian accent on the free API, use a personally designed Indian English female voice and set its ELEVENLABS_VOICE_ID. Professional library voices require a paid plan and are refused. If no free Indian voice is available, the app uses a free English female voice and displays the accent honestly. The current account's available default female voice may have an American accent.

Spoken turns use a 5–12 word acknowledgement, one focused question, and occasional natural fillers. Full detailed feedback stays on screen. Replaying the same question within the room reuses its audio. A short 450 ms pause separates an acknowledgement from its question. If credits run out, browser speech takes over without stopping the interview.

The speaking rules are already applied to the interviewer prompt:

> Speak warmly and professionally. Acknowledge the answer in 5–12 words, then ask one focused question of about 12–25 words. Use an occasional “Hmm” or “Mm-hm” only when natural. Avoid repeating questions, excessive praise, and filler. Give a short closing summary; keep detailed marks and remarks on screen.

To check real voice playback, run `node scripts/verify-voice-flow.mjs` after building. It generates one short sample and verifies that replay does not request another synthesis. This optional check uses a small amount of the free allowance. The normal browser suite mocks synthesis and spends no voice credits.

Without ElevenLabs, browser synthesis prefers an installed Indian English woman's voice. Default and selected microphone answers use the enabled track and Groq Whisper. If recording is unavailable, browser recognition uses en-IN. Choose devices in the interview's setup panel, then select Check microphone and speak to confirm the local input meter moves. Echo cancellation, noise suppression, and automatic gain are requested. Answers allow a 3.2-second pause before automatic submission; Finish speaking submits immediately. Browser access needs localhost or HTTPS, plus camera/microphone permission in the browser and Windows. Typed answers always remain available.

## Deploy

The project targets Node.js 22.x, recorded in package.json and .nvmrc. Vercel uses this version instead of a newer runtime that triggers dependency loader deprecations. The Vercel install command translates the obsolete npm cache-dir environment setting to the supported cache setting before npm starts. The build runs Next.js directly.

The three dependency install scripts currently required by the lockfile have version-specific approvals in package.json. After dependency upgrades, use npm install-scripts ls to review any newly reported versions.

Use the Next.js preset and npm run build. Configure the six core settings and any optional voice settings you use. Replace Clerk development keys with production instance keys when launching publicly. Use HTTPS for camera/microphone access. The app does not need Firebase Storage or Vapi. Hosting and service usage must stay within the providers' free allowances.
