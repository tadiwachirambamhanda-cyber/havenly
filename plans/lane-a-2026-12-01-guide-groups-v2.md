# Lane A plan: renting guide and group enquiry in the v2 look (2026-12-01)

Owner approved, no new design board. Reuse the approved v2 pieces: `FormParts` (FormHeader, FieldLabel, FormBar), `ChoiceSheet` row look, `ListRow`-style rows, `PrimaryButton` / `TextButton` from `housing/parts`, the Enquiry sent timeline, the shared Stagger and the listing page's money card.

## What changes

1. **GuideScreen** (renting guide)
   - Header: round back button, then the real title "Renting in Dubai" (Schibsted 800 31) and a one-line intro. The disclaimer stays as a note.
   - Choice: **plain readable sections, not rows that expand.** Each section is a Schibsted 19 heading, its intro, then one white card (radius 22) of its points as divided rows, body 16 px with line height 24. Why: the points are full sentences with no short titles, so collapsed rows would need new headings (we must not rewrite the guide); half the value is reading "Before you pay anything" in full; and collapsed text is hidden from find-in-page on the web. Content stays a long scroll, so the measure is capped at 680 px on the web and sections fade in with the shared Stagger (off with Reduce Motion).
   - "Where this comes from": the same seven links as 52 px rows in one card, `link` role, opening the same URLs.
2. **Shared group pieces** in a new `src/components/housing/groupParts.tsx`: `PlaceSummary` (56 px thumbnail, name, price line from `priceInfo` + `barPriceNote`), `CodeBox` (dashed box, Schibsted 800 letter-spaced), `GroupSteps` (the Sent page's three-step timeline, static) and a pure `groupSteps()` mapping in `groupSteps.ts` with a test.
3. **StartGroupScreen**: FormHeader "Cancel / Enquire with friends", place summary (reads the residence like the enquiry form does), the same explainer and privacy note, labelled phone field, error and "Start the group" in a FormBar. `createGroup` and the replace to EnquiryGroup unchanged.
4. **JoinGroupScreen**: FormHeader "Cancel / Join with a code", visible "Group code" label over the big code field; after the preview the place summary, who started it, each person's share, the privacy note, labelled phone field and "Use a different code". The bar holds the error and "Find the group" or "Join the group". `previewGroup`, the residence read, `joinGroup`, the guest demo code all unchanged.
5. **EnquiryGroupScreen**: header with back and "Your group", place summary, each person's share in a mint line, the three steps mapped from status (open + under 2 people: started done, friends next; open + 2 or more: friends done, send next; sent: all done; closed: no steps, the closed line), the invite code in a dashed box with "Share the code" and "Copy code" as text buttons, members as one white card of rows (avatar, name, "You" marker, university, "Started it" / "Joined"), Leave / Close as an error-colour text button with the same confirm sheet. Fixed bar: "Send the enquiry as a group" (organiser, open) or "See my enquiries" (sent). Load, refresh, leave and send logic unchanged.

## Checks
typecheck, lint, test, web export; hand check on port 8082 at 375 light and dark and desktop: guide, Join group with the demo code `HAVEN2`, and Start / Enquiry group if reachable in the demo.

## Out of scope
No new routes, types, tokens or database calls beyond reading the residence for the Start screen's summary.

## Hand check (2026-12-01, port 8082, demo)
- Guide at 375 light and dark and 1440: reads as one article, body 16/24, sources open as links, no sideways scroll (scrollWidth = clientWidth). On desktop the app already sits in a phone-width column, so the 680 px cap is a ceiling that does not bind there.
- Join with a code: demo code `HAVEN2` shows the preview (summary, "Started by Karim", mint share line, privacy note, labelled phone field); Join is refused by the demo as before.
- Your group (open as organiser, open as a friend, sent) and Start group were not reachable in the demo (joining is blocked and sample listings have enquiries off). They were seen through a temporary, uncommitted change that opened them with made-up sample data; the change was reverted (`git checkout`) before the review.

## Codex review
Round 1 (codex-cli 0.166.0, `origin/main...HEAD`): VERDICT: PASS, no findings.
