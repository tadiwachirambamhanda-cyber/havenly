import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Text, TextInput } from '@/components/Text';
import Icon from '@/components/Icon';
import AnimatedPressable from '@/components/AnimatedPressable';
import { Notice, StateBlock, TextButton } from '@/components/housing/parts';
import ChoiceSheet from '@/components/housing/ChoiceSheet';
import TagPicker, { type PostTag } from '@/components/community/TagPicker';
import { BOLD, CardSkeletons, Content, GUTTER, Pill } from '@/components/community/ui';
import { useAuth } from '@/lib/AuthContext';
import { useTheme } from '@/lib/ThemeContext';
import { useToast } from '@/lib/ToastContext';
import { haptics } from '@/lib/haptics';
import { useConfirmDiscard } from '@/lib/useConfirmDiscard';
import { MAX_PHOTOS, POST_MAX, friendlyError, photoSizeProblem, photoType, postProblem } from '@/lib/community';
import { createPost, fetchCommunities, fetchListingsForTag, fetchMyCommunityIds } from '@/lib/communityApi';
import { PhotoProblem, removePhotos, uploadPhotos, type PickedPhoto } from '@/lib/communityPhotos';
import type { Community } from '@/types';
import type { ColorTokens } from '@/theme/tokens';
import type { RootStackParamList } from '@/navigation/RootNavigator';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'CreatePost'>;

// New post (F19, F20): a sheet with the community, text, up to 4 photos and an optional area or listing tag.
// Photos go to the private community-photos store; a failed post keeps the text.
export default function CreatePostScreen() {
  const navigation = useNavigation<Nav>();
  const params = useRoute<Route>().params ?? {};
  const insets = useSafeAreaInsets();
  const { session, profile } = useAuth();
  const myId = session?.user.id;
  const { colors } = useTheme();
  const { showToast } = useToast();
  const s = useMemo(() => styles(colors), [colors]);

  const [mine, setMine] = useState<Community[] | null | 'failed'>(null);
  const [communityId, setCommunityId] = useState<string | null>(params.communityId ?? null);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [tag, setTag] = useState<PostTag | null>(params.area ? { kind: 'area', area: params.area } : null);
  const [tagOpen, setTagOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'posting'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!myId) return;
    let alive = true;
    Promise.all([fetchCommunities(), fetchMyCommunityIds(myId)])
      .then(([all, ids]) => {
        if (!alive) return;
        const joined = all.filter((c) => ids.includes(c.id));
        const uni = joined.find((c) => c.related_university && c.related_university === profile?.university);
        setMine(joined);
        setCommunityId((cur) => (cur && joined.some((c) => c.id === cur) ? cur : uni?.id ?? joined[0]?.id ?? null));
      })
      .catch(() => { if (alive) setMine('failed'); });
    return () => { alive = false; };
  }, [myId, profile?.university, attempt]);

  // Asked about a listing (from its page): show the listing's name on the tag.
  useEffect(() => {
    const residenceId = params.residenceId;
    if (!residenceId) return;
    let alive = true;
    fetchListingsForTag().then((l) => {
      const hit = l.find((x) => x.id === residenceId);
      if (alive && hit) setTag({ kind: 'listing', id: hit.id, name: hit.name, area: hit.area });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [params.residenceId]);

  const community = Array.isArray(mine) ? mine.find((c) => c.id === communityId) ?? null : null;
  const busy = status !== 'idle';
  const canPost = !!body.trim() && !!communityId && !busy;
  // Leaving with words or photos in the post asks first (Cancel, swipe back, Android back).
  const [posted, setPosted] = useState(false);
  const allowLeave = useConfirmDiscard(!posted && (!!body.trim() || photos.length > 0), 'Your post has not been sent.');

  const addPhotos = async () => {
    if (photos.length >= MAX_PHOTOS) { showToast(`You can add up to ${MAX_PHOTOS} photos.`); return; }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - photos.length, quality: 0.8,
      });
      if (result.canceled) return;
      const picked: PickedPhoto[] = [];
      for (const a of result.assets) {
        if (!photoType(a.mimeType, a.uri) && !a.uri.startsWith('data:image/') && !a.uri.startsWith('blob:')) { showToast('Photos must be JPEG, PNG, WebP or HEIC.', 'error'); continue; }
        const big = photoSizeProblem(a.fileSize);
        if (big) { showToast(big, 'error'); continue; }
        picked.push({ uri: a.uri, mimeType: a.mimeType ?? null, fileSize: a.fileSize ?? null });
      }
      setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch {
      showToast('Couldn’t open your photos. Try again.', 'error');
    }
  };

  const submit = async () => {
    if (!myId) return;
    const problem = postProblem({ body, photoCount: photos.length, communityId });
    if (problem) { setError(problem); return; }
    setError(null);
    haptics.confirm();
    let paths: string[] = [];
    try {
      if (photos.length) {
        setStatus('uploading');
        paths = await uploadPhotos(myId, photos);
      }
      setStatus('posting');
      const postId = await createPost({
        userId: myId, communityId: communityId!, body, imagePaths: paths,
        area: tag?.kind === 'area' ? tag.area : null, residenceId: tag?.kind === 'listing' ? tag.id : null,
      });
      haptics.success();
      showToast('Posted.');
      setPosted(true);
      allowLeave();
      navigation.goBack();
      void postId;
    } catch (e) {
      if (paths.length) await removePhotos(paths).catch(() => undefined);
      setError(e instanceof PhotoProblem ? e.message : friendlyError(e, 'Your post did not go up. Your text is still here, so try again.'));
      setStatus('idle');
    }
  };

  const pickedUri = (p: PickedPhoto) => p.uri;

  const tagLabel = tag ? (tag.kind === 'area' ? tag.area : tag.name) : null;

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Content style={{ flex: 1 }}>
        {/* A sheet on phones (no top inset needed), a full page on the web. */}
        <View style={[s.bar, { paddingTop: Platform.OS === 'web' ? insets.top + 12 : 12 }]}>
          <AnimatedPressable onPress={() => navigation.goBack()} dimTo={0.55} accessibilityRole="button" accessibilityLabel="Cancel" style={s.barSide} disabled={busy}>
            <Text style={s.cancel}>Cancel</Text>
          </AnimatedPressable>
          <Text style={s.title} accessibilityRole="header" numberOfLines={1}>New post</Text>
          <View style={[s.barSide, { alignItems: 'flex-end' }]}>
            <Pill
              label={status === 'uploading' ? 'Uploading…' : status === 'posting' ? 'Posting…' : 'Post'}
              tone="berry" disabled={!canPost} onPress={submit} height={44}
              accessibilityLabel={canPost ? 'Post' : busy ? 'Posting' : 'Post, write something first'}
            />
          </View>
        </View>

        {mine === null ? <CardSkeletons count={2} height={110} /> : mine === 'failed' ? (
          <StateBlock icon="alert-circle" kind="error" title="We could not load your communities" body="Check your connection and try again."
            primary={{ label: 'Try again', onPress: () => { setMine(null); setAttempt((n) => n + 1); } }} />
        ) : mine.length === 0 ? (
          <StateBlock icon="users" title="Join a community first" body="Posts live inside communities. Join your university's community, then come back to post."
            primary={{ label: 'Back to Community', onPress: () => navigation.goBack() }} />
        ) : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: insets.bottom + 40, gap: 16 }} keyboardShouldPersistTaps="handled">
            <View style={s.card}>
              <AnimatedPressable
                style={s.row} onPress={() => setCommunityOpen(true)} disabled={busy} dimTo={0.55} scaleTo={1}
                accessibilityRole="button" accessibilityLabel={`Posting in ${community?.name ?? 'a community'}`} accessibilityHint="Opens the choices"
              >
                <Text style={s.rowLabel}>Posting in</Text>
                <Text style={[s.rowValue, !community && s.rowEmpty]} numberOfLines={1}>{community?.name ?? 'Choose'}</Text>
                <Icon name="chevron-right" size={14} color={colors.fieldLine} />
              </AnimatedPressable>
            </View>

            <TextInput
              value={body} onChangeText={(t) => { setBody(t); if (error) setError(null); }}
              placeholder="What do you want to ask or share?" placeholderTextColor={colors.inkSoft}
              multiline maxLength={POST_MAX} style={s.input} accessibilityLabel="Your post" editable={!busy} autoFocus
            />
            {body.length > POST_MAX - 200 ? <Text style={s.count}>{body.length} of {POST_MAX}</Text> : null}

            <View>
              <View style={s.labelRow}>
                <Text style={s.label}>Photos</Text>
                <Text style={s.labelSide}>{photos.length} of {MAX_PHOTOS}</Text>
              </View>
              <View style={s.photos}>
                {photos.map((p, i) => (
                  <View key={`${p.uri}-${i}`} style={s.photo}>
                    <Image source={{ uri: pickedUri(p) }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} />
                    {!busy ? (
                      <AnimatedPressable style={s.remove} onPress={() => setPhotos((prev) => prev.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`}>
                        <View style={s.removeDot}><Icon name="x" size={14} color="#FFFFFF" /></View>
                      </AnimatedPressable>
                    ) : null}
                  </View>
                ))}
                {photos.length < MAX_PHOTOS ? (
                  <AnimatedPressable style={[s.photo, s.addPhoto]} onPress={addPhotos} disabled={busy} accessibilityRole="button" accessibilityLabel={`Add photos, ${photos.length} of ${MAX_PHOTOS} added`}>
                    <Icon name="camera" size={20} color={colors.coral} />
                    <Text style={s.addText}>Add photo</Text>
                  </AnimatedPressable>
                ) : null}
              </View>
              {status === 'uploading' ? (
                <View style={s.uploading}><ActivityIndicator color={colors.coral} /><Text style={s.note}>Uploading your photos…</Text></View>
              ) : null}
            </View>

            <View style={{ gap: 8 }}>
              <View style={s.card}>
                <AnimatedPressable
                  style={s.row} onPress={() => setTagOpen(true)} disabled={busy} dimTo={0.55} scaleTo={1}
                  accessibilityRole="button" accessibilityLabel={tagLabel ? `Tag an area or a listing, optional. Tagged ${tagLabel}` : 'Tag an area or a listing, optional. None'}
                  accessibilityHint="Opens the choices"
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={s.rowLabel}>Tag an area or a listing · optional</Text>
                    {tagLabel ? (
                      <View style={s.tagValue}>
                        <Icon name="map-pin" size={14} color={colors.mintText} />
                        <Text style={s.tagText} numberOfLines={2}>{tagLabel}</Text>
                      </View>
                    ) : null}
                  </View>
                  {tagLabel ? null : <Text style={[s.rowValue, s.rowEmpty, { flex: 0 }]}>Choose</Text>}
                  <Icon name="chevron-right" size={14} color={colors.fieldLine} />
                </AnimatedPressable>
              </View>
              {tag ? <TextButton label="Remove tag" onPress={() => setTag(null)} disabled={busy} accessibilityLabel={`Remove the tag ${tagLabel}`} /> : null}
              <Text style={s.note}>Tagged posts also show on that area’s listings, under “Students talking about this area”.</Text>
            </View>

            {error ? <Notice>{error}</Notice> : null}
            <Text style={s.footer}>Your name, photo and university show on your post. Anyone can report a post that breaks the community rules.</Text>
          </ScrollView>
        )}
      </Content>

      <TagPicker visible={tagOpen} onClose={() => setTagOpen(false)} onPick={(t) => { setTag(t); setTagOpen(false); }} />
      <ChoiceSheet
        visible={communityOpen}
        title="Post in"
        choices={(Array.isArray(mine) ? mine : []).map((c) => ({ key: c.id, label: c.name }))}
        selectedKey={communityId}
        onChoose={(key) => { haptics.tap(); setCommunityId(key); }}
        onClose={() => setCommunityOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

function styles(colors: ColorTokens) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.sand },
    // Cancel / title / Post, the title centred between two equal sides.
    bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, paddingBottom: 10, gap: 8 },
    barSide: { width: 104, minHeight: 44, justifyContent: 'center' },
    cancel: { fontFamily: BOLD, fontSize: 15, color: colors.coral },
    title: { flex: 1, textAlign: 'center', fontFamily: BOLD, fontSize: 16, color: colors.ink },
    // The enquiry form's white card of 52 px rows.
    card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 20, paddingHorizontal: 14 },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    rowLabel: { flexShrink: 1, fontSize: 14, color: colors.inkSoft },
    rowValue: { flex: 1, fontFamily: BOLD, fontSize: 14, color: colors.ink, textAlign: 'right' },
    rowEmpty: { color: colors.coral },
    tagValue: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    tagText: { flexShrink: 1, fontFamily: BOLD, fontSize: 15, color: colors.mintText },
    input: { minHeight: 150, fontSize: 16, lineHeight: 23, color: colors.ink, textAlignVertical: 'top', borderRadius: 16, borderWidth: 1, borderColor: colors.fieldLine, backgroundColor: colors.white, padding: 14 },
    count: { fontSize: 12, color: colors.inkSoft, textAlign: 'right' },
    labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
    label: { fontFamily: BOLD, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.inkSoft },
    labelSide: { fontFamily: BOLD, fontSize: 13, color: colors.inkSoft },
    photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    photo: { width: 80, height: 80, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.photo },
    addPhoto: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, gap: 4 },
    addText: { fontSize: 12, fontFamily: BOLD, color: colors.coral },
    remove: { position: 'absolute', top: 2, right: 2, width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-start', padding: 4 },
    removeDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
    uploading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
    note: { fontSize: 13, lineHeight: 18, color: colors.inkSoft },
    footer: { fontSize: 13, lineHeight: 18, color: colors.inkSoft, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14 },
  });
}
