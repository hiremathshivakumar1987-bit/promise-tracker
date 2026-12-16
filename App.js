import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const STORAGE_KEY = 'promise-tracker-items-v1';
const STATUSES = ['待核对', '待沟通', '执行中', '已完成'];
const INITIAL_ITEMS = [
  {
    id: 'sample-1',
    title: '头枕',
    status: '待沟通',
    nextStep: '确认对方的需要，并约定具体完成时间',
  },
  {
    id: 'sample-2',
    title: '其他说过但尚未兑现的事情',
    status: '待核对',
    nextStep: '先回忆并确认，不要急着再次承诺',
  },
];

const colors = {
  background: '#171717',
  panel: '#1b1b1b',
  card: '#131313',
  field: '#171717',
  dropdown: '#2d2d2d',
  dropdownActive: '#3b3b3b',
  border: '#383838',
  text: '#f4f4f4',
  muted: '#a6a6a6',
  dim: '#777777',
};

function readItems(raw) {
  if (raw === null) return INITIAL_ITEMS;
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid saved checklist');
  return parsed
    .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
    .map((item) => ({
      id: item.id,
      title: item.title,
      status: STATUSES.includes(item.status) ? item.status : '待核对',
      nextStep: typeof item.nextStep === 'string' ? item.nextStep : '',
    }));
}

function ChecklistItem({ item, expanded, onToggle, onUpdate, onDelete }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <TextInput
          accessibilityLabel="事项名称"
          value={item.title}
          onChangeText={(title) => onUpdate(item.id, { title })}
          placeholder="这件事是什么？"
          placeholderTextColor={colors.dim}
          multiline
          maxLength={120}
          style={styles.itemTitle}
          selectionColor={colors.text}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`删除${item.title || '此事项'}`}
          onPress={() => onDelete(item)}
          hitSlop={8}
          style={styles.deleteButton}
        >
          <Text style={styles.deleteText}>删除</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`当前状态${item.status}，点按选择状态`}
        accessibilityState={{ expanded }}
        onPress={() => onToggle(item.id)}
        style={styles.statusButton}
      >
        <Text style={styles.statusText}>{item.status}</Text>
        <Text style={styles.chevron}>{expanded ? '⌃' : '⌄'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.statusMenu}>
          {STATUSES.map((status) => {
            const selected = status === item.status;
            return (
              <Pressable
                key={status}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onUpdate(item.id, { status });
                  onToggle(null);
                }}
                style={[styles.statusOption, selected && styles.statusOptionSelected]}
              >
                <Text style={styles.optionCheck}>{selected ? '✓' : ' '}</Text>
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                  {status}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.fieldLabel}>下一步行动</Text>
      <TextInput
        accessibilityLabel={`${item.title || '此事项'}的下一步行动`}
        value={item.nextStep}
        onChangeText={(nextStep) => onUpdate(item.id, { nextStep })}
        placeholder="写下一个具体、可执行的动作"
        placeholderTextColor={colors.dim}
        multiline
        maxLength={500}
        textAlignVertical="top"
        style={styles.actionInput}
        selectionColor={colors.text}
      />
    </View>
  );
}

function ChecklistScreen() {
  const [items, setItems] = useState(INITIAL_ITEMS);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [openStatusId, setOpenStatusId] = useState(null);
  const [notice, setNotice] = useState('');
  const saveQueue = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (active) setItems(readItems(raw));
      })
      .catch(() => {
        if (active) setNotice('本地数据读取失败，当前显示示例清单');
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const snapshot = JSON.stringify(items);
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(() => AsyncStorage.setItem(STORAGE_KEY, snapshot))
      .catch(() => setNotice('保存失败，请稍后重试'));
  }, [items, loaded]);

  function updateItem(id, patch) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }

  function addItem() {
    const title = draft.trim();
    if (!title) return;
    setItems((current) => [
      ...current,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, title, status: '待核对', nextStep: '' },
    ]);
    setDraft('');
    Keyboard.dismiss();
  }

  function deleteItem(item) {
    Alert.alert('删除这件事？', item.title || '未命名事项', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          setItems((current) => current.filter((entry) => entry.id !== item.id));
          setOpenStatusId(null);
        },
      },
    ]);
  }

  async function copyChecklist() {
    const content = items.length
      ? items.map((item, index) => {
          const title = item.title.trim() || '未命名事项';
          const step = item.nextStep.trim() || '尚未填写';
          return `${index + 1}. ${title}｜${item.status}\n下一步行动：${step}`;
        }).join('\n\n')
      : '承诺落实清单：暂无事项';
    try {
      await Clipboard.setStringAsync(`承诺落实清单\n\n${content}`);
      setNotice('清单已复制');
    } catch {
      setNotice('复制失败，请重试');
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'right', 'bottom', 'left']}>
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.panel}>
            <View style={styles.topRow}>
              <Text style={styles.heading}>承诺落实清单</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="复制承诺落实清单"
                onPress={copyChecklist}
                style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
              >
                <Text style={styles.copyButtonText}>▢ 复制</Text>
              </Pressable>
            </View>

            {items.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>还没有记录的事情</Text>
                <Text style={styles.emptySubtitle}>从下面添加第一件说过的事。</Text>
              </View>
            ) : (
              items.map((item) => (
                <ChecklistItem
                  key={item.id}
                  item={item}
                  expanded={openStatusId === item.id}
                  onToggle={(id) => setOpenStatusId((current) => current === id ? null : id)}
                  onUpdate={updateItem}
                  onDelete={deleteItem}
                />
              ))
            )}

            <View style={styles.addRow}>
              <TextInput
                accessibilityLabel="添加另一件说过的事"
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={addItem}
                returnKeyType="done"
                placeholder="添加另一件说过的事"
                placeholderTextColor={colors.dim}
                maxLength={120}
                style={styles.addInput}
                selectionColor={colors.text}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加事项"
                accessibilityState={{ disabled: !draft.trim() }}
                disabled={!draft.trim()}
                onPress={addItem}
                style={({ pressed }) => [
                  styles.addButton,
                  !draft.trim() && styles.addButtonDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.addButtonText}>＋ 添加</Text>
              </Pressable>
            </View>

            <Text style={styles.footer}>这是你自己管理承诺的工具，不需要让 L 监督或替你记住。</Text>
            {!!notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ChecklistScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.background },
  scrollContent: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 18 },
  panel: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    backgroundColor: colors.panel,
    borderColor: '#303030',
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
  },
  topRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  heading: { color: colors.text, fontSize: 21, fontWeight: '700', flexShrink: 1 },
  copyButton: {
    minHeight: 42,
    paddingHorizontal: 15,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  copyButtonText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, marginBottom: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  itemTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 18,
    lineHeight: 25,
    fontWeight: '700',
    minHeight: 32,
    padding: 0,
    marginRight: 10,
  },
  deleteButton: { minHeight: 32, minWidth: 42, alignItems: 'flex-end', justifyContent: 'center' },
  deleteText: { color: colors.dim, fontSize: 13 },
  statusButton: {
    minHeight: 46,
    borderColor: '#474747',
    borderWidth: 1,
    borderRadius: 25,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  chevron: { color: colors.muted, fontSize: 25, lineHeight: 27 },
  statusMenu: { backgroundColor: colors.dropdown, borderRadius: 20, padding: 6, marginTop: 7 },
  statusOption: {
    minHeight: 44,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  statusOptionSelected: { backgroundColor: colors.dropdownActive },
  optionCheck: { color: colors.text, fontSize: 19, width: 28 },
  optionText: { color: colors.text, fontSize: 16 },
  optionTextSelected: { fontWeight: '700' },
  fieldLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', marginTop: 16, marginBottom: 9 },
  actionInput: {
    minHeight: 78,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: colors.field,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: colors.text,
    fontSize: 16,
    lineHeight: 23,
  },
  addRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  addInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 27,
    paddingHorizontal: 17,
    color: colors.text,
    fontSize: 15,
  },
  addButton: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: '#333333',
    justifyContent: 'center',
    paddingHorizontal: 15,
    marginLeft: 9,
  },
  addButtonDisabled: { backgroundColor: '#272727' },
  addButtonText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  footer: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 16 },
  notice: { color: colors.text, fontSize: 13, marginTop: 9 },
  pressed: { opacity: 0.65 },
  emptyCard: { backgroundColor: colors.card, borderRadius: 18, padding: 24, marginBottom: 14 },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  emptySubtitle: { color: colors.muted, fontSize: 14, marginTop: 8 },
});
