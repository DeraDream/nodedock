import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RichContent } from '@/components/RichContent';
import { useAppTheme } from '@/theme/ThemeProvider';

export interface MemberReadmeModalProps {
  visible: boolean;
  readme: string;
  onClose: () => void;
}

export function MemberReadmeModal({ visible, readme, onClose }: MemberReadmeModalProps) {
  const { colors } = useAppTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingVertical: 14,
          }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
            个人介绍
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭个人介绍"
            onPress={onClose}
            hitSlop={12}
          >
            <Text style={{ color: colors.brand, fontSize: 16 }}>关闭</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8 }}>
          <RichContent content={readme} preview />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
