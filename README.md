# Knowledge DNA

**Read Less. Understand More. Retain Longer.**

Knowledge DNA turns documents into a learning cycle that measures how learners explain and apply what they read.

## Run on Windows

From the existing workspace in PowerShell, run:

    npm.cmd start
    npm.cmd test

Open [http://localhost:3002](http://localhost:3002). The Systems thinking sample is available immediately. Dependencies are already installed in the hackathon workspace. PDF.js requires Node.js 22.13+ or 24+.

## Demo

1. Open **Systems thinking at work** and read its goal under **Discover**.
2. Open **Connect** to see how feedback loops relate. In **Understand**, retrieve the core idea from memory.
3. In **Explain**, teach the idea in plain language. In **Apply**, decide how to evaluate a self-service guide before removing it.
4. Compare each response with its reference and record your confidence. **Retain** shows due prompts and prioritizes weaker scored responses. **Improve** shows feedback, response history, and the next review date.
5. Add your own material by pasting text or uploading a text-based PDF. Review the extracted text before creating a path.

## Configuration and storage

- Local progress is stored in the current browser. Use the profile menu to sign in with Email/Password or Google and sync to your own Firestore workspace.
- The server tries Groq first for the demo, then Gemini if Groq is unconfigured or fails. Set AI_PRIMARY_PROVIDER=gemini to restore Gemini-first order. If both fail, guided mode provides source-based prompts and a self-check. The dashboard shows the provider that last returned validated output. A connectivity result is cached for one minute. Source text and assessment responses may be sent to either configured provider.
- PDF files are processed in memory by Express and PDF.js. Limits are 15 MB, 30 pages, and 40,000 extracted characters. Image-only PDFs require OCR first.
- AI feedback scores accuracy and reasoning from 0 to 4 each. The dashboard averages scored prompts within each path, then averages those path scores. The dashboard updates after the learner saves the review. Teach-back feedback can show a misconception, its correction, and an excerpt from the source. These are model assessments for practice. Self-check ratings drive review timing when a rubric score is unavailable.
- Firestore access is scoped by authenticated Firebase UID using `firestore.rules`. Cloud sync stores up to 20 paths within a single document. The Express server listens on loopback by default.

Use `.env.example` for variable names and the Firebase console for a verified web configuration if you move the app to another project.


## Configure Groq

1. Create an API key in the [Groq console](https://console.groq.com/keys).
2. Add `GROQ_API_KEY=your_key` to the existing local `.env` file. Leave `GEMINI_API_KEY` in place as a fallback. Keep the actual key out of source control, screenshots, and chat.
3. Restart with `npm.cmd start` and reload the dashboard. **Groq connected** confirms a live structured generation request passed validation. Use the sample Explain stage and save a scored review to demonstrate a mastery update.

Groq uses `openai/gpt-oss-20b` with strict JSON Schema output. Both providers must pass server-side validation, including exact source excerpt checks after case and whitespace normalization.


## Development demo

This copy runs on port 3002 and reuses the installed dependencies. Port 3001 is the emergency demo.

1. Add material and choose a learning level and English, Kannada, or Hindi.
2. In Explain or Apply, dictate or type an answer. Check it, read the feedback aloud if supported, then save your confidence.
3. Open Learning insights to explore assessed concepts, compare attempts, and print the report to PDF.
4. Use Update path in the practice room to change level or language while keeping saved reviews.

The report measures focused answer time. Unassessed concepts remain grey. Live dictation and voice availability depend on the browser, browser permissions, and installed voices.
