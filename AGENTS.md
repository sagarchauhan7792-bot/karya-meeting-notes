# Orca handoff

Open the repository root. Start with README.md. Keep the existing private site separate from the self-hosted VM. Run npm ci and npm test before shipping. Start the loopback preview with npm start. The app is single-owner. Never expose port 4173 publicly.

Product priorities
- Capture and import Hindi, Hinglish and English with minimal taps.
- Preserve the source quote. A recipient is not necessarily the person responsible. Leave ambiguous owners for review.
- Keep audio on device except permitted speech requests. Avoid repeated paid transcription when analysis fails.
- Enable cloud jobs only with owner consent. Never ship secrets, live meeting data or signing keys.

Next acceptance test
1. Authorize the personal server account and verify a synthetic transcript through the HTTPS gateway.
2. Close the laptop after the phone reports upload complete. Reopen the mobile site and verify one action with the correct source and owner.
3. Verify a real permissioned sample, sync conflict handling and expired login recovery.
4. For native cloud integration, add a short-lived authenticated pairing flow for the new server. Do not embed a gateway credential in the APK.
