import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMyBalance } from '@/api';
import { accountKeys } from '@/api/accountHooks';
import { queryKeys } from '@/api/queryKeys';
import { prepareStardustTransfer, sendStardustTransfer } from '@/api/stardustTransfer';
import { AvatarImage } from '@/components/AvatarImage';
import { scopedPrefKey } from '@/store/storage';
import { useAppTheme } from '@/theme/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import { toastSuccess } from '@/utils/toast';

const JOURNAL_KEY = 'ns2_stardust_transfer_pending_v1';
const activeTransfers = new Set<string>();

type PendingTransfer = { uid: number; amount: number; at: number };

export function StardustTransferSheet({
  topicId,
  uid,
  username,
  avatar,
  accountKey,
  onClose,
  inline = false,
  onOpenHistory,
}: {
  topicId?: number;
  uid: number;
  username: string;
  avatar?: string;
  accountKey: string;
  onClose: () => void;
  inline?: boolean;
  onOpenHistory?: () => void;
}) {
  const { colors, typography } = useAppTheme();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const { data: balance } = useMyBalance();
  const balanceValue = balance ? (balance.stardust ?? balance.gold) : undefined;
  const [verifiedName, setVerifiedName] = useState('');
  const [verifying, setVerifying] = useState(true);
  const [verifyError, setVerifyError] = useState('');
  const [amountText, setAmountText] = useState('1');
  const [sending, setSending] = useState(false);
  const [journalLoaded, setJournalLoaded] = useState(false);
  const [journalError, setJournalError] = useState(false);
  const [pending, setPending] = useState<PendingTransfer | null>(null);
  const [sendError, setSendError] = useState('');
  const alive = useRef(true);
  const sendingRef = useRef(false);
  const verifySequence = useRef(0);
  const journalKey = scopedPrefKey(JOURNAL_KEY, accountKey);
  const amount = Number(amountText);
  const validAmount = /^\d+$/.test(amountText) && Number.isSafeInteger(amount) && amount > 0;
  const matchesAuthor =
    Boolean(verifiedName) &&
    verifiedName.toLocaleLowerCase() === username.trim().toLocaleLowerCase();

  const verify = useCallback(async () => {
    if (!alive.current) return;
    const seq = ++verifySequence.current;
    setVerifying(true);
    setVerifiedName('');
    setVerifyError('');
    try {
      const name = await prepareStardustTransfer(uid, topicId);
      if (alive.current && seq === verifySequence.current) setVerifiedName(name);
    } catch (error) {
      if (alive.current && seq === verifySequence.current)
        setVerifyError(error instanceof Error ? error.message : '核验失败');
    } finally {
      if (alive.current && seq === verifySequence.current) setVerifying(false);
    }
  }, [uid, topicId]);

  useEffect(() => {
    alive.current = true;
    void Promise.resolve().then(verify);
    void AsyncStorage.getItem(journalKey)
      .then((raw) => {
        if (!alive.current) return;
        if (raw) {
          try {
            const value = JSON.parse(raw) as PendingTransfer;
            if (
              !Number.isSafeInteger(value.uid) ||
              value.uid <= 0 ||
              !Number.isSafeInteger(value.amount) ||
              value.amount <= 0
            )
              throw new Error('invalid');
            setPending(value);
          } catch {
            setJournalError(true);
          }
        }
        setJournalLoaded(true);
      })
      .catch(() => {
        if (alive.current) {
          setJournalError(true);
          setJournalLoaded(true);
        }
      });
    return () => {
      alive.current = false;
      verifySequence.current += 1;
    };
  }, [journalKey, verify]);

  const close = () => {
    if (!sendingRef.current) onClose();
  };
  const refreshBalances = () => {
    void client.invalidateQueries({ queryKey: queryKeys.balance() });
    void client.invalidateQueries({ queryKey: accountKeys.root(accountKey) });
  };
  const submit = async () => {
    if (
      sendingRef.current ||
      activeTransfers.has(journalKey) ||
      !journalLoaded ||
      journalError ||
      pending ||
      !matchesAuthor ||
      !validAmount
    )
      return;
    sendingRef.current = true;
    activeTransfers.add(journalKey);
    setSending(true);
    setSendError('');
    const entry: PendingTransfer = { uid, amount, at: Date.now() };
    try {
      // Record the attempt before issuing the irreversible request, so an interrupted app cannot silently retry.
      await AsyncStorage.setItem(journalKey, JSON.stringify(entry));
    } catch {
      activeTransfers.delete(journalKey);
      sendingRef.current = false;
      if (alive.current) {
        setSending(false);
        setSendError('无法保存转账核对记录，未发送请求。');
      }
      return;
    }
    if (!alive.current) {
      // The account or topic changed before any payment request was sent.
      try {
        await AsyncStorage.removeItem(journalKey);
      } catch {
        /* Keep the safety record on storage failure. */
      }
      activeTransfers.delete(journalKey);
      sendingRef.current = false;
      return;
    }
    let result: Awaited<ReturnType<typeof sendStardustTransfer>>;
    try {
      result = await sendStardustTransfer(uid, amount, topicId);
    } catch {
      result = { status: 'unknown' };
    }
    refreshBalances();
    if (result.status === 'unknown') {
      if (alive.current) {
        setPending(entry);
        setSendError('转账结果未确认，请先查看星辰账簿，不要重复转账。');
      }
    } else {
      try {
        await AsyncStorage.removeItem(journalKey);
        if (result.status === 'success') {
          toastSuccess('转账成功');
          if (alive.current) onClose();
        } else if (alive.current) {
          setSendError(result.message);
        }
      } catch {
        if (alive.current) {
          setPending(entry);
          setSendError(
            result.status === 'success'
              ? '转账已成功，但本地核对记录未清除，请查看账簿后处理。'
              : '转账被拒绝，但本地核对记录未清除，请核对后处理。',
          );
        }
      }
    }
    activeTransfers.delete(journalKey);
    sendingRef.current = false;
    if (alive.current) setSending(false);
  };
  const confirmTransfer = () => {
    if (
      !matchesAuthor ||
      !validAmount ||
      sendingRef.current ||
      pending ||
      journalError ||
      !journalLoaded
    )
      return;
    Alert.alert(
      '确认星辰转账',
      `向 ${verifiedName}（UID ${uid}）转账 ${amount} 星辰？发送后不可撤销。`,
      [
        { text: '取消', style: 'cancel' },
        { text: '确认转账', onPress: () => void submit() },
      ],
    );
  };
  const clearPending = () =>
    Alert.alert(
      '确认已核对账簿',
      '请先查看星辰账簿确认上一笔是否完成。解除后可以再次转账，请勿重复支付。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '已核对，解除限制',
          style: 'destructive',
          onPress: () => {
            void AsyncStorage.removeItem(journalKey)
              .then(() => {
                setPending(null);
                setSendError('');
              })
              .catch(() => setJournalError(true));
          },
        },
      ],
    );
  const canSubmit =
    journalLoaded &&
    !journalError &&
    !pending &&
    matchesAuthor &&
    validAmount &&
    !sending &&
    !verifying;

  const content = (
    <KeyboardAvoidingView
      style={styles.backdrop}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="关闭转账" />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.card,
            paddingBottom: Math.max(insets.bottom, spacing.md) + 6,
          },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: colors.divider }]} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.titleRow}>
            <Text style={[typography.navTitle, { color: colors.textPrimary }]}>星辰转账</Text>
            <Text style={[typography.metadata, { color: colors.textSecondary }]}>
              {balanceValue === undefined ? '余额：—' : `余额：${balanceValue} 星辰`}
            </Text>
          </View>
          <Text style={[typography.metadata, { color: colors.textSecondary }]}>收款人 UID</Text>
          <View style={styles.verifyRow}>
            <Text
              selectable
              style={[
                typography.body,
                styles.uid,
                { color: colors.textPrimary, backgroundColor: colors.surface2 },
              ]}
            >
              {uid}
            </Text>
            <Pressable
              onPress={() => void verify()}
              disabled={verifying || sending}
              style={[styles.smallButton, { backgroundColor: colors.surface2 }]}
            >
              <Text style={{ color: colors.textPrimary }}>{verifying ? '核验中' : '重新核验'}</Text>
            </Pressable>
          </View>
          {verifying ? (
            <ActivityIndicator color={colors.brand} />
          ) : verifiedName ? (
            <View style={[styles.recipient, { backgroundColor: colors.surface2 }]}>
              <AvatarImage
                uri={matchesAuthor ? avatar : undefined}
                style={styles.avatar}
                iconSize={20}
              />
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { color: colors.textPrimary }]}>{verifiedName}</Text>
                <Text style={[typography.metadata, { color: colors.textSecondary }]}>
                  {matchesAuthor
                    ? `UID ${uid} · 已核验收款人`
                    : '核验姓名与当前用户不一致，请刷新后重试'}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={[typography.metadata, { color: colors.textSecondary }]}>
              {verifyError || '等待核验'}
            </Text>
          )}
          <Text style={[typography.metadata, { color: colors.textSecondary }]}>
            转账数量（星辰）
          </Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            editable={!sending && !pending}
            keyboardType="number-pad"
            accessibilityLabel="转账数量"
            placeholder="输入正整数"
            placeholderTextColor={colors.textTertiary}
            style={[
              styles.input,
              typography.body,
              { color: colors.textPrimary, backgroundColor: colors.surface2 },
            ]}
          />
          <View style={styles.amountRow}>
            {[1, 5, 10, 50, 100].map((n) => (
              <Pressable
                key={n}
                disabled={sending || Boolean(pending)}
                onPress={() => setAmountText(String(n))}
                style={[
                  styles.amount,
                  {
                    backgroundColor:
                      amountText === String(n) ? `${colors.brand}20` : colors.surface2,
                  },
                ]}
              >
                <Text
                  style={{ color: amountText === String(n) ? colors.brand : colors.textPrimary }}
                >
                  {n} 星辰
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[typography.metadata, { color: colors.textSecondary }]}>
            发送后不可撤销，请确认收款人和金额。余额仅供参考，以论坛处理结果为准。
          </Text>
          {sendError || journalError ? (
            <Text style={[typography.metadata, { color: colors.alert }]}>
              {journalError ? '无法读取转账核对记录，暂不能转账。' : sendError}
            </Text>
          ) : null}
          {pending ? (
            <View style={styles.pending}>
              <Text
                style={[typography.metadata, { color: colors.textPrimary }]}
              >{`有一笔待核对：UID ${pending.uid}，${pending.amount} 星辰。`}</Text>
              <Pressable
                onPress={() => {
                  if (onOpenHistory) onOpenHistory();
                  else {
                    onClose();
                    router.push('/stardust-history');
                  }
                }}
              >
                <Text style={{ color: colors.link }}>查看星辰账簿</Text>
              </Pressable>
              <Pressable onPress={clearPending}>
                <Text style={{ color: colors.link }}>已核对，解除限制</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              onPress={close}
              disabled={sending}
              style={[styles.smallButton, { backgroundColor: colors.surface2 }]}
            >
              <Text style={{ color: colors.textPrimary }}>取消</Text>
            </Pressable>
            <Pressable
              onPress={confirmTransfer}
              disabled={!canSubmit}
              accessibilityRole="button"
              accessibilityLabel="确认星辰转账"
              style={[
                styles.smallButton,
                { backgroundColor: colors.brand, opacity: canSubmit ? 1 : 0.45 },
              ]}
            >
              <Text style={{ color: '#fff', fontWeight: '600' }}>
                {sending ? '正在转账…' : '确认转账'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
  if (inline) return content;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingHorizontal: spacing.md,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 8 },
  content: { paddingTop: spacing.md, gap: spacing.sm },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  verifyRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  uid: { flex: 1, borderRadius: radius.md, padding: spacing.sm },
  smallButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  recipient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  input: { padding: spacing.sm, borderRadius: radius.md, textAlign: 'center' },
  amountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  amount: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md },
  pending: { gap: spacing.sm },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
