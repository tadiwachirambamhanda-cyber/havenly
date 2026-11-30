# Lane C plan: Community, premium feel ("Option 1 · Campus card")

Date: 2026-11-30. Branch: `feature/community-premium`. Design: `design/handoff/CommunityPremium.dc.html` (left column "OPTION 1" and the "In every option" strip), chosen by the owner.

## Goal

Community feels calmer and more premium: one rich berry "campus card" for the student's university, a quiet list for Housemates / Events / Perks, roomier post cards, a deeper community header with member faces, and a demo where Community never looks empty.

## Feature

Restyle of F18 to F23 screens (no new behaviour, no new database calls). Done check: the brief from the Chief Architect (2026-11-30), items 1 to 5, the community page and demo content.

## Steps

1. Pure helpers in `src/lib/community.ts` (+ tests): `memberFaces(posts, communityId)` (up to 3 distinct post authors, the people we already know are active there), `campusStatsLine(memberCount, newPosts)` (leaves out a half that is unknown or 0), `eventsThisWeek(events)`, `perksLine(n)`. Run `npm test`.
2. Shared pieces in `src/components/community/campus.tsx`: `BerryGradient` (expo-linear-gradient is already installed: `coralFill` to `#8E1438`, 150°), `FaceStack` (26 px initials circles, 2 px white ring, -8 px overlap, a "+" circle when there are more members). Skeleton for the campus card replaces the old row-of-cards skeleton in `ui.tsx`.
3. Community home (`CommunityScreen.tsx`): title with a berry underlined "New post" text button and the messages icon; the campus card (YOUR UNIVERSITY, name 22 px Schibsted 800, faces, "N students · M new posts this week", Join white / Joined mint; tapping the card opens the community); other joined communities as 52 px rows; "Find more communities" as a berry text link; Housemates / Events / Perks as three 54 px rows with a small coloured icon, a soft count where known and a chevron, 1 px `line` dividers. The one-time tip stays on the existing tips system.
4. Post cards (`PostCard.tsx`): padding 16 with a 10 px gap between parts; the area tag becomes mint text with a pin icon (no underline, no box, still a 44 px tap target). Loading already uses `PostSkeletons` in the card shape; keep it.
5. A community page (`CommunityDetailScreen.tsx`): the same gradient on the header, the face stack instead of the "MU" box (initials stay as the fallback when no posts are known), "N members · Your university". Section tabs unchanged.
6. Demo content (`src/guest/fixtures.ts`, exception granted for this PR, community content only): every university community gets 3 sample posts by made-up sample students of that university (real Dubai areas from `AREAS`, everyday questions), 1 to 2 sample comments, one upcoming event in the next month, and 2 housemate cards. The demo guest is a member of their own university community, so the home feed is full. `src/lib/housematesApi.ts` filters the demo cards by university in guest mode only (the real database already filters). Update `guest.test.ts` (post count from the fixtures, plus new tests: every university community has posts, an upcoming event in 30 days and 2 housemate cards; every new name is marked sample).
7. `design/handoff/README.md`: a short "Community home (2026-11-30)" section.
8. Checks, then look at it on port 8084 at 390 and 1440, light and dark.

## Files

`src/lib/community.ts`, `src/lib/community.test.ts`, `src/lib/housematesApi.ts`, `src/components/community/campus.tsx` (new), `src/components/community/ui.tsx`, `src/components/community/PostCard.tsx`, `src/screens/CommunityScreen.tsx`, `src/screens/CommunityDetailScreen.tsx`. Outside the lane by exception: `src/guest/fixtures.ts`, `src/guest/guest.test.ts`, `design/handoff/README.md`, `design/handoff/CommunityPremium.dc.html`.

## Checks

- `npm run typecheck`, `npm run lint`, `npm test`, `npx expo-doctor`, `npx expo export --platform web` all pass.
- Demo (log-in screen, "Just looking? Explore the demo"): Community shows the berry Murdoch card with faces, "120 students · 3 new posts this week" and "Joined"; three calm rows with "N this week" and "N deals"; a full feed of Murdoch posts with mint area tags. Find more, Middlesex: 3 posts, comments, an event, 2 housemate cards; header has faces and "N members".
- 390 and 1440 wide, light and dark: no sideways scroll, text readable on the gradient.

## What could break

The home screen rewrite could break joining, opening a community or the events toggle; the fixtures change could break the existing guest tests (post counts). Both are covered by the checks above.

## Not doing

No new database calls (member faces come from posts already loaded, the Housemates row shows no count because the home screen does not load the board), no new packages, no changes to the tips files, housing, theme or navigation. No new icons (the Events chevron turns instead of adding a "chevron-down").

## Choices made without the owner (no one to ask mid-task)

- Faces are the latest people who posted in that community (we already have them). If none are known, the community's initials show instead.
- "M new posts this week" is left out when it is 0 or unknown, rather than showing "0".
- "Joined" on the campus card is a label, not a leave button, so a tap on home never leaves a community by accident; leaving stays on the community page.
- The demo guest counts as a member of their university community (sample data only, nothing is written); leaving is refused like every demo write.
- Events stays a toggle that shows upcoming events in the feed (no Events screen exists); its chevron turns down when open.
- Plan check by a fresh reviewer is covered by the Codex review of this plan and branch, since no new agents are started for this lane.

## Build notes

- `expo-linear-gradient` was already installed, so the campus card and the community header use a real gradient (no package change).
- The one-time "Ask about an area" tip already ran on the tips system (`useTipOnOpen('community')`), so it is reused unchanged.
- The feed already loaded with `PostSkeletons`; the old row-of-cards skeleton is replaced by a campus card skeleton.
- Small extras found while looking at it: initials avatars ignore a note in brackets ("Hana (sample)" shows "H", not "H("), a home post no longer repeats the university when it is the community's own name, and demo event titles no longer repeat the university.
- `npx expo-doctor`: 19/20; the one failure is "4 packages out of date" in `package.json` (Chief Architect's file, same on main, not changed here).
- Looked at in the demo on port 8084: home and a community page at 390 (light and dark) and 1440; page width equals window width (no sideways scroll).

## Codex review

Round 1 (`main...HEAD`, brief in `.review/codex-brief.md`): `VERDICT: PASS`, no findings. Nothing to fix or dismiss.
