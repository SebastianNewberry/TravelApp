import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/components/useAppTheme';
import { ActivityCard } from '@/components/travel/ActivityCard';
import { ConciergeMarkdown } from '@/components/travel/ConciergeMarkdown';
import {
  ConciergeThinking,
  type ThinkingStep,
} from '@/components/travel/ConciergeThinking';
import { CONCIERGE_STARTERS } from '@/constants/Destinations';
import {
  checkAiBackendHealth,
  sendChatMessageStream,
  type TravelActivity,
  type WebSource,
} from '@/lib/api';

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  activities?: TravelActivity[];
  webSources?: WebSource[];
  suggestedActions?: { label: string; action: string }[];
  thinkingSteps?: ThinkingStep[];
  thinkingStatus?: string;
  reasoning?: string;
  streaming?: boolean;
  isError?: boolean;
}

const DESTINATION_CHIPS = ['Paris', 'Tokyo', 'Lisbon', 'Rome', 'Reykjavik', 'Anywhere'];

export default function ConciergeScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const params = useLocalSearchParams<{ destination?: string; prompt?: string }>();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const messageIdRef = useRef(0);

  const [destination, setDestination] = useState(params.destination || 'Paris');
  const [input, setInput] = useState(params.prompt || '');
  const [appliedParams, setAppliedParams] = useState({
    destination: params.destination,
    prompt: params.prompt,
  });
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [sending, setSending] = useState(false);
  const [engineLabel, setEngineLabel] = useState('OpenRouter AI · Mastra');

  if (
    params.destination !== appliedParams.destination ||
    params.prompt !== appliedParams.prompt
  ) {
    setAppliedParams({
      destination: params.destination,
      prompt: params.prompt,
    });
    if (params.destination) setDestination(params.destination);
    if (params.prompt) setInput(params.prompt);
  }

  const nextMessageId = (prefix: string) => {
    messageIdRef.current += 1;
    return `${prefix}-${messageIdRef.current}`;
  };

  useEffect(() => {
    let active = true;
    checkAiBackendHealth().then((res) => {
      if (!active || !res.data?.integrations) return;
      const { openrouter, parallelSearch, braveSearch } = res.data.integrations;
      const parts: string[] = [];
      parts.push(openrouter ? 'OpenRouter Live' : 'AI Ready');
      if (parallelSearch) parts.push('Parallel Search');
      else if (braveSearch) parts.push('Brave Search');
      setEngineLabel(parts.join(' · '));
    });
    return () => {
      active = false;
    };
  }, []);

  const scrollToEnd = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  };

  const openActivityDetail = (activity: TravelActivity) => {
    router.push(`/activity/${encodeURIComponent(activity.id)}` as Href);
  };

  const openWebSource = async (url: string) => {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      Alert.alert('Unable to open link', url);
    }
  };

  const handleSend = async (overrideText?: string, overrideDest?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    const activeDest = overrideDest ?? destination;
    if (overrideDest) setDestination(overrideDest);

    const userMsg: ChatBubble = {
      id: nextMessageId('user'),
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };

    const assistantId = nextMessageId('ai');
    const assistantMsg: ChatBubble = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      thinkingSteps: [],
      thinkingStatus: `Planning ${activeDest}…`,
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    if (!overrideText) setInput('');
    setSending(true);
    scrollToEnd();

    const updateAssistant = (patch: Partial<ChatBubble> | ((current: ChatBubble) => ChatBubble)) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (msg.id !== assistantId) return msg;
          return typeof patch === 'function' ? patch(msg) : { ...msg, ...patch };
        }),
      );
      scrollToEnd();
    };

    try {
      const response = await sendChatMessageStream(
        {
          message: text,
          destination: activeDest === 'Anywhere' ? undefined : activeDest,
        },
        {
          onStatus: (message) => updateAssistant({ thinkingStatus: message }),
          onReasoning: (chunk) =>
            updateAssistant((current) => ({
              ...current,
              reasoning: `${current.reasoning || ''}${chunk}`,
            })),
          onTool: (event) =>
            updateAssistant((current) => {
              const steps = [...(current.thinkingSteps || [])];
              if (event.status === 'start') {
                steps.push({
                  id: nextMessageId(event.name),
                  toolCallId: event.id,
                  label: event.label,
                  done: false,
                });
              } else {
                const matchIndex = event.id
                  ? steps.findIndex((step) => step.toolCallId === event.id)
                  : [...steps].reverse().findIndex((step) => !step.done);
                const index =
                  event.id || matchIndex < 0
                    ? matchIndex
                    : steps.length - 1 - matchIndex;
                if (index >= 0) {
                  steps[index] = {
                    ...steps[index],
                    done: true,
                    label: event.label,
                  };
                } else {
                  steps.push({
                    id: nextMessageId(`${event.name}-done`),
                    toolCallId: event.id,
                    label: event.label,
                    done: true,
                  });
                }
              }
              return {
                ...current,
                thinkingSteps: steps,
                thinkingStatus: event.label,
              };
            }),
          onText: (chunk) =>
            updateAssistant((current) => ({
              ...current,
              content: `${current.content}${chunk}`,
            })),
          onActivity: (activity) =>
            updateAssistant((current) => {
              const existing = current.activities || [];
              if (existing.some((item) => item.id === activity.id)) return current;
              return { ...current, activities: [...existing, activity] };
            }),
        },
      );

      updateAssistant({
        content: response.reply,
        activities: response.activities,
        webSources: response.webSources,
        suggestedActions: response.suggestedActions,
        reasoning: response.reasoning,
        streaming: false,
        thinkingStatus: undefined,
      });
    } catch (err: any) {
      updateAssistant({
        content: `Could not reach the AI concierge right now (${err?.message || 'network error'}). Make sure your backend is running or check Connection & Setup.`,
        streaming: false,
        isError: true,
      });
    } finally {
      setSending(false);
      scrollToEnd();
    }
  };

  const handleSuggestedAction = (action: string, label: string) => {
    if (action === 'search_flights') {
      router.push('/(tabs)');
      return;
    }
    if (action === 'find_events') {
      handleSend(
        `What are the coolest upcoming events, exhibitions, or live experiences in ${destination}? Save each pick so I can inspect details.`,
      );
      return;
    }
    if (action === 'explore_food') {
      handleSend(
        `Recommend 3 standout local restaurants or food markets in ${destination} with insider tips.`,
      );
      return;
    }
    handleSend(`${label} for ${destination}`);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 12,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={[styles.avatar, { backgroundColor: colors.tintSoft }]}>
              <SymbolView
                name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                size={18}
                tintColor={colors.tint}
              />
            </View>
            <View>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                AI Travel Concierge
              </Text>
              <Text style={[styles.headerSub, { color: colors.textMuted }]}>
                {engineLabel} · {destination}
              </Text>
            </View>
          </View>

          {messages.length > 0 && (
            <Pressable
              onPress={() => setMessages([])}
              style={[styles.clearBtn, { backgroundColor: colors.surfaceSubtle }]}>
              <Text style={[styles.clearBtnText, { color: colors.textSecondary }]}>
                New Chat
              </Text>
            </Pressable>
          )}
        </View>

        {/* Destination Context Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipScroll}>
          {DESTINATION_CHIPS.map((city) => {
            const active = destination === city;
            return (
              <Pressable
                key={city}
                onPress={() => setDestination(city)}
                style={[
                  styles.destChip,
                  {
                    backgroundColor: active ? colors.tint : colors.surfaceSubtle,
                  },
                ]}>
                <Text
                  style={[
                    styles.destChipText,
                    { color: active ? colors.tintText : colors.textSecondary },
                  ]}>
                  {city}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Messages Area */}
      <ScrollView
        ref={scrollRef}
        style={styles.messagesScroll}
        contentContainerStyle={styles.messagesContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {messages.length === 0 ? (
          <View style={styles.welcomeWrap}>
            <View style={[styles.welcomeIcon, { backgroundColor: colors.accentSoft }]}>
              <SymbolView
                name={{ ios: 'map.fill', android: 'explore', web: 'explore' }}
                size={28}
                tintColor={colors.accent}
              />
            </View>
            <Text style={[styles.welcomeTitle, { color: colors.text }]}>
              Discover events & itineraries
            </Text>
            <Text style={[styles.welcomeSub, { color: colors.textSecondary }]}>
              Every recommended event, venue, or activity is saved to your database as a clickable card with full details.
            </Text>

            <View style={styles.starterGrid}>
              {CONCIERGE_STARTERS.map((starter) => (
                <Pressable
                  key={starter.label}
                  onPress={() => handleSend(starter.prompt, starter.destination)}
                  style={({ pressed }) => [
                    styles.starterCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}>
                  <Text style={[styles.starterLabel, { color: colors.tint }]}>
                    {starter.label}
                  </Text>
                  <Text
                    style={[styles.starterPrompt, { color: colors.textSecondary }]}
                    numberOfLines={2}>
                    {starter.prompt}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubbleWrap,
                  isUser ? styles.bubbleWrapUser : styles.bubbleWrapAi,
                ]}>
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: colors.tint, borderBottomRightRadius: 6 }
                      : {
                          backgroundColor: msg.isError ? colors.dangerSoft : colors.surface,
                          borderColor: msg.isError ? colors.danger : colors.border,
                          borderWidth: 1,
                          borderBottomLeftRadius: 6,
                        },
                  ]}>
                  {!isUser && (
                    <View style={styles.aiTagRow}>
                      <SymbolView
                        name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                        size={12}
                        tintColor={msg.isError ? colors.danger : colors.accent}
                      />
                      <Text
                        style={[
                          styles.aiTag,
                          { color: msg.isError ? colors.danger : colors.accent },
                        ]}>
                        {msg.isError ? 'Connection Notice' : 'Concierge'}
                      </Text>
                    </View>
                  )}
                  {isUser || msg.isError ? (
                    <Text
                      style={[
                        styles.bubbleText,
                        { color: isUser ? colors.tintText : colors.text },
                      ]}>
                      {msg.content}
                    </Text>
                  ) : (
                    <>
                      <ConciergeThinking
                        colors={colors}
                        status={msg.thinkingStatus}
                        steps={msg.thinkingSteps || []}
                        reasoning={msg.reasoning}
                        active={Boolean(msg.streaming)}
                      />
                      <ConciergeMarkdown
                        content={msg.content}
                        colors={colors}
                        showCaret={Boolean(msg.streaming && msg.content)}
                      />
                    </>
                  )}
                </View>

                {/* Clickable DB-Backed Event & Activity Cards */}
                {!isUser && msg.activities && msg.activities.length > 0 && (
                  <View style={styles.activitiesBlock}>
                    <View style={styles.activitiesHeaderRow}>
                      <SymbolView
                        name={{ ios: 'bookmark.circle.fill', android: 'stars', web: 'stars' }}
                        size={13}
                        tintColor={colors.tint}
                      />
                      <Text style={[styles.activitiesHeaderText, { color: colors.textMuted }]}>
                        TAP ANY PICK FOR FULL DETAILS ({msg.activities.length})
                      </Text>
                    </View>
                    {msg.activities.map((activity) => (
                      <ActivityCard
                        key={activity.id}
                        activity={activity}
                        variant="compact"
                        onPress={openActivityDetail}
                      />
                    ))}
                  </View>
                )}

                {/* Live Web Search Sources */}
                {!isUser && msg.webSources && msg.webSources.length > 0 && (
                  <View style={styles.sourcesWrap}>
                    <Text style={[styles.sourcesTitle, { color: colors.textMuted }]}>
                      LIVE WEB SOURCES (PARALLEL SEARCH)
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.sourcesScroll}>
                      {msg.webSources.map((src) => (
                        <Pressable
                          key={src.url}
                          onPress={() => openWebSource(src.url)}
                          style={({ pressed }) => [
                            styles.sourcePill,
                            {
                              backgroundColor: colors.surface,
                              borderColor: colors.border,
                              opacity: pressed ? 0.75 : 1,
                            },
                          ]}>
                          <SymbolView
                            name={{ ios: 'globe', android: 'public', web: 'public' }}
                            size={11}
                            tintColor={colors.tint}
                          />
                          <Text
                            style={[styles.sourceHost, { color: colors.text }]}
                            numberOfLines={1}>
                            {src.hostname}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}

                {!isUser && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <View style={styles.actionsRow}>
                    {msg.suggestedActions.map((act) => (
                      <Pressable
                        key={act.action}
                        onPress={() => handleSuggestedAction(act.action, act.label)}
                        style={({ pressed }) => [
                          styles.actionPill,
                          {
                            backgroundColor: colors.tintSoft,
                            opacity: pressed ? 0.75 : 1,
                          },
                        ]}>
                        <Text style={[styles.actionPillText, { color: colors.tint }]}>
                          {act.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                <Text
                  style={[
                    styles.timestamp,
                    { color: colors.textMuted, textAlign: isUser ? 'right' : 'left' },
                  ]}>
                  {msg.timestamp}
                </Text>
              </View>
            );
          })
        )}

        {sending && !messages.some((msg) => msg.streaming) ? (
          <View
            style={[
              styles.typingCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <ActivityIndicator size="small" color={colors.tint} />
            <Text style={[styles.typingText, { color: colors.textSecondary }]}>
              Concierge is researching {destination}…
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Sticky Composer */}
      <View
        style={[
          styles.composerBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: 12,
          },
        ]}>
        <TextInput
          style={[
            styles.composerInput,
            {
              backgroundColor: colors.surfaceSubtle,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
          value={input}
          onChangeText={setInput}
          placeholder={`Ask about events or spots in ${destination}...`}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={600}
        />
        <Pressable
          onPress={() => handleSend()}
          disabled={sending || !input.trim()}
          style={({ pressed }) => [
            styles.sendBtn,
            {
              backgroundColor:
                !input.trim() || sending ? colors.surfaceStrong : colors.tint,
              opacity: pressed ? 0.8 : 1,
            },
          ]}>
          <SymbolView
            name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }}
            size={18}
            tintColor={!input.trim() || sending ? colors.textMuted : colors.tintText}
          />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  destChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  destChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    padding: 20,
    paddingBottom: 24,
    flexGrow: 1,
  },
  welcomeWrap: {
    alignItems: 'center',
    paddingTop: 16,
  },
  welcomeIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  welcomeTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  welcomeSub: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 22,
    maxWidth: 310,
  },
  starterGrid: {
    width: '100%',
    gap: 10,
  },
  starterCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  starterLabel: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  starterPrompt: {
    fontSize: 13,
    lineHeight: 18,
  },
  bubbleWrap: {
    marginBottom: 18,
  },
  bubbleWrapUser: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
  },
  bubbleWrapAi: {
    alignSelf: 'stretch',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  aiTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 6,
  },
  aiTag: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 22,
  },
  activitiesBlock: {
    marginTop: 10,
  },
  activitiesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  activitiesHeaderText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  sourcesWrap: {
    marginTop: 10,
  },
  sourcesTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  sourcesScroll: {
    gap: 8,
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 170,
  },
  sourceHost: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  actionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  actionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  timestamp: {
    fontSize: 10,
    marginTop: 5,
    marginHorizontal: 4,
  },
  typingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  typingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
