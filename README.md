# Knowledge DNA

**Rapid Knowledge Internalization**  
*Read Less. Understand More. Retain Longer.*

Knowledge DNA turns documents into practice that builds recall, understanding, and the ability to use an idea. Learners work from the original material, explain what they understand in their own words, get feedback tied to evidence, and revisit weak concepts over time.

[Open the temporary live demo](https://confidence-tune-maiden-tab.trycloudflare.com) · [Run locally](#installation-and-execution) · [Testing results](#testing-results)

## The problem

Learners and teams routinely face more material than they can absorb. A student may read a chapter without being able to explain the underlying mechanism. A new teammate may remember a training definition yet miss how it applies to a real decision. A summary can shorten reading time, but the learner still needs a way to find gaps, correct misconceptions, and revisit what they are likely to forget.

## The solution

Paste text or import a text-based PDF. Knowledge DNA turns the material into a learning path with a concept map, recall prompts, a teach-back exercise, and a practical scenario. The learner responds by typing, recording audio, or uploading an audio clip. Saved attempts inform the next review and make progress visible over time.

Assessments score accuracy and reasoning using the supplied material. Source excerpts remain in their original wording when learning content is generated in another language. A concept remains unassessed until the system has specific learner and source evidence for it.

## Key features

| Feature | What the learner can do |
|---|---|
| **Source-to-practice generation** | Turn notes or a text-based PDF into explanations, an interactive concept graph, recall prompts, and scenarios. |
| **Adaptive learning** | Choose Beginner, Intermediate, or Expert and update the path while keeping saved reviews. |
| **Multilingual learning** | Generate and practice in English, Kannada, or Hindi while retaining original source excerpts. |
| **Voice teach-back** | Record or upload audio, edit the Whisper transcript, and submit it through the same assessment flow as a typed answer. Read-aloud uses available browser voices. |
| **Misconception heatmap** | Inspect concept-level understanding, learner claims, corrections, source evidence, and recommended activities. |
| **Retention and reporting** | Review due prompts, compare initial and latest scores, inspect assessment history, and print the improvement report to PDF. The report includes measured answer time when available. |
| **Workspace sync** | Continue locally as a guest or use Firebase Authentication and Firestore to save progress across devices. Pending signed-in changes are retried on reload after reconnection. |

## System architecture

The browser calls an Express API for document processing, AI generation, assessment, and transcription. Firebase Authentication and Firestore handle signed-in identity and per-user progress. Provider credentials stay on the server.

```mermaid
flowchart LR
    Browser["Learner browser<br/>Dashboard, practice, graph and reports"]
    Tunnel["Cloudflare Quick Tunnel<br/>Temporary HTTPS demo"]
    API["Node.js and Express<br/>REST API, rate limiting and validation"]
    PDF["Multer and PDF.js<br/>Text extraction"]
    Groq["Groq GPT-OSS 20B<br/>Paths and assessments"]
    Gemini["Google Gemini<br/>Optional fallback"]
    Voice["Groq Whisper Large V3<br/>Audio transcription"]
    Auth["Firebase Authentication"]
    Store["Cloud Firestore<br/>UID-scoped progress"]
    Cache["Browser storage<br/>Guest and pending progress"]

    Browser <-->|"Public HTTPS"| Tunnel
    Tunnel <--> API
    Browser <-->|"Local development"| API
    API --> PDF
    API <-->|"Structured generation"| Groq
    API <-->|"Alternate provider"| Gemini
    API <-->|"Audio and transcript"| Voice
    Browser <--> Auth
    Browser <-->|"Authenticated reads and writes"| Store
    Browser <--> Cache
    Auth -.->|"User identity for access rules"| Store
```

Groq is the default text provider. Gemini can serve as a fallback when configured. If neither provider returns a usable result, guided mode still offers source-derived prompts and self-checks. It does not create an AI score. Schema checks validate output structure, and excerpt checks confirm that cited text occurs in the learner response or source, as applicable.

## Seven-stage learning workflow

```mermaid
flowchart LR
    D["1. Discover"] --> C["2. Connect"]
    C --> U["3. Understand"]
    U --> E["4. Explain"]
    E --> A["5. Apply"]
    A --> R["6. Retain"]
    R --> I["7. Improve"]
    I -->|"Use feedback to guide the next attempt"| E
```

| Stage | Learning action |
|---|---|
| **Discover** | Read the core explanation, identify a goal, and inspect the original material. |
| **Connect** | Explore relationships between concepts in the interactive map. |
| **Understand** | Retrieve the central idea from memory and compare it with a reference. |
| **Explain** | Teach the idea back in your own words by typing or speaking. |
| **Apply** | Use the idea in a practical scenario and explain your reasoning. |
| **Retain** | Revisit due prompts and weaker concepts at scheduled intervals. |
| **Improve** | Inspect feedback, compare attempts, and choose the next revision activity. |

## What makes Knowledge DNA different

| Common learning workflow | Knowledge DNA |
|---|---|
| **Summarize and move on** | Captures a learner response and turns the resulting feedback into a scheduled review. |
| **Mark an answer right or wrong** | Scores accuracy and reasoning separately and shows relevant claims, corrections, and source excerpts when available. |
| **Use a single overall score** | Shows which concepts have supporting evidence and keeps unassessed concepts visibly separate. |
| **Restart when the difficulty or language changes** | Adapts the path while preserving saved assessment history. |

## Technologies used

| Layer | Stack |
|---|---|
| Interface | HTML, CSS, vanilla JavaScript, Cytoscape.js, MediaRecorder, browser speech synthesis |
| API and validation | Node.js, Express, Zod, Helmet, CORS, express-rate-limit |
| Ingestion | Multer and PDF.js |
| AI | Groq GPT-OSS 20B, Groq Whisper Large V3, optional Google Gemini |
| Identity and sync | Firebase Authentication, Cloud Firestore, browser storage |
| Demo and tests | Cloudflare Quick Tunnel, Node.js test runner, Edge browser verification |

## Installation and execution

The enhanced jury build in this workspace is in `.development-3002`. Use Node.js 24 or newer and npm. Start in the repository root with PowerShell.

```powershell
Set-Location .development-3002

# Run only if dependencies are missing.
npm.cmd ci

# Create a local configuration file only if one does not already exist.
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

npm.cmd start
```

Open [http://localhost:3002](http://localhost:3002). The reserved backup workspace runs on port 3001. In a shell with no preconfigured keys, the sample **Systems thinking at work** can still be used in guided mode.

### Environment variables

Use the enhanced build's `.env.example` as the template. Empty assignments below are placeholders. Enter provider credentials only in your local `.env` or the deployment's secret store.

```dotenv
PORT=3002
CORS_ORIGINS=http://localhost:3002,http://127.0.0.1:3002
AI_PRIMARY_PROVIDER=groq
GROQ_API_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-flash-latest

FIREBASE_API_KEY=
FIREBASE_AUTH_DOMAIN=
FIREBASE_PROJECT_ID=
FIREBASE_STORAGE_BUCKET=
FIREBASE_MESSAGING_SENDER_ID=
FIREBASE_APP_ID=
```

- **Groq** provides path generation, assessment, and voice transcription. The optional Gemini key enables text fallback.
- **Firebase** variables come from the Firebase web app configuration. Enable the intended sign-in providers and apply the included `firestore.rules` for per-user access.
- **Public hosting** requires the exact HTTPS origin in `CORS_ORIGINS` and the hostname in Firebase Authentication's authorized domains. Keep provider credentials out of source control.

## Jury demo

[Launch Knowledge DNA](https://confidence-tune-maiden-tab.trycloudflare.com)

The demo address is a temporary Cloudflare Quick Tunnel. Its availability depends on the local server and tunnel process. Use the localhost URL when running your own copy.

1. Open **Systems thinking at work** or use **Add knowledge** to paste a passage. Choose a level and language.
2. Open **Explain**. Record or type an explanation, check the answer, and save a confidence rating.
3. Try a corrected explanation. Open **Learning insights**, select an assessed concept, and inspect the progression chart and printable report.

## Testing results

**15 automated tests passed, with 0 failures**, on the enhanced build in the latest recorded run.

```powershell
Set-Location .development-3002
npm.cmd test
```

Automated coverage includes API health and secret handling, workspace persistence, input validation, PDF extraction, provider fallback, source-grounded assessment, language selection, and audio upload validation.

| Live browser check | Verified result |
|---|---|
| Desktop and mobile | Navigation, all seven stages, graph interaction, and PDF import worked in Edge. |
| AI and multilingual practice | Live Groq generation and scoring worked, including Hindi and Kannada paths and saved history after a level and language change. |
| Firebase workspace | Email/password registration, sign-in, Firestore save and restore, and offline progress recovery passed. |
| Voice | Browser recording with synthetic English audio and WAV upload both returned live Groq transcripts. English, Kannada, and Hindi language forwarding passed automated checks. |
| Insights and reports | Saved evidence populated the heatmap, assessment chart interaction worked, and the report printed to PDF. |

## Future scope

- Add OCR for scanned documents and better section-level citations for long manuals.
- Validate AI rubric consistency against human reviewers and expand speech testing across languages, accents, and devices.
- Calibrate review intervals using longitudinal recall data and measure retention after longer gaps.
- Provide a persistent HTTPS deployment, educator dashboards, and privacy controls for shared learning programs.

