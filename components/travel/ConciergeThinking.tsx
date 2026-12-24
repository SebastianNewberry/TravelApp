import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";

import type { ThemeColors } from "@/constants/Colors";

export interface ThinkingStep {
  id: string;
  toolCallId?: string;
  label: string;
  done: boolean;
}

export function ConciergeThinking({
  colors,
  status,
  steps,
  reasoning,
  active,
}: {
  colors: ThemeColors;
  status?: string;
  steps: ThinkingStep[];
  reasoning?: string;
  active: boolean;
}) {
  const [showReasoning, setShowReasoning] = useState(false);
  const hasReasoning = Boolean(reasoning?.trim());

  if (!active && steps.length === 0 && !hasReasoning) return null;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
      ]}>
      <View style={styles.headerRow}>
        <SymbolView
          name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }}
          size={13}
          tintColor={colors.accent}
        />
        <Text style={[styles.headerText, { color: colors.accent }]}>
          {active ? status || "Thinking through your trip…" : "How this plan was built"}
        </Text>
      </View>

      {steps.map((step) => (
        <View key={step.id} style={styles.stepRow}>
          <View
            style={[
              styles.stepDot,
              {
                backgroundColor: step.done ? colors.successSoft : colors.tintSoft,
              },
            ]}>
            <Text
              style={[
                styles.stepDotText,
                { color: step.done ? colors.success : colors.tint },
              ]}>
              {step.done ? "✓" : "•"}
            </Text>
          </View>
          <Text
            style={[
              styles.stepLabel,
              { color: step.done ? colors.textSecondary : colors.text },
            ]}>
            {step.label}
          </Text>
        </View>
      ))}

      {hasReasoning ? (
        <View style={styles.reasoningWrap}>
          <Pressable onPress={() => setShowReasoning((value) => !value)}>
            <Text style={[styles.reasoningToggle, { color: colors.tint }]}>
              {showReasoning ? "Hide model thinking" : "Show model thinking"}
            </Text>
          </Pressable>
          {showReasoning ? (
            <Text style={[styles.reasoningText, { color: colors.textSecondary }]}>
              {reasoning}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
    gap: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  stepDotText: {
    fontSize: 10,
    fontWeight: "800",
  },
  stepLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  reasoningWrap: {
    marginTop: 2,
  },
  reasoningToggle: {
    fontSize: 12,
    fontWeight: "800",
  },
  reasoningText: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 18,
  },
});
