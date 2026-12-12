import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createDemoClient, GUEST_BLOCKED_CODE, GUEST_BLOCKED_MESSAGE } from './demoClient';
import { createSwitchingClient } from './clientSwitch';
import { createFixtures, SAMPLE_IMAGE_BASE, SAMPLE_LISTING_IMAGE_BASE, GUEST_USER_ID, GUEST_HOUSEMATE_CARDS } from './fixtures';
import { splitRent } from '../lib/rentSplit';
import { isStudentFriendly } from '../lib/ranking';
import { enterGuestMode, exitGuestMode, isGuestMode, subscribeGuestBlocked, subscribeGuestMode } from './guestState';

afterEach(() => exitGuestMode());

function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => allStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => allStrings(v, out));
  return out;
}

describe('guest state', () => {
  it('is off by default, turns on and off, and tells subscribers', () => {
    let calls = 0;
    const unsubscribe = subscribeGuestMode(() => calls++);
    expect(isGuestMode()).toBe(false);
    enterGuestMode();
    enterGuestMode(); // already on: no second notification
    expect(isGuestMode()).toBe(true);
    exitGuestMode();
    expect(isGuestMode()).toBe(false);
    expect(calls).toBe(2);
    unsubscribe();
  });
});

describe('fixtures contain no real data', () => {
  const data = createFixtures();

  it('marks every account as a sample or the guest', () => {
    for (const p of data.profiles as any[]) {
      expect(p.username === 'guest_demo' || p.username.startsWith('sample')).toBe(true);
      expect(p.id === GUEST_USER_ID || p.id.startsWith('sample-')).toBe(true);
    }
  });

  it('has no email addresses or phone numbers anywhere', () => {
    const text = allStrings(data);
    expect(text.some((s) => /@/.test(s))).toBe(false);
    // Image paths contain folder IDs made of digits; the image test below covers them.
    const prose = text.filter((s) => !/\.(jpg|jpeg|png|webp)$/i.test(s) && !/^https?:\/\//.test(s));
    const withoutDates = prose.map((s) => s.replace(/\d{4}-\d{2}-\d{2}/g, ''));
    expect(withoutDates.some((s) => /\+?\d[\d\s-]{8,}/.test(s))).toBe(false);
  });

  it('only points at the public sample images', () => {
    for (const post of data.posts as any[]) {
      if (post.image_url) expect(post.image_url.startsWith(SAMPLE_IMAGE_BASE)).toBe(true);
    }
    // Two image sources only: our own public sample store, and the free-licence Unsplash photos on the sample
    // listings (the same photos the live sample listings show). Anything else is a mistake.
    const urls = allStrings(data).filter((s) => /^https?:\/\//.test(s));
    expect(urls.every((u) => u.startsWith(SAMPLE_IMAGE_BASE) || u.startsWith(SAMPLE_LISTING_IMAGE_BASE))).toBe(true);
    for (const r of data.residences as any[]) {
      for (const u of r.photo_urls) expect(u.startsWith(SAMPLE_LISTING_IMAGE_BASE)).toBe(true);
    }
  });

  it('labels every post, comment, event, residence and offer as a sample', () => {
    for (const post of data.posts as any[]) expect(post.body).toContain('(Sample post)');
    for (const c of data.comments as any[]) expect(c.body).toContain('(Sample comment)');
    for (const e of data.events as any[]) expect(e.description).toContain('(Sample event)');
    for (const r of data.residences as any[]) expect(r.description).toContain('(Sample listing)');
    for (const o of data.offers as any[]) expect(o.description).toContain('(Sample offer)');
  });
});

describe('demo client reads', () => {
  const client = createDemoClient();

  it('filters, orders and limits like the app expects', async () => {
    const { data } = await client.from('posts').select('*').eq('tag', 'Padel').order('created_at', { ascending: false }).limit(5);
    expect(data.length).toBe(1);
    expect(data[0].title).toBe('Padel night this Thursday');
    const newestFirst = await client.from('posts').select('*').order('created_at', { ascending: false });
    const times = newestFirst.data.map((p: any) => p.created_at);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('resolves the embedded relations the feed asks for', async () => {
    const { data } = await client.from('posts').select('*, author:profiles!posts_author_id_fkey(*), community:communities(name)').order('like_count', { ascending: false }).limit(3);
    expect(data[0].author.username.startsWith('sample')).toBe(true);
    expect(data.some((p: any) => p.community?.name)).toBe(true);
  });

  it('resolves one-to-many embeds, search, in-lists and single rows', async () => {
    const res = await client.from('residences').select('*, room_types(*)').eq('is_active', true);
    expect(res.data[0].room_types.length).toBeGreaterThan(0);
    const search = await client.from('communities').select('*').ilike('name', '%padel%');
    expect(search.data.length).toBe(1);
    const inList = await client.from('posts').select('*').in('id', ['post-gym', 'post-padel']);
    expect(inList.data.length).toBe(2);
    const one = await client.from('posts').select('*').eq('id', 'post-gym').single();
    expect(one.data.title).toContain('gym');
    const none = await client.from('posts').select('*').eq('id', 'missing').maybeSingle();
    expect(none.data).toBeNull();
    expect(none.error).toBeNull();
  });

  it('answers head counts and unknown tables without throwing', async () => {
    const counted = await client.from('posts').select('*', { count: 'exact', head: true });
    // Every sample post, counted (8 interest posts plus 3 for each university community).
    expect(counted.count).toBe(createFixtures().posts.length);
    expect(counted.count).toBeGreaterThan(8);
    expect((await client.from('no_such_table').select('*')).data).toEqual([]);
  });

  it('serves only upcoming events when asked', async () => {
    const { data } = await client.from('events').select('*').gte('event_date', new Date().toISOString()).order('event_date', { ascending: true }).limit(10);
    expect(data.length).toBeGreaterThan(0);
  });
});

function expectBlocked(result: any) {
  expect(result.data).toBeNull();
  expect(result.error?.code).toBe(GUEST_BLOCKED_CODE);
  expect(result.error?.message).toBe(GUEST_BLOCKED_MESSAGE);
}

describe('demo client refuses every write', () => {

  it('blocks insert, update, upsert and delete, including chained calls', async () => {
    const client = createDemoClient();
    expectBlocked(await client.from('posts').insert({ title: 'x' }));
    expectBlocked(await client.from('posts').insert({ title: 'x' }).select().single());
    expectBlocked(await client.from('profiles').update({ bio: 'x' }).eq('id', GUEST_USER_ID));
    expectBlocked(await client.from('follows').upsert({ follower_id: GUEST_USER_ID, following_id: 'sample-maya' }));
    expectBlocked(await client.from('events').delete().eq('id', 'event-padel'));
  });

  it('blocks rpc calls, storage writes, auth writes and edge functions', async () => {
    const client = createDemoClient();
    expectBlocked(await client.rpc('toggle_post_like', { post_id_input: 'post-gym' }));
    expectBlocked(await client.rpc('delete_own_account'));
    expectBlocked(await client.storage.from('post-images').upload('a.jpg', new Blob()));
    expectBlocked(await client.storage.from('post-images').remove(['a.jpg']));
    expectBlocked(await client.auth.signUp({ email: 'a@b.c', password: 'x' }));
    expectBlocked(await client.auth.signInWithPassword({ email: 'a@b.c', password: 'x' }));
    expectBlocked(await client.auth.updateUser({ password: 'x' }));
    expectBlocked(await client.functions.invoke('anything'));
  });

  it('leaves the sample data unchanged after attempted writes', async () => {
    const client = createDemoClient();
    await client.from('posts').insert({ id: 'new', title: 'x' });
    await client.from('posts').delete().neq('id', 'nothing');
    await client.from('profiles').update({ display_name: 'Hacked' });
    const posts = await client.from('posts').select('*');
    expect(posts.data.length).toBe(createFixtures().posts.length);
    expect(posts.data.find((p: any) => p.id === 'new')).toBeUndefined();
    const profiles = await client.from('profiles').select('*');
    expect(profiles.data.some((p: any) => p.display_name === 'Hacked')).toBe(false);
  });

  it('stubs Realtime so screens that subscribe do not break', async () => {
    const client = createDemoClient();
    const channel = client.channel('x').on('postgres_changes', {}, () => {}).subscribe();
    expect(typeof channel.unsubscribe).toBe('function');
    await expect(client.removeChannel(channel)).resolves.toBeDefined();
  });

  it('tells the banner whenever a change is refused, and not on plain reads', async () => {
    const client = createDemoClient();
    let blocked = 0;
    const off = subscribeGuestBlocked(() => blocked++);
    await client.from('posts').select('*');
    expect(blocked).toBe(0);
    await client.from('posts').insert({ title: 'x' });
    await client.rpc('toggle_post_like', {});
    expect(blocked).toBe(2);
    // The streak counter runs by itself on load: refused, but silent.
    expectBlocked(await client.rpc('bump_streak'));
    expect(blocked).toBe(2);
    off();
  });

  it('lets a guest leave the demo through signOut', async () => {
    enterGuestMode();
    await createDemoClient().auth.signOut();
    expect(isGuestMode()).toBe(false);
  });
});

describe('the switch keeps guest mode away from the real client', () => {
  function makeRealClient() {
    const touched: string[] = [];
    const trap = (name: string) => () => { touched.push(name); throw new Error(`real client used: ${name}`); };
    const real = {
      from: trap('from'), rpc: trap('rpc'), channel: trap('channel'), removeChannel: trap('removeChannel'),
      auth: { signOut: trap('auth.signOut'), getSession: trap('auth.getSession') },
      storage: { from: trap('storage.from') },
    };
    return { real, touched };
  }

  it('sends every call to the demo client while guest mode is on', async () => {
    const { real, touched } = makeRealClient();
    const switching: any = createSwitchingClient(real, createDemoClient(), isGuestMode);
    enterGuestMode();
    await switching.from('posts').select('*');
    await switching.from('posts').insert({ title: 'x' });
    await switching.rpc('claim_offer', { offer_id_input: 'offer-1' });
    switching.channel('x').subscribe();
    await switching.auth.getSession();
    switching.storage.from('post-images').getPublicUrl('a.jpg');
    expect(touched).toEqual([]);
  });

  it('goes back to the real client once the demo is left', () => {
    const { real, touched } = makeRealClient();
    const switching: any = createSwitchingClient(real, createDemoClient(), isGuestMode);
    enterGuestMode();
    exitGuestMode();
    expect(() => switching.from('posts')).toThrow('real client used: from');
    expect(touched).toEqual(['from']);
  });

  it('closes a live-updates channel opened in the demo with the demo client, even after the demo ended', async () => {
    const { real, touched } = makeRealClient();
    const switching: any = createSwitchingClient(real, createDemoClient(), isGuestMode);
    enterGuestMode();
    const channel = switching.channel('inbox').subscribe();
    exitGuestMode();
    await expect(switching.removeChannel(channel)).resolves.toBe('ok');
    expect(touched).toEqual([]);
  });

  it('still closes a real channel with the real client outside the demo', () => {
    const { real, touched } = makeRealClient();
    const switching: any = createSwitchingClient(real, createDemoClient(), isGuestMode);
    exitGuestMode();
    expect(() => switching.removeChannel({ topic: 'realtime:inbox' })).toThrow('real client used: removeChannel');
    expect(touched).toEqual(['removeChannel']);
  });
});

describe('the guest folder stays self-contained', () => {
  it('never imports the real Supabase client or storage', () => {
    const dir = __dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    for (const f of files) {
      const text = readFileSync(path.join(dir, f), 'utf8');
      expect(text, f).not.toMatch(/from ['"]@\/lib\/supabase['"]/);
      expect(text, f).not.toMatch(/createClient\(/);
      expect(text, f).not.toMatch(/\bfetch\(/);
      expect(text, f).not.toMatch(/AsyncStorage|localStorage|sessionStorage|secureStorage/);
    }
  });
});

describe('housing sample listings show the new screens', () => {
  const residences = createFixtures().residences as any[];
  const rooms = createFixtures().room_types as any[];

  it('has a whole 3 bedroom home whose split is the design example', () => {
    const home = residences.find((r) => r.listing_type === 'home');
    expect(home).toBeDefined();
    expect(home.bedrooms).toBe(3);
    const room = rooms.find((r) => r.residence_id === home.id);
    expect(room.price_aed).toBe(9000);
    expect(room.billing_period).toBe('month');
    const split = splitRent({
      rentAed: room.price_aed,
      depositAed: home.deposit_aed,
      feesAed: home.move_in_fee_aed,
      bills: { kind: 'range', minAed: home.bills_min_aed, maxAed: home.bills_max_aed },
      people: home.bedrooms,
    });
    expect(split?.monthlyEachMin).toBe(3150);
    expect(split?.monthlyEachMax).toBe(3233);
  });

  // The demo shows the same labelled samples as the live app: a made-up place is never shown as checked.
  it('marks every listing as a sample and none as Verified; has a student-rate listing with a lower price, and commute times', () => {
    expect(residences.every((r) => r.is_sample === true && r.is_verified === false)).toBe(true);
    const rated = residences.find((r) => r.student_rate_aed != null);
    expect(rated).toBeDefined();
    const room = rooms.find((r) => r.residence_id === rated.id);
    const monthly = room.billing_period === 'year' ? room.price_aed / 12 : room.price_aed;
    expect(rated.student_rate_aed).toBeLessThan(monthly);
    expect(residences.every((r) => Array.isArray(r.commutes) && r.commutes.length > 0)).toBe(true);
    expect(residences.some((r) => isStudentFriendly({ billsIncluded: r.bills_included, studentDealTypes: r.student_deal_types, studentRateAed: r.student_rate_aed }))).toBe(true);
  });
});

describe('demo communities', () => {
  it('has a community for every university in the app list (Middlesex and the rest), with unique ids', async () => {
    const { UNIVERSITIES } = await import('../constants/universities');
    const data = createFixtures();
    const campus = (data.communities as any[]).filter((c) => c.category === 'campus');
    for (const u of UNIVERSITIES) expect(campus.some((c) => c.related_university === u.name), u.name).toBe(true);
    const ids = (data.communities as any[]).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Community never looks empty in the demo (2026-11-30).
  it('gives every university community 2 to 3 sample posts by its own students, tagged with real areas, and an event in the next month', async () => {
    const { AREAS } = await import('../constants/areas');
    const data = createFixtures();
    const now = Date.now();
    const month = now + 31 * 24 * 60 * 60 * 1000;
    for (const c of (data.communities as any[]).filter((x) => x.category === 'campus')) {
      const posts = (data.posts as any[]).filter((p) => p.community_id === c.id);
      expect(posts.length, c.name).toBeGreaterThanOrEqual(2);
      expect(posts.length, c.name).toBeLessThanOrEqual(3);
      for (const p of posts) {
        expect(p.body).toContain('(Sample post)');
        expect((AREAS as readonly string[]).includes(p.area), p.area).toBe(true);
        const author = (data.profiles as any[]).find((x) => x.id === p.author_id);
        expect(author?.university, c.name).toBe(c.related_university);
        expect(author?.display_name).toContain('(sample)');
        // The comment count on the card matches the sample comments the post page shows.
        expect((data.comments as any[]).filter((x) => x.post_id === p.id).length).toBe(p.comment_count);
      }
      const upcoming = (data.events as any[]).filter((e) => e.community_id === c.id && new Date(e.event_date).getTime() > now && new Date(e.event_date).getTime() < month);
      expect(upcoming.length, c.name).toBeGreaterThanOrEqual(1);
    }
    for (const cm of data.comments as any[]) expect(cm.body).toContain('(Sample comment)');
    const ids = [...(data.posts as any[]), ...(data.profiles as any[]), ...(data.events as any[]), ...(data.comments as any[])].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('makes the demo guest a member of their own university community only, so the home feed is full', () => {
    const data = createFixtures();
    const rows = data.community_members as any[];
    expect(rows.length).toBe(1);
    expect(rows[0].user_id).toBe(GUEST_USER_ID);
    const c = (data.communities as any[]).find((x) => x.id === rows[0].community_id);
    expect(c.related_university).toBe((data.profiles as any[]).find((p) => p.id === GUEST_USER_ID).university);
  });

  it('has two sample housemate cards for every university, each marked as a sample', async () => {
    const { UNIVERSITIES } = await import('../constants/universities');
    for (const u of UNIVERSITIES) {
      const cards = GUEST_HOUSEMATE_CARDS.filter((c) => c.university === u.name);
      expect(cards.length, u.name).toBe(2);
    }
    for (const c of GUEST_HOUSEMATE_CARDS) expect(c.note).toContain('Sample card');
    expect(new Set(GUEST_HOUSEMATE_CARDS.map((c) => c.user_id)).size).toBe(GUEST_HOUSEMATE_CARDS.length);
  });
});

describe('demo profile', () => {
  it('is a filled-in sample student with a "Looking for" summary and alert switches', async () => {
    const { preferenceSummary } = await import('../lib/profilePrefs');
    const client = createDemoClient();
    const { data: me } = await client.from('profiles').select('*').eq('id', GUEST_USER_ID).single();
    expect(me.display_name).toContain('(sample)');
    expect(me.university).toBeTruthy();
    expect(me.bio).toContain('Sample');
    const { data: priv } = await client.from('profile_private').select('*').eq('user_id', GUEST_USER_ID).maybeSingle();
    expect(preferenceSummary(priv)).toBeTruthy();
    expect(priv.alert_price_drops).toBe(true);
  });

  it('has 2 to 4 saved sample places, one of them cheaper since it was saved, read only', async () => {
    const { priceDrops } = await import('../components/housing/savedModel');
    const client = createDemoClient();
    const saved = await client.from('saved_residences').select('residence_id, created_at').eq('user_id', GUEST_USER_ID).order('created_at', { ascending: false });
    const ids = (saved.data as { residence_id: string }[]).map((r) => r.residence_id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(ids.length).toBeLessThanOrEqual(4);
    const res = await client.from('residences').select('*, room_types(*)').eq('is_active', true).in('id', ids);
    expect(res.data).toHaveLength(ids.length);
    for (const r of res.data as any[]) expect(r.is_sample).toBe(true);
    const notes = await client.from('notifications').select('residence_id, old_price_aed, new_price_aed, created_at, is_read')
      .eq('recipient_id', GUEST_USER_ID).eq('type', 'price_drop').in('residence_id', ids);
    // Already read, so opening Notifications never tries to mark them (a blocked write).
    for (const n of notes.data as any[]) expect(n.is_read).toBe(true);
    const drops = priceDrops(res.data as any[], notes.data as any[]);
    expect(Object.keys(drops)).toHaveLength(1);
    expect(Object.values(drops)[0].saving).toBeGreaterThan(0);
  });

  it('has one sample enquiry on a sample residence that the residence has answered', async () => {
    const client = createDemoClient();
    const { count } = await client.from('housing_enquiries').select('id', { count: 'exact', head: true })
      .eq('user_id', GUEST_USER_ID).in('status', ['new', 'contacted', 'viewing_booked']);
    expect(count).toBe(1);
    const { data } = await client.from('housing_enquiries').select('*, residence:residences(id, name)').eq('user_id', GUEST_USER_ID);
    expect(data[0].status).toBe('contacted');
    expect(data[0].residence?.name).toContain('Sample');
    expect(data[0].message).toContain('Sample');
  });

  it('answers the privacy functions from sample data: never on the team, own enquiries only, writes still blocked', async () => {
    const client = createDemoClient();
    expect(await client.rpc('am_i_admin')).toEqual({ data: false, error: null });
    const { data, error } = await client.rpc('enquiry_full').select('contact_phone, created_at')
      .eq('user_id', GUEST_USER_ID).order('created_at', { ascending: false }).limit(1);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expectBlocked(await client.rpc('admin_brands'));
    expectBlocked(await client.rpc('decide_report', { p_type: 'message', p_id: 'x', p_decision: 'hide' }));
  });
});

describe('demo sample chats', () => {
  // The same unread rule as the Inbox and the nav bar dot (useUnreadMessages).
  const isUnread = (c: any, reads: any[]) => {
    const readAt = reads.find((r) => r.conversation_id === c.id)?.last_read_at;
    return !!c.last_message_at && (!readAt || new Date(readAt) < new Date(c.last_message_at));
  };

  async function inbox() {
    const client = createDemoClient();
    const { data: conversations } = await client.from('conversations').select('*')
      .contains('participant_ids', [GUEST_USER_ID]).neq('status', 'declined')
      .order('last_message_at', { ascending: false, nullsFirst: false });
    const { data: reads } = await client.from('conversation_reads').select('conversation_id, last_read_at').eq('user_id', GUEST_USER_ID);
    return { client, conversations: conversations as any[], reads: reads as any[] };
  }

  it('gives the guest two chats and one message request from sample people', async () => {
    const { client, conversations } = await inbox();
    expect(conversations).toHaveLength(3);
    const accepted = conversations.filter((c) => c.status === 'accepted');
    const requests = conversations.filter((c) => c.status === 'pending' && c.initiator_id !== GUEST_USER_ID);
    expect(accepted).toHaveLength(2);
    expect(requests).toHaveLength(1);
    const otherIds = conversations.flatMap((c) => c.participant_ids.filter((id: string) => id !== GUEST_USER_ID));
    const { data: people } = await client.from('profiles').select('*').in('id', otherIds);
    expect(people).toHaveLength(otherIds.length);
    const names = (people as any[]).map((p) => p.display_name);
    expect(names).toEqual(expect.arrayContaining(['Amal (sample)', 'Karim (sample)', 'Omar (sample)']));
    const amal = (people as any[]).find((p) => p.display_name === 'Amal (sample)');
    expect(amal.university).toBe((await client.from('profiles').select('*').eq('id', GUEST_USER_ID).single()).data.university);
    // Karim's profile is the housemate board card, so "Message" on his card opens the same chat.
    expect(GUEST_HOUSEMATE_CARDS.some((c) => c.user_id === 'sample-card-2' && c.display_name === 'Karim')).toBe(true);
    expect(otherIds).toContain('sample-card-2');
  });

  it('returns each chat in time order, with the newest message as the preview', async () => {
    const { client, conversations } = await inbox();
    for (const c of conversations) {
      const { data } = await client.from('messages').select('*, shared_post:posts(id, title, tag, image_url, video_url)')
        .eq('conversation_id', c.id).order('created_at', { ascending: true });
      const msgs = data as any[];
      expect(msgs.length).toBeGreaterThanOrEqual(2);
      const times = msgs.map((m) => new Date(m.created_at).getTime());
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      expect(msgs[msgs.length - 1].body).toBe(c.last_message);
      expect(msgs[msgs.length - 1].created_at).toBe(c.last_message_at);
      for (const m of msgs) expect(c.participant_ids).toContain(m.sender_id);
    }
    const amalChat = conversations.find((c) => c.id === 'sample-chat-amal');
    const { data: amalMsgs } = await client.from('messages').select('*').eq('conversation_id', amalChat.id).order('created_at', { ascending: true });
    expect(amalMsgs.length).toBeGreaterThanOrEqual(6);
    expect(amalMsgs.length).toBeLessThanOrEqual(10);
    const spanHours = (new Date(amalMsgs[amalMsgs.length - 1].created_at).getTime() - new Date(amalMsgs[0].created_at).getTime()) / 3_600_000;
    expect(spanHours).toBeGreaterThan(24);
    expect(spanHours).toBeLessThan(48);
  });

  it('marks every chat and message as a sample', () => {
    const data = createFixtures();
    expect(data.conversations.length).toBeGreaterThan(0);
    for (const c of data.conversations as any[]) {
      expect(c.is_sample).toBe(true);
      expect(c.id.startsWith('sample-')).toBe(true);
    }
    for (const m of data.messages as any[]) {
      expect(m.is_sample).toBe(true);
      expect(m.id.startsWith('sample-')).toBe(true);
    }
    const people = new Set((data.conversations as any[]).flatMap((c) => c.participant_ids));
    for (const p of data.profiles as any[]) if (people.has(p.id) && p.id !== GUEST_USER_ID) expect(p.display_name).toContain('(sample)');
  });

  it('has exactly one unread chat, the last message from Amal', async () => {
    const { conversations, reads } = await inbox();
    const unread = conversations.filter((c) => isUnread(c, reads));
    expect(unread.map((c) => c.id)).toEqual(['sample-chat-amal']);
  });

  it('blocks sending, accepting and marking read; only opening a chat is refused quietly', async () => {
    const client = createDemoClient();
    let blocked = 0;
    const off = subscribeGuestBlocked(() => blocked++);
    // Opening a chat marks it read: refused, no banner.
    expectBlocked(await client.from('conversation_reads')
      .upsert({ conversation_id: 'sample-chat-amal', user_id: GUEST_USER_ID, last_read_at: new Date().toISOString() }));
    expect(blocked).toBe(0);
    // Sending: refused with the banner.
    expectBlocked(await client.from('messages').insert({ conversation_id: 'sample-chat-amal', sender_id: GUEST_USER_ID, body: 'hi' }).select().single());
    expectBlocked(await client.from('conversations').update({ status: 'accepted' }).eq('id', 'sample-chat-omar'));
    expect(blocked).toBe(2);
    off();
    const after = await inbox();
    expect(after.conversations.find((c) => c.id === 'sample-chat-omar').status).toBe('pending');
    expect(after.conversations.filter((c) => isUnread(c, after.reads))).toHaveLength(1);
    const { data: msgs } = await client.from('messages').select('*').eq('conversation_id', 'sample-chat-amal');
    expect((msgs as any[]).some((m) => m.body === 'hi')).toBe(false);
  });
});
