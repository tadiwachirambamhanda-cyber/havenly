import React, { useState } from 'react';
import { View } from 'react-native';
import FirstOpenSteps from '@/components/FirstOpenSteps';
import { Notice, TextButton } from '@/components/housing/parts';
import { supabase } from '@/lib/supabase';
import { saveOwnRow } from '@/lib/ownRow';
import { useAuth } from '@/lib/AuthContext';
import { accountWrites, carryOver, type FirstOpenAnswers } from '@/lib/firstOpen';
import { clearVisitorAnswers, getFirstOpen, saveAccountKind } from '@/lib/firstOpenStore';

// A new account's first open: the same four questions, pre-filled with anything the visitor answered on this
// phone before making the account (and anything already on the profile). Finishing saves only the answers
// given, to the student's own rows: university to `profiles`, budget and move-in month to `profile_private`,
// kind of place on the phone. A failed save never traps anyone: "Carry on to Housing" only marks it done (answers saved before the failure stay saved).
export default function OnboardingScreen() {
  const { session, profile, refreshProfile, isGuest } = useAuth();
  const userId = session?.user.id;
  // Read once when the screen opens, so a profile refresh never resets the steps half way.
  const [initial] = useState(() => carryOver(getFirstOpen().visitor.answers, {
    university: profile?.university ?? null, budget_aed: profile?.budget_aed, move_in_month: profile?.move_in_month,
  }));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<FirstOpenAnswers | null>(null);

  const finish = async (answers: FirstOpenAnswers) => {
    // Demo mode never reaches this screen (its sample profile has finished onboarding); never write if it did.
    if (!userId || isGuest) return;
    setSaving(true);
    setFailed(null);
    const w = accountWrites(answers);
    try {
      if (w.private) await saveOwnRow('profile_private', userId, w.private);
      const { error } = await supabase.from('profiles').update(w.profile).eq('id', userId);
      if (error) throw error;
      if (w.kind) await saveAccountKind(userId, w.kind);
      // The answers now live in the account; the visitor copy on the phone is no longer needed.
      await clearVisitorAnswers();
      // RootNavigator switches to the app once the profile shows onboarding is done.
      await refreshProfile();
    } catch {
      setFailed(answers);
    }
    setSaving(false);
  };

  // Marks onboarding done without the answers, so a save problem never keeps anyone out of the app.
  const skipSaving = async () => {
    if (!userId || isGuest) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('profiles').update({ has_completed_onboarding: true }).eq('id', userId);
      if (error) throw error;
      await refreshProfile();
    } catch {
      // Still offline: the message stays with both choices.
    }
    setSaving(false);
  };

  return (
    <FirstOpenSteps
      initial={initial}
      onFinish={finish}
      busy={saving}
      note="Saved to your profile. Change it any time in Profile."
      error={failed ? (
        <View style={{ gap: 4 }}>
          <Notice>We could not save all your answers. Check your connection and try again, or carry on: you can change them any time in Profile.</Notice>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
            <TextButton label="Try again" onPress={() => finish(failed)} disabled={saving} />
            <TextButton label="Carry on to Housing" onPress={skipSaving} disabled={saving} />
          </View>
        </View>
      ) : null}
    />
  );
}
