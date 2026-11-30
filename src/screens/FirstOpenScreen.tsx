import React, { useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import FirstOpenSteps from '@/components/FirstOpenSteps';
import Welcome from '@/components/Welcome';
import { showWelcome } from '@/components/welcomeCopy';
import { saveVisitorAnswers, useFirstOpen } from '@/lib/firstOpenStore';
import type { RootStackParamList } from '@/navigation/RootNavigator';

// A signed-out visitor's first open (and "Change my answers" on Housing). The answers stay on this phone.
// The very first open starts with the welcome; "Get started" goes to the questions, and Back on the first
// question returns to it.
export default function FirstOpenScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'FirstOpen'>>();
  const editing = !!route.params?.edit;
  const { visitor } = useFirstOpen();
  // Decided once when the screen opens, so finishing the questions never brings the welcome back.
  const [hasWelcome] = useState(() => showWelcome(editing, visitor.done));
  const [welcome, setWelcome] = useState(hasWelcome);

  const finish = (answers: Parameters<typeof saveVisitorAnswers>[0]) => {
    // Not awaited: the answers apply at once; a slow or failed write only means they are not remembered.
    saveVisitorAnswers(answers);
    if (editing && navigation.canGoBack()) navigation.goBack();
    else navigation.replace('PublicHousing');
  };

  if (welcome) {
    return (
      <Welcome
        onStart={() => setWelcome(false)}
        onSignIn={() => navigation.navigate('SignInToContinue', { reason: 'login' })}
      />
    );
  }

  return (
    <FirstOpenSteps
      initial={visitor.answers}
      onFinish={finish}
      onExit={editing ? () => navigation.goBack() : hasWelcome ? () => setWelcome(true) : undefined}
      exitLabel={editing ? 'Close' : 'Back'}
      note="Your answers stay on this phone."
    />
  );
}
