# Lane C plan: posts, events and perks in the v2 look

Date: 2026-12-01. Branch: `feature/lane-c-posts-events-perks-v2`. Owner approved; no new design board. Reuses the approved v2 looks in `design/handoff/README.md` (tokens, "Buttons", "New post", "A community", the 2026-11-30 Enquiry / Saved paragraphs) and the shared pieces already built: `PostCard`, `BerryGradient` / `FaceStack` (`campus.tsx`), `ListRow`, `FormParts.tsx`, `ChoiceSheet`, the Sent page timeline style and `useFirstLoadStagger`.

## Goal

Post detail, New post, Event detail, Perks, Perk detail and the team's Manage events / Manage perks look like the rest of v2. No data calls, validation, limits, wording of states, guest blocking or claim / RSVP / post logic change.

## Steps

1. `PostDetailScreen.tsx`: `ScreenTop` "Post"; the post as the v2 `PostCard` (full, its ⋯ menu unchanged); "N COMMENTS" label; comments in one white card (radius 22, 1 px `line`) with 1 px dividers: 32 px avatar, name Hanken 700, "university · time" in `inkSoft`, text 15 px, the comment ⋯ menu (Report in `errorText`, Block, Delete on my own, from `useSafetyMenu`). Composer like the chat: white bar, 1 px top line, field radius 14 with `fieldLine`, 44 px round `coralFill` send button, disabled (40 %) when empty. Same load, send, delete, block and post-menu logic.
2. `CreatePostScreen.tsx`: header Cancel (berry text) / "New post" / Post (filled `coralFill`, 14 px radius, dimmed and disabled until there is text). One white card of 52 px rows: "Posting in" + community (opens `ChoiceSheet` with a real check icon, replacing the ActionSheet with "✓" in the label) and "Tag an area or a listing · optional" (chosen tag in `mintText` with a pin, or "Choose" in berry; opens `TagPicker`; "Remove tag" text button when tagged); the note about listings. Text box (white, radius 16). "PHOTOS" with "N of 4", thumbnails and an add tile (radius 14, 1 px `line` border, no dashed box). Footer note. Same upload, limits, error-keeps-text logic. Leave guard: `useConfirmDiscard` while there is text or a photo (the screen had none; the brief asks to keep one), bypassed after posting.
3. `EventDetailScreen.tsx`: `ScreenTop` with the ⋯ menu; hero: a berry date block (`BerryGradient`, day number Schibsted 800, month in small caps) beside the title (Schibsted 800) and host; a white card of rows: When, Where (with "Open in Maps" text button via `openInMaps`), Hosted by, "N going"; "About" with the description; fixed white bottom bar with the "I'm going" toggle (`coralSoft` → "Going" `mintFill` with a tick, 54 px), or "This event has finished." Same `useGoing` logic. FaceStack is not shown: the app does not load who is going (only the count), so there are no names to draw.
4. `PerksScreen.tsx`: `ScreenTop` "Perks", intro line; white cards (radius 22): brand logo or initial 48 px (`dealBg` square with `dealText` letter), offer headline Schibsted 800 17 px, "brand · address (or category)" in `inkSoft`, "Student deal" as a `dealText` text tag, my code in mono when I already have one; tap opens the perk. First-load stagger (`useFirstLoadStagger`; Reduce Motion = none). Same loading, error and empty states.
5. `PerkDetailScreen.tsx`: `dealBg` header block (logo / initial, brand, the deal in Schibsted 800, the title); description; a white card of rows (Where, Ends, Brand, How it works); my code in the dashed `CodeBox` (kept); fixed white bottom bar with "Get code" filled `dealText` with `dealBg` text (54 px), or a note once the code shows, or "This perk has ended." Same `usePerkCodes` claim logic.
6. `ManageEventsScreen.tsx` and `ManagePerksScreen.tsx`: list headers with a berry "Add …" text button; white cards with text-button actions (Delete in `errorText`); forms with `FormHeader` (Cancel / title), `FieldLabel` labels and `formFieldStyles` fields, choices in a white card of 52 px rows opening `ChoiceSheet` ("Shown to", "Brand"), and the main button in `FormBar`. ManagePerks' perk list becomes a `FlatList`. Same calls, validation, admin gate and toasts.
7. A small shared `LabelledField` for the team forms in `src/components/community/FormField.tsx`.
8. Checks, demo hand check on 8084, Codex review, PR.

## Files

`src/screens/PostDetailScreen.tsx`, `CreatePostScreen.tsx`, `EventDetailScreen.tsx`, `PerksScreen.tsx`, `PerkDetailScreen.tsx`, `ManageEventsScreen.tsx`, `ManagePerksScreen.tsx`, `src/components/community/FormField.tsx` (new), this plan.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`, `npx expo export --platform web --output-dir /tmp/havenly-posts-export`.
- Demo on 8084 at 375 wide light and dark and at desktop width: a post with comments, New post (pick a community, nothing submitted), an event (I'm going → demo block), Perks and a perk (Get code → demo block), team screens if reachable.
