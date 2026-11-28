// The personal first open (plan 2026-11-29): four short questions, each skippable. Pure rules only, no React
// Native imports, so they run in the unit tests. The screens and the on-phone store use these.
import type { ListingType } from '../types';
import { UNIVERSITIES, type UniversityOption } from '../constants/universities';

export type BudgetChoice = 'under2000' | 'under3000' | 'under4000' | 'none';
export type KindChoice = 'room' | 'studio' | 'home' | 'unsure';
// A move-in month is a first-of-month ISO date ("2026-12-01"); 'unsure' is "Not sure".
export type MoveInChoice = string | 'unsure';

// What someone answered. A missing field (undefined) means the question was skipped.
export interface FirstOpenAnswers {
  university?: string;
  budget?: BudgetChoice;
  moveIn?: MoveInChoice;
  kind?: KindChoice;
}

// What is kept on the phone for a signed-out visitor.
export interface StoredFirstOpen {
  done: boolean;
  answers: FirstOpenAnswers;
}

export const FIRST_OPEN_KEY = 'havenly.firstOpen.v1';
// The kind of place for an account stays on the phone too (no database column), one key per account.
export const accountKindKey = (userId: string) => `havenly.placeKind.v1:${userId}`;

export const STEP_COUNT = 4;

export const BUDGET_OPTIONS: { key: BudgetChoice; label: string; capAed: number | null }[] = [
  { key: 'under2000', label: 'Under AED 2,000', capAed: 2000 },
  { key: 'under3000', label: 'Under AED 3,000', capAed: 3000 },
  { key: 'under4000', label: 'Under AED 4,000', capAed: 4000 },
  { key: 'none', label: 'No limit', capAed: null },
];

export const KIND_OPTIONS: { key: KindChoice; label: string }[] = [
  { key: 'room', label: 'A room' },
  { key: 'studio', label: 'A studio' },
  { key: 'home', label: 'A whole home with friends' },
  { key: 'unsure', label: 'Not sure' },
];

// "A room" covers every kind where you rent one room.
export const ROOM_KINDS: readonly ListingType[] = ['residence', 'shared_room', 'private_room'];

export function budgetCap(choice: BudgetChoice | undefined): number | null {
  return BUDGET_OPTIONS.find((o) => o.key === choice)?.capAed ?? null;
}

// The saved budget (any whole AED, from Profile) read back as one of the four choices, for pre-filling.
export function budgetChoiceFor(aed: number | null | undefined): BudgetChoice | undefined {
  if (aed == null) return undefined;
  return BUDGET_OPTIONS.find((o) => o.capAed === aed)?.key;
}

// The next six months starting with the current one, as first-of-month ISO dates.
export function moveInMonths(now: Date = new Date(), count = 6): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
}

export const MOVE_IN_UNSURE = 'unsure';

// Universities with Dubai first (the app is for Dubai), then the other emirates in list order.
// `query` narrows by name, ignoring case and extra spaces.
export function universityChoices(query = '', list: readonly UniversityOption[] = UNIVERSITIES): UniversityOption[] {
  const dubai = list.filter((u) => u.emirate === 'Dubai');
  const rest = list.filter((u) => u.emirate !== 'Dubai');
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const all = [...dubai, ...rest];
  return q ? all.filter((u) => u.name.toLowerCase().includes(q) || u.emirate.toLowerCase().includes(q)) : all;
}

const UNIVERSITY_NAMES = new Set(UNIVERSITIES.map((u) => u.name));
const BUDGETS = new Set<string>(BUDGET_OPTIONS.map((o) => o.key));
const KINDS = new Set<string>(KIND_OPTIONS.map((o) => o.key));
const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(s);

// Keeps only answers that are still valid choices. Anything else (old versions, edited storage) is dropped.
export function cleanAnswers(raw: unknown): FirstOpenAnswers {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: FirstOpenAnswers = {};
  if (typeof r.university === 'string' && UNIVERSITY_NAMES.has(r.university)) out.university = r.university;
  if (typeof r.budget === 'string' && BUDGETS.has(r.budget)) out.budget = r.budget as BudgetChoice;
  if (typeof r.moveIn === 'string' && (r.moveIn === MOVE_IN_UNSURE || isMonth(r.moveIn))) out.moveIn = r.moveIn;
  if (typeof r.kind === 'string' && KINDS.has(r.kind)) out.kind = r.kind as KindChoice;
  return out;
}

// Reads what was stored on the phone. Missing or unreadable data means "not done yet".
export function parseStored(text: string | null | undefined): StoredFirstOpen {
  if (!text) return { done: false, answers: {} };
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== 'object') return { done: false, answers: {} };
    const r = raw as Record<string, unknown>;
    return { done: r.done === true, answers: cleanAnswers(r.answers) };
  } catch {
    return { done: false, answers: {} };
  }
}

export const serializeStored = (s: StoredFirstOpen) => JSON.stringify({ done: s.done, answers: cleanAnswers(s.answers) });

export function parseKind(text: string | null | undefined): KindChoice | undefined {
  return text && KINDS.has(text) ? (text as KindChoice) : undefined;
}

// ----- Housing -----

// The filter pre-set Housing starts with: a price cap and a kind of place. Null when nothing applies.
export interface HousingPreset {
  maxMonthly: number | null;
  kind: ListingType | null;
  kindGroup: 'room' | null;
}

export interface PresetSource {
  budgetAed: number | null;
  kind: KindChoice | undefined;
}

export function presetFrom(src: PresetSource): HousingPreset | null {
  const maxMonthly = src.budgetAed != null && src.budgetAed > 0 ? src.budgetAed : null;
  const kind: ListingType | null = src.kind === 'studio' ? 'studio' : src.kind === 'home' ? 'home' : null;
  const kindGroup = src.kind === 'room' ? 'room' : null;
  if (maxMonthly == null && kind == null && kindGroup == null) return null;
  return { maxMonthly, kind, kindGroup };
}

// For a signed-out visitor: straight from the on-phone answers.
export const presetFromAnswers = (a: FirstOpenAnswers) => presetFrom({ budgetAed: budgetCap(a.budget), kind: a.kind });

// A stable key so Housing applies the same pre-set only once.
export const presetKey = (p: HousingPreset | null) => (p ? `${p.maxMonthly ?? ''}|${p.kind ?? ''}|${p.kindGroup ?? ''}` : '');

// "Under AED 3,000 · a room": what the pre-set line on Housing names.
export function presetSummary(p: HousingPreset): string {
  const parts: string[] = [];
  if (p.maxMonthly != null) parts.push(`Under AED ${p.maxMonthly.toLocaleString('en-US')}`);
  if (p.kindGroup === 'room') parts.push('a room');
  else if (p.kind === 'studio') parts.push('a studio');
  else if (p.kind === 'home') parts.push('a whole home');
  return parts.join(' · ');
}

export const housingTitle = (university: string | null | undefined) =>
  university ? `Places near ${university}` : 'Find your place near campus';

// ----- Accounts -----

export interface ProfileSnapshot {
  university: string | null;
  budget_aed?: number | null;
  move_in_month?: string | null;
}

// The answers a new account starts with: what is already on the profile wins, then what the
// visitor answered on this phone before making the account.
export function carryOver(visitor: FirstOpenAnswers, profile: ProfileSnapshot, accountKind?: KindChoice, months: readonly string[] = moveInMonths()): FirstOpenAnswers {
  const out: FirstOpenAnswers = { ...cleanAnswers(visitor) };
  if (profile.university && UNIVERSITY_NAMES.has(profile.university)) out.university = profile.university;
  const savedBudget = budgetChoiceFor(profile.budget_aed);
  if (savedBudget) out.budget = savedBudget;
  // A saved budget that is not one of the four choices (typed in Profile) is kept: no pre-fill, so the
  // question starts empty and skipping it writes nothing.
  else if (profile.budget_aed != null) delete out.budget;
  if (profile.move_in_month && months.includes(profile.move_in_month)) out.moveIn = profile.move_in_month;
  if (accountKind) out.kind = accountKind;
  // A visitor's month that has passed since is not offered again.
  if (out.moveIn && out.moveIn !== MOVE_IN_UNSURE && !months.includes(out.moveIn)) delete out.moveIn;
  return out;
}

export interface AccountWrites {
  // profiles: always marks onboarding done; university only when answered.
  profile: { has_completed_onboarding: true; university?: string };
  // profile_private (saveOwnRow): only the questions answered. Null when there is nothing to write.
  private: { budget_aed?: number | null; move_in_month?: string | null } | null;
  // Kept on the phone: the kind of place, when answered.
  kind: KindChoice | undefined;
}

// Exactly what finishing the steps writes for an account. A skipped question writes nothing.
export function accountWrites(a: FirstOpenAnswers): AccountWrites {
  const clean = cleanAnswers(a);
  const profile: AccountWrites['profile'] = { has_completed_onboarding: true };
  if (clean.university) profile.university = clean.university;
  const priv: NonNullable<AccountWrites['private']> = {};
  if (clean.budget) priv.budget_aed = budgetCap(clean.budget);
  if (clean.moveIn) priv.move_in_month = clean.moveIn === MOVE_IN_UNSURE ? null : clean.moveIn;
  return { profile, private: Object.keys(priv).length ? priv : null, kind: clean.kind };
}

export const KIND_LABEL: Record<KindChoice, string> = { room: 'A room', studio: 'A studio', home: 'A whole home with friends', unsure: 'Not sure' };
