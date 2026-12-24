import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";

import type { ThemeColors } from "@/constants/Colors";

type InlineNode =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; label: string; url: string };

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "day"; title: string; blocks: Block[] };

function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const pattern =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      nodes.push({ type: "link", label: match[2], url: match[3] });
    } else if (match[4]) {
      nodes.push({ type: "bold", value: match[5] });
    } else if (match[6]) {
      nodes.push({ type: "code", value: match[7] });
    } else if (match[8]) {
      nodes.push({ type: "italic", value: match[9] });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: "text", value: text.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [{ type: "text", value: text }];
}

function isDayHeading(text: string): boolean {
  return /^(day\s+\d+|jour\s+\d+)/i.test(text.trim());
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  const pushParagraph = (text: string) => {
    const trimmed = text.trim();
    if (trimmed) blocks.push({ type: "paragraph", text: trimmed });
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length,
        text: heading[2].replace(/\*\*/g, "").trim(),
      });
      i += 1;
      continue;
    }

    const unordered = /^[-*•]\s+(.+)$/.exec(trimmed);
    const ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (unordered || ordered) {
      const items: string[] = [];
      const isOrdered = Boolean(ordered);
      while (i < lines.length) {
        const current = lines[i].trim();
        const itemMatch = isOrdered
          ? /^\d+[.)]\s+(.+)$/.exec(current)
          : /^[-*•]\s+(.+)$/.exec(current);
        if (!itemMatch) break;
        items.push(itemMatch[1]);
        i += 1;
        while (i < lines.length && /^\s{2,}[-*•]\s+/.test(lines[i])) {
          items[items.length - 1] += `\n${lines[i].trim().replace(/^[-*•]\s+/, "")}`;
          i += 1;
        }
      }
      blocks.push({ type: "list", ordered: isOrdered, items });
      continue;
    }

    const paragraphLines = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        /^(#{1,4})\s+/.test(next) ||
        /^[-*•]\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next)
      ) {
        break;
      }
      paragraphLines.push(next);
      i += 1;
    }
    pushParagraph(paragraphLines.join(" "));
  }

  return groupDayBlocks(blocks);
}

function groupDayBlocks(blocks: Block[]): Block[] {
  const grouped: Block[] = [];
  let currentDay: { type: "day"; title: string; blocks: Block[] } | null = null;

  const flushDay = () => {
    if (currentDay) {
      grouped.push(currentDay);
      currentDay = null;
    }
  };

  for (const block of blocks) {
    if (block.type === "heading" && isDayHeading(block.text)) {
      flushDay();
      currentDay = { type: "day", title: block.text, blocks: [] };
      continue;
    }
    if (currentDay && !(block.type === "heading" && block.level <= 2 && !isDayHeading(block.text))) {
      currentDay.blocks.push(block);
      continue;
    }
    flushDay();
    grouped.push(block);
  }

  flushDay();
  return grouped;
}

function InlineText({
  text,
  color,
  colors,
  size = 15,
  weight = "400",
}: {
  text: string;
  color: string;
  colors: ThemeColors;
  size?: number;
  weight?: "400" | "600" | "700" | "800";
}) {
  const nodes = useMemo(() => parseInline(text), [text]);

  return (
    <Text style={{ color, fontSize: size, lineHeight: size + 7, fontWeight: weight }}>
      {nodes.map((node, index) => {
        if (node.type === "bold") {
          return (
            <Text key={index} style={{ fontWeight: "800", color }}>
              {node.value}
            </Text>
          );
        }
        if (node.type === "italic") {
          return (
            <Text key={index} style={{ fontStyle: "italic", color }}>
              {node.value}
            </Text>
          );
        }
        if (node.type === "code") {
          return (
            <Text
              key={index}
              style={{
                fontFamily: "SpaceMono",
                fontSize: size - 1,
                color: colors.tint,
              }}>
              {node.value}
            </Text>
          );
        }
        if (node.type === "link") {
          return (
            <Text
              key={index}
              onPress={() => {
                WebBrowser.openBrowserAsync(node.url).catch(() => undefined);
              }}
              style={{ color: colors.tint, fontWeight: "700", textDecorationLine: "underline" }}>
              {node.label}
            </Text>
          );
        }
        return <Text key={index}>{node.value}</Text>;
      })}
    </Text>
  );
}

function ListBlock({
  items,
  ordered,
  colors,
}: {
  items: string[];
  ordered: boolean;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.list}>
      {items.map((item, index) => {
        const [first, ...rest] = item.split("\n");
        return (
          <View key={`${index}-${first}`} style={styles.listRow}>
            <View
              style={[
                styles.bullet,
                {
                  backgroundColor: ordered ? colors.tintSoft : colors.accentSoft,
                },
              ]}>
              <Text
                style={[
                  styles.bulletText,
                  { color: ordered ? colors.tint : colors.accent },
                ]}>
                {ordered ? String(index + 1) : "•"}
              </Text>
            </View>
            <View style={styles.listCopy}>
              <InlineText text={first} color={colors.text} colors={colors} />
              {rest.map((nested) => (
                <View key={nested} style={styles.nestedLine}>
                  <InlineText
                    text={nested}
                    color={colors.textSecondary}
                    colors={colors}
                    size={13}
                  />
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function renderBlocks(blocks: Block[], colors: ThemeColors, inDay = false) {
  return blocks.map((block, index) => {
    if (block.type === "heading") {
      return (
        <Text
          key={`h-${index}`}
          style={[
            styles.heading,
            {
              color: colors.text,
              fontSize: block.level <= 2 ? 18 : 15,
              marginTop: index === 0 ? 0 : 12,
            },
          ]}>
          {block.text}
        </Text>
      );
    }
    if (block.type === "paragraph") {
      return (
        <View key={`p-${index}`} style={styles.paragraph}>
          <InlineText
            text={block.text}
            color={inDay ? colors.textSecondary : colors.text}
            colors={colors}
          />
        </View>
      );
    }
    if (block.type === "list") {
      return (
        <ListBlock
          key={`l-${index}`}
          items={block.items}
          ordered={block.ordered}
          colors={colors}
        />
      );
    }
    return (
      <View
        key={`d-${index}`}
        style={[
          styles.dayCard,
          { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
        ]}>
        <Text style={[styles.dayTitle, { color: colors.tint }]}>{block.title}</Text>
        {renderBlocks(block.blocks, colors, true)}
      </View>
    );
  });
}

export function ConciergeMarkdown({
  content,
  colors,
  showCaret = false,
}: {
  content: string;
  colors: ThemeColors;
  showCaret?: boolean;
}) {
  const blocks = useMemo(() => parseBlocks(content), [content]);

  if (!content.trim() && !showCaret) return null;

  return (
    <View>
      {renderBlocks(blocks, colors)}
      {showCaret ? (
        <View style={[styles.caret, { backgroundColor: colors.tint }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontWeight: "800",
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  paragraph: {
    marginBottom: 10,
  },
  list: {
    gap: 8,
    marginBottom: 10,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  bullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  bulletText: {
    fontSize: 11,
    fontWeight: "800",
  },
  listCopy: {
    flex: 1,
  },
  nestedLine: {
    marginTop: 4,
  },
  dayCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  dayTitle: {
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  caret: {
    width: 8,
    height: 16,
    borderRadius: 2,
    marginTop: 2,
    opacity: 0.85,
  },
});
