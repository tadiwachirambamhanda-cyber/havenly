# Handoff: Havenly v2 look (housing and community)

For the coding agent building F14 to F24. Approved by the founder on 2026-11-25 (Housing and Community first, then the rest). Live canvas: https://claude.ai/artifact/3ae2kXBT5Kjp7SS6DbxWgF (private to the founder; the `.dc.html` files here are the same screens). The v1 housing handoff is kept in `v1-housing/` for layouts that did not change.

Note: the prototypes link between screens in Main → Community → listing → community → new post. In the files here, `Main.dc.html` is saved as `Housing.dc.html`; links inside them still say `Main.dc.html`. No screenshots are saved: open the canvas link, or a `.dc.html` file in the design canvas, to see them.

## Tokens

The app keeps its token names (`src/theme/tokens.ts`); only the values change. New tokens are marked new.

| Token | Light | Dark | Use |
|---|---|---|---|
| `sand` (ground) | `#FBF7F2` | `#141012` | Screen background |
| `white` (surface) | `#FFFFFF` | `#1F191C` | Cards, sheets, fields |
| `ink` | `#1C1418` | `#F6EEF0` | Text, Verified pill (light) |
| `inkSoft` | `#6A5E62` | `#B9AAAF` | Secondary text |
| `line` | `#EDE3DC` | `#33292D` | Card borders, dividers |
| `fieldLine` | `#8E8085` | `#6E5F64` | Field and outline-button edges (3:1) |
| `coral` (accent as text, icons) | `#C8234F` | `#FF6B8E` | Links, icons, the logo's full stop and mark |
| `coralFill` (accent as fill) | `#C8234F` | `#D92B5A` | Primary buttons, selected chips, active tab, your-university card; white text on it |
| `coralSoft` | `#FCE4EA` | `#3D1D27` | Soft berry chips, avatar backgrounds |
| `mintBg` (new) | `#D6F5E8` | `#123A2D` | Community moments: liked, Bills included, Housemates, area tag selected, rent split panel |
| `mintText` (new) | `#0B6B4C` | `#7DECC3` | Text and icons on mintBg |
| `mintFill` (new) | `#0B6B4C` | `#5FE0B1` | "Going" when on; text on it `#FFFFFF` light, `#0B2A20` dark |
| `dealBg` (sun) | `#FFE08A` | `#3D3010` | Student deal tag, perks |
| `dealText` (sun) | `#6B4000` | `#FFD45C` | Text on dealBg; "Get code" button fill (with dealBg as its text) |
| `tintBg` | `#F2E9E2` | `#2B2226` | Quiet tags (kind of place), review chips |
| `photo` (new) | `#EFE3DB` | `#2B2226` | Empty photo boxes |
| `verifiedBg` / `verifiedText` (new) | `#1C1418` / `#FFFFFF` | `#F6EEF0` / `#141012` | "Verified by Havenly" pill: never berry, mint or sun |
| `tabBg` / `tabInk` (new) | `#1C1418` / `#CDBFC4` | `#F6EEF0` / `#3A3034` | Floating tab bar and its inactive items; active item is `coralFill` with white |
| `errorBg` / `errorText` | `#FCE8E6` / `#8E1B12` | `#3A1F1B` / `#FFB4A8` | Errors, "Reported N times", Report in menus |

Contrast checked: text on ground and surface 4.5:1 or better in both themes; white on `coralFill` 5.5:1 (light) and 4.7:1 (dark); mint and sun text on their backgrounds 5.7:1 and 6.9:1.

Type: Schibsted Grotesk 800 for titles and prices (31 px screen titles, 24 to 27 px prices and listing names, 19 px section titles, letter-spacing -0.5 to -0.8 px); Hanken Grotesk for everything else (15 to 16 px body, 13 to 14 px secondary, 700 for labels and buttons). Uppercase 13 px 700 with 0.6 px spacing only for small section labels ("MY COMMUNITIES").

Shape and spacing: 20 px screen gutters; cards radius 22, border 1 px `line`, padding 14 to 16; buttons, filters and tags follow "Buttons" below (no pills); touch targets 44 px or more (primary buttons 54); gaps 8 / 12 / 16 / 18. The floating tab bar: 70 px tall, radius 35, 14 px from the sides and 22 px from the bottom, five items. Shadows only on the floating "Write a post" button and open menus.

## Buttons

Chosen by the founder on 2026-11-27 on the canvas board "Button styles: three options": **B, with A's filled main button**. This replaces "chips and buttons are pills" in the screens below. Built in `src/components/housing/parts.tsx` (`PrimaryButton`, `SecondaryButton`, `TextButton`, `FilterRow` / `FilterTab`, `TagLine`, `IconCountButton`) and `src/components/community/ui.tsx` (`Pill`, `ChoiceChip`).

| Piece | Look | Use |
|---|---|---|
| Main button (from A) | Filled `coralFill`, white text (Hanken 800, 16 px), 54 px tall, 14 px corner radius: a soft rectangle, not a pill | The ONE primary action per screen: "Enquire or book a viewing", Post, Save, Send |
| Secondary filled button | `coralSoft` background, berry (`coral`) text, 12 px radius, 44 to 48 px tall | Only where a text button is truly not enough (for example "Find housemates for this home") |
| Text button (B) | Berry (`coral`) text, underlined, Hanken 700 14 px, 44 px tap area, no box | Secondary actions: "Enquire with friends", "Ask about <area>", "Open in Maps", "Use a different code" |
| Filters (B) | Plain words with a small chevron when they open choices, 44 px tall, no box. The chosen one: ink text and a 3 px `coralFill` underline; the others `inkSoft`. A 1 px `line` rule runs under the whole row | Housing filters and their options, a community's Posts / Housemates / Events / Perks, enquiry choices, housemate filters |
| Tags (B) | One line of coloured text separated by " · ", no boxes: Verified = ink with a check icon; Student deal = `dealText`; Bills included = `mintText`; Sample = ink bold "Sample"; Not yet checked = `inkSoft` | Result cards (in the card body, not on the photo), Saved, the listing page; amenities are a text line too |
| Post actions (B) | Plain icon + count, 44 px tall, no container; `inkSoft`, liked = `mintText` with a filled heart | Like and comment on posts |
| Toggles that stay filled | Soft rectangles, 12 px radius: "I'm going" (`coralSoft`) / "Going" (`mintFill`), Join (`coralSoft`, or white on a berry header) / Joined (`mintBg`), "Get code" (`dealText`) | |

Rules: 44 px minimum tap areas and a visible pressed state everywhere (Apple HIG): buttons settle slightly and filled ones dim a little; text buttons, filters and post actions fade to about 55 %. Nothing is fully rounded except avatars and the round icon buttons (back, the save heart, close). The floating tab bar stays as it is. Small read-only status labels (enquiry status, "Reported 3 times") keep a box but with a 6 px radius.

## Screens

**Housing** (`Housing.dc.html`). Logo (mark and wordmark in berry) and the bell with an unread dot. Title "Find your place near campus". Search field. Four pill filters: "Under AED 3,000", "Kind of place", "Who it's for", "More filters" (selected = berry fill). Count and sort. Result cards: photo (178 px) with Verified or Student deal pill top left and the save heart top right; price in 24 px with "per month"; "Bills included" mint chip; name; kind · area; commute line with icon. A mint banner between results: "Not sure about an area? 12 students talking about Al Barsha this week" opens that area in Community. Student deal: rate, then the normal price struck through.

**Community** (`Community.dc.html`). Title and an outline "Post" button. "MY COMMUNITIES": horizontal cards, your university first as a berry card ("Your university · 8 new"), joined ones white, then "Find more". Three shortcuts: Housemates (mint), Events (white), Perks (sun). "LATEST FROM YOUR COMMUNITIES": post cards (avatar initial, name, university · time, ⋯ menu, text, area tag chip with pin, like and comment pills: liked = mint); an event card with a berry date block and "I'm going" (on = mint fill with a tick); a perk card in sun with "Get code".

**Listing page** (`ResidenceDetail.dc.html`). Photo gallery (320 px, back and save, "1 / 8"), then a sheet overlapping it by 24 px. Verified and kind pills, name, area. Cost card: price for the home, bills line, then the mint split panel (people stepper 1 to 10, "About AED X to Y each a month", deposit each), then "To move in" rows and total. "Getting to campus" rows and "Open in Maps". "Students talking about this area": up to 3 tagged posts and "Ask about <area>". Fixed bottom: "Enquire or book a viewing" (primary) and "Enquire with friends" (text button). The split replaces the old SplitRent sheet; the stepper defaults to the number of bedrooms.

**A community** (`CommunityDetail.dc.html`). Berry header with back, Join / Joined, the community's initials, name and "[N] members · Your university". Four section pills: Posts, Housemates, Events, Perks (selected = ink fill). Posts with comments shown under them; the ⋯ menu holds "Report post" (error colour) and "Block <name>". Housemates shows only matching cards with "Message <name>" and "My housemate card". Perks shows the personal code in a dashed box. Floating "Write a post" button.

**Community home (2026-11-30)** (`CommunityPremium.dc.html`, Option 1 "Campus card", chosen by the owner; replaces the "MY COMMUNITIES" row and the three coloured shortcuts above). Title "Community" with a berry underlined "New post" text button and the messages icon. The **campus card**: the student's university as one card, radius 24, a berry gradient (`coralFill` to `#8E1438`, 150°) with a soft berry shadow, "YOUR UNIVERSITY" (12 px 700, 0.6 px spacing), the name in Schibsted Grotesk 800 22 px, up to 3 member initials circles (26 px, 2 px white ring, overlapping 8 px, the latest people who posted there) plus a "+" circle, and "N students · M new posts this week" (a half that is unknown or 0 is left out). Join is a white soft rectangle with berry text; Joined is a `mintBg` label (leaving stays on the community page). Tapping the card opens the community. Other joined communities are list rows under it, then "Find more communities" as a berry text link (no dashed box). The **list rows**: Housemates, Events, Perks as 54 px rows with a small icon (`mintText` / `coralFill` / `dealText`), the label in Hanken 700 15 px, a soft `inkSoft` count on the right where known ("2 this week", "5 deals"), a chevron, and 1 px `line` dividers; no coloured tiles. Events still opens the upcoming events in the feed (its chevron turns down). Post cards keep padding 16 with about 10 px between parts; the area tag is mint text with a pin, no box and no underline. A community page's header uses the same gradient, with member faces in place of the initials box (initials stay when no one is known).

**Profile (2026-11-30)** (`ProfilePremium.dc.html`, Option 1 "Student card", chosen by the owner). Title "Profile" with the settings button. The **student card**: the same berry gradient, radius 24 and shadow as the campus card (`BerryGradient` in `src/components/community/campus.tsx`), a 60 px photo or initial with a white ring, the name in Schibsted Grotesk 800 21 px, the university in Hanken 600 13 px at 85 % (or "Add your university"), and Edit as a white soft rectangle with berry text. Under a faint white line, "LOOKING FOR" and the saved budget, move-in month, housemate choice and kind of place; when nothing is set, "Set your budget and move-in month"; both open Edit profile. The bio sits under the card in normal text. Then the calm list rows Community uses (`src/components/community/ListRow.tsx`): My enquiries ("1 new reply" when a residence update is unread, with a berry dot; otherwise "N open"), Saved places (the count), Enquire with friends ("N groups"; opens in place to show the groups and "Join with a code"), Alerts ("Price drops on", "New places on", "Both on" or "Off"; opens its own small Alerts page with the two switches) and Notifications (dot when unread). "ACCOUNT": Change password, Log out, Delete account (error colour), with the same confirm sheets. The email is a read-only row in Settings. Loading shows the card and row shapes. The demo shows a filled-in sample student with one enquiry the residence has answered.

**Listing page (2026-11-30)** (`ListingPremium.dc.html`, Option 1 "Price you can trust", chosen by the owner; replaces the photo, title block, cost card and fixed bottom of "Listing page" above). A 300 px swipeable photo (tap opens the photos full screen, back, save and "1 / 8" as before) with a soft ink fade along its bottom carrying the tags in white uppercase 12 px 700 ("VERIFIED" with a check, tappable for the Verified explainer; "STUDENT DEAL"; "SAMPLE"), the name in Schibsted Grotesk 800 24 px white and "kind · area" in white at 85 %. With no photos the placeholder stays and the tags, name and area sit on the page in dark text. Under the photo: the trust line ("What does Verified mean?"), then the **fact strip**: up to three cells between 1 px `line` rules, the commute to the student's university (the first-open answer for visitors) or else the shortest ("12 min" / "bus to Middlesex"), who it's for ("Female only" / "who it's for"), and bills ("Bills in" in `mintText` / "in the rent", or "Bills extra" / "about AED 450 to 700"); a fact with no data is left out. Then **one money card** (white, radius 22, 1 px line): the price in Schibsted 800 26 px with "per month" ("per month for the home") and the normal price struck through for deals, the bills line, the mint rent split for whole homes, a small "TO MOVE IN" label, the cost rows and the total in `coral` 16 px; "Price on request" when there is none. The other sections keep their order with more space between them. The **bottom bar** is white with a 1 px top line: the price (Schibsted 800 17 px) with "per month · bills in" (or "bills extra", or "a month for the home") on the left and "Enquire or book" (filled `coralFill`, 54 px) on the right; with no price the button takes the whole row. "You have enquired", "Currently full", the sample notice, "Enquire with friends" (just above the row, whole homes) and the free-account note stay. Loading shows the photo, name, fact strip and money card shapes. Built in `src/screens/ResidenceDetailScreen.tsx` with `listingFacts`, `heroTags` and `barPriceNote` in `src/components/housing/listingModel.ts`.

**New post** (`CreatePost.dc.html`). A sheet over the dimmed screen. Cancel, title, Post (disabled until there is text). "Posting in <community>" picker. Text box. Photos "N of 4" with an add tile. "Tag an area or a listing · optional" with the chosen tag in mint and a note that tagged posts show on that area's listings. Footer note that name, photo and university show, and anyone can report.

**Review queue, team** (`ReviewQueue.dc.html`). Title and "N to review". An explainer line. Each item: kind, "Reported N times" (error), "Hidden by reports" (ink) when auto-hidden at 3, where it was and who wrote it, the text, the reasons, then Hide (primary) and Keep; once decided, a mint line "Hidden for everyone" or "Kept and visible" with Undo. Empty state: "Nothing to review. New reports show up here."

## States to build (not all drawn)

Every screen: loading (skeletons in the card shapes), error (a `StateBlock` with "Try again"), empty (Housing: no matches with "Clear filters"; Community: no communities joined with "Find your university"; a community: "No posts yet. Ask the first question."; listing: no area posts yet, just "Ask about <area>"). Signed out: Community and posting open the sign-in sheet with why. Photos uploading on New post; post failed keeps the text.

## Choices

- Berry `#C8234F` evolves the oxblood: same family, much brighter, still 5:1 with white. The logo takes it.
- Mint is the "people" colour (likes, going, bills included, the split panel), so community and the friendly parts of housing feel related. Sun is only money-saving (deals, perks). Verified stays ink so trust never looks like a promotion.
- Same cards, pills and tab bar in both halves; Community leans on mint and berry blocks, housing on photos and prices.
