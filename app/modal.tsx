import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';

import { useAppTheme } from '@/components/useAppTheme';
import {
  AI_API_BASE_URL,
  API_BASE_URL,
  checkAiBackendHealth,
  checkBackendHealth,
  type HealthResponse,
} from '@/lib/api';
import { useSession } from '@/lib/auth-client';

export default function ConnectionModal() {
  const { colors, isDark } = useAppTheme();
  const { data: session } = useSession();

  const [checking, setChecking] = useState(true);
  const [ok, setOk] = useState(false);
  const [aiOk, setAiOk] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    setError(null);
    const [coreRes, aiRes] = await Promise.all([
      checkBackendHealth(),
      checkAiBackendHealth(),
    ]);
    setOk(coreRes.ok);
    setAiOk(aiRes.ok);
    setLatency(coreRes.latencyMs);
    setHealthData(aiRes.data || coreRes.data || null);
    setError(coreRes.error || aiRes.error || null);
    setChecking(false);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([checkBackendHealth(), checkAiBackendHealth()]).then(
      ([coreRes, aiRes]) => {
        if (!active) return;
        setOk(coreRes.ok);
        setAiOk(aiRes.ok);
        setLatency(coreRes.latencyMs);
        setHealthData(aiRes.data || coreRes.data || null);
        setError(coreRes.error || aiRes.error || null);
        setChecking(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const isLocal =
    API_BASE_URL.includes('localhost') ||
    API_BASE_URL.includes('127.0.0.1') ||
    API_BASE_URL.includes('192.168.') ||
    API_BASE_URL.includes('10.');

  const hasDedicatedAiLambda = AI_API_BASE_URL !== API_BASE_URL;
  const integrations = healthData?.integrations;

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}>
      <StatusBar style={Platform.OS === 'ios' ? 'light' : isDark ? 'light' : 'dark'} />

      {/* Health Status Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <View style={styles.rowBetween}>
          <View style={styles.rowLeft}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: checking
                    ? colors.surfaceSubtle
                    : ok
                      ? colors.successSoft
                      : colors.dangerSoft,
                },
              ]}>
              {checking ? (
                <ActivityIndicator size="small" color={colors.tint} />
              ) : (
                <SymbolView
                  name={{
                    ios: ok ? 'checkmark.circle.fill' : 'exclamationmark.triangle.fill',
                    android: ok ? 'check_circle' : 'error',
                    web: ok ? 'check_circle' : 'error',
                  }}
                  size={20}
                  tintColor={ok ? colors.success : colors.danger}
                />
              )}
            </View>
            <View>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {checking
                  ? 'Checking backend…'
                  : ok
                    ? 'Backend Connected'
                    : 'Backend Unreachable'}
              </Text>
              <Text style={[styles.cardSub, { color: colors.textMuted }]}>
                {checking
                  ? 'Pinging /api/health & AI Lambda'
                  : ok
                    ? `Responded in ${latency}ms · ${isLocal ? 'Local Dev Server' : 'AWS SST Lambda'}`
                    : error || 'Unable to reach API endpoint'}
              </Text>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.urlBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}>
          <Text style={[styles.urlLabel, { color: colors.textMuted }]}>
            MAIN API (EXPO_PUBLIC_API_URL)
          </Text>
          <Text style={[styles.urlValue, { color: colors.text }]} selectable>
            {API_BASE_URL}
          </Text>
        </View>

        <View
          style={[
            styles.urlBox,
            { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
          ]}>
          <Text style={[styles.urlLabel, { color: colors.textMuted }]}>
            AI LAMBDA (EXPO_PUBLIC_AI_API_URL) · {aiOk ? 'ONLINE' : 'OFFLINE'}
          </Text>
          <Text style={[styles.urlValue, { color: colors.text }]} selectable>
            {hasDedicatedAiLambda
              ? AI_API_BASE_URL
              : `${AI_API_BASE_URL} (shared locally)`}
          </Text>
        </View>

        <Pressable
          onPress={runHealthCheck}
          disabled={checking}
          style={({ pressed }) => [
            styles.retestBtn,
            { backgroundColor: colors.tint, opacity: pressed || checking ? 0.8 : 1 },
          ]}>
          <Text style={[styles.retestText, { color: colors.tintText }]}>
            Re-test Connection
          </Text>
        </Pressable>
      </View>

      {/* Integrations & Session */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Integrations &amp; Stack
        </Text>
        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.infoKey, { color: colors.textMuted }]}>Account</Text>
          <Text style={[styles.infoVal, { color: colors.text }]}>
            {session?.user ? session.user.email : 'Not signed in'}
          </Text>
        </View>
        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.infoKey, { color: colors.textMuted }]}>OpenRouter AI</Text>
          <Text
            style={[
              styles.infoVal,
              { color: integrations?.openrouter ? colors.success : colors.warning },
            ]}>
            {integrations?.openrouter
              ? integrations.activeModel?.replace(/^openrouter\//, '') || 'Connected'
              : 'Not configured'}
          </Text>
        </View>
        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.infoKey, { color: colors.textMuted }]}>
            Parallel Web Search
          </Text>
          <Text
            style={[
              styles.infoVal,
              {
                color: integrations?.parallelSearch
                  ? colors.success
                  : colors.warning,
              },
            ]}>
            {integrations?.parallelSearch
              ? 'Connected'
              : integrations?.braveSearch
                ? 'Using Brave fallback'
                : 'Add PARALLEL_API_KEY'}
          </Text>
        </View>
        <View style={[styles.infoRow, { borderBottomColor: colors.border }]}>
          <Text style={[styles.infoKey, { color: colors.textMuted }]}>
            Google Places Photos
          </Text>
          <Text
            style={[
              styles.infoVal,
              {
                color: integrations?.googlePlaces
                  ? colors.success
                  : colors.tint,
              },
            ]}>
            {integrations?.googlePlaces
              ? 'Google Places Live'
              : 'Free Wikimedia Fallback'}
          </Text>
        </View>
        <View style={styles.infoRowLast}>
          <Text style={[styles.infoKey, { color: colors.textMuted }]}>Database</Text>
          <Text style={[styles.infoVal, { color: colors.text }]}>
            Neon Postgres + Drizzle
          </Text>
        </View>
      </View>

      {/* Quick Tip */}
      <View
        style={[
          styles.tipCard,
          { backgroundColor: colors.tintSoft, borderColor: colors.tint },
        ]}>
        <Text style={[styles.tipTitle, { color: colors.tint }]}>
          Dual-Lambda AWS Architecture
        </Text>
        <Text style={[styles.tipText, { color: colors.textSecondary }]}>
          In AWS SST, fast auth/trips routes run on Api (60s) while multi-step AI + Parallel Search runs on AiApi (10 min timeout, 2 GB RAM) so long itineraries never time out.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 36,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  urlBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  urlLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  urlValue: {
    fontSize: 12,
    fontFamily: 'SpaceMono',
  },
  retestBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  retestText: {
    fontSize: 14,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  infoRowLast: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  infoKey: {
    fontSize: 13,
    fontWeight: '600',
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  tipCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  tipTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  tipText: {
    fontSize: 12,
    lineHeight: 18,
  },
});
