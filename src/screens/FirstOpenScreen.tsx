import React from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import FirstOpenSteps from '@/components/FirstOpenSteps';
import { saveVisitorAnswers, useFirstOpen } from '@/lib/firstOpenStore';
import type { RootStackParamList } from '@/navigation/RootNavigator';

// A signed-out visitor's first open (and "Change my answers" on Housing). The answers stay on this phone.
export default function FirstOpenScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'FirstOpen'>>();
  const editing = !!route.params?.edit;
  const { visitor } = useFirstOpen();

  const finish = (answers: Parameters<typeof saveVisitorAnswers>[0]) => {
    // Not awaited: the answers apply at once; a slow or failed write only means they are not remembered.
    saveVisitorAnswers(answers);
    if (editing && navigation.canGoBack()) navigation.goBack();
    else navigation.replace('PublicHousing');
  };

  return (
    <FirstOpenSteps
      initial={visitor.answers}
      onFinish={finish}
      onExit={editing ? () => navigation.goBack() : undefined}
      note="Your answers stay on this phone."
    />
  );
}
