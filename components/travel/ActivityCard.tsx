import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/components/useAppTheme';
import type { ActivityCategory, TravelActivity } from '@/lib/api';

interface ActivityCardProps {
  activity: TravelActivity;
  variant?: 'compact' | 'featured';
  onPress: (activity: TravelActivity) => void;
}

export const CATEGORY_META: Record<
  ActivityCategory,
  {
    label: string;
    gradient: readonly [string, string];
    iosIcon:
      | 'sparkles'
      | 'fork.knife'
      | 'building.columns.fill'
      | 'moon.stars.fill'
      | 'map.fill'
      | 'bed.double.fill'
      | 'figure.walk';
    androidIcon: string;
  }
> = {
  event: {
    label: 'Event',
    gradient: ['#7C2D50', '#D96B52'],
    iosIcon: 'sparkles',
    androidIcon: 'celebration',
  },
  activity: {
    label: 'Activity',
    gradient: ['#0A4D56', '#168A8B'],
    iosIcon: 'figure.walk',
    androidIcon: 'local_activity',
  },
  food: {
    label: 'Food & Drink',
    gradient: ['#8C3D1B', '#E07A42'],
    iosIcon: 'fork.knife',
    androidIcon: 'restaurant',
  },
  landmark: {
    label: 'Landmark',
    gradient: ['#1F3358', '#3F6396'],
    iosIcon: 'building.columns.fill',
    androidIcon: 'account_balance',
  },
  nightlife: {
    label: 'Nightlife',
    gradient: ['#2B1E54', '#693B9E'],
    iosIcon: 'moon.stars.fill',
    androidIcon: 'nightlife',
  },
  'day-trip': {
    label: 'Day Trip',
    gradient: ['#124A3E', '#288C6F'],
    iosIcon: 'map.fill',
    androidIcon: 'landscape',
  },
  stay: {
    label: 'Stay',
    gradient: ['#3A2D28', '#7A5B4B'],
    iosIcon: 'bed.double.fill',
    androidIcon: 'hotel',
  },
};

export function ActivityCard({
  activity,
  variant = 'featured',
  onPress,
}: ActivityCardProps) {
  const { colors } = useAppTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const meta = CATEGORY_META[activity.category] || CATEGORY_META.activity;
  const hasPhoto = Boolean(activity.imageUrl && !imgFailed);

  if (variant === 'compact') {
    return (
      <Pressable
        onPress={() => onPress(activity)}
        style={({ pressed }) => [
          styles.compactCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
            transform: [{ scale: pressed ? 0.99 : 1 }],
          },
        ]}>
        {hasPhoto ? (
          <Image
            source={{ uri: activity.imageUrl! }}
            onError={() => setImgFailed(true)}
            style={styles.compactThumb}
            resizeMode="cover"
          />
        ) : (
          <LinearGradient
            colors={meta.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.compactIconBox}>
            <SymbolView
              name={{
                ios: meta.iosIcon,
                android: meta.androidIcon as any,
                web: meta.androidIcon as any,
              }}
              size={20}
              tintColor="#FFFFFF"
            />
          </LinearGradient>
        )}

        <View style={styles.compactBody}>
          <View style={styles.compactTopRow}>
            <Text style={[styles.compactCat, { color: colors.tint }]}>
              {meta.label.toUpperCase()}
            </Text>
            {activity.rating ? (
              <Text style={[styles.compactRating, { color: colors.warning }]}>
                ★ {activity.rating}
              </Text>
            ) : null}
          </View>

          <Text style={[styles.compactTitle, { color: colors.text }]} numberOfLines={1}>
            {activity.title}
          </Text>

          <Text
            style={[styles.compactSummary, { color: colors.textSecondary }]}
            numberOfLines={2}>
            {activity.summary}
          </Text>

          <View style={styles.compactMetaRow}>
            {activity.priceRange ? (
              <View style={[styles.miniPill, { backgroundColor: colors.surfaceSubtle }]}>
                <Text style={[styles.miniPillText, { color: colors.textSecondary }]}>
                  {activity.priceRange}
                </Text>
              </View>
            ) : null}
            {activity.duration ? (
              <View style={[styles.miniPill, { backgroundColor: colors.surfaceSubtle }]}>
                <Text style={[styles.miniPillText, { color: colors.textSecondary }]}>
                  {activity.duration}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.detailsLink, { color: colors.tint }]}>
              Details →
            </Text>
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => onPress(activity)}
      style={({ pressed }) => [
        styles.featuredCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: pressed ? 0.9 : 1,
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}>
      <View style={styles.featuredHeroWrap}>
        {hasPhoto ? (
          <>
            <Image
              source={{ uri: activity.imageUrl! }}
              onError={() => setImgFailed(true)}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
            <LinearGradient
              colors={['rgba(0,0,0,0.12)', 'rgba(0,0,0,0.38)', 'rgba(0,0,0,0.82)']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : (
          <LinearGradient
            colors={meta.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}

        <View style={styles.featuredTop}>
          <View style={styles.featuredTopRow}>
            <View style={styles.catBadge}>
              <SymbolView
                name={{
                  ios: meta.iosIcon,
                  android: meta.androidIcon as any,
                  web: meta.androidIcon as any,
                }}
                size={12}
                tintColor="#FFFFFF"
              />
              <Text style={styles.catBadgeText}>{meta.label}</Text>
            </View>

            {activity.rating ? (
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingBadgeText}>★ {activity.rating}</Text>
              </View>
            ) : null}
          </View>

          <View>
            <Text style={styles.featuredTitle} numberOfLines={2}>
              {activity.title}
            </Text>
            <Text style={styles.featuredLocation} numberOfLines={1}>
              {activity.destination}
              {activity.neighborhood ? ` · ${activity.neighborhood}` : ''}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.featuredBottom}>
        <Text
          style={[styles.featuredSummary, { color: colors.textSecondary }]}
          numberOfLines={2}>
          {activity.summary}
        </Text>

        {activity.tags.length > 0 && (
          <View style={styles.tagRow}>
            {activity.tags.slice(0, 3).map((tag) => (
              <View
                key={tag}
                style={[styles.tagPill, { backgroundColor: colors.surfaceSubtle }]}>
                <Text style={[styles.tagText, { color: colors.textSecondary }]}>
                  {tag}
                </Text>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.featuredFooter, { borderTopColor: colors.border }]}>
          <View style={styles.footerSpecs}>
            {activity.priceRange ? (
              <Text style={[styles.specText, { color: colors.text }]}>
                {activity.priceRange}
              </Text>
            ) : null}
            {activity.priceRange && activity.duration ? (
              <Text style={[styles.specDot, { color: colors.textMuted }]}>·</Text>
            ) : null}
            {activity.duration ? (
              <Text style={[styles.specMuted, { color: colors.textMuted }]}>
                {activity.duration}
              </Text>
            ) : null}
          </View>

          <View style={styles.ctaRow}>
            <Text style={[styles.ctaText, { color: colors.tint }]}>Explore</Text>
            <SymbolView
              name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              size={13}
              tintColor={colors.tint}
            />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  compactCard: {
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 12,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  compactThumb: {
    width: 62,
    height: 76,
    borderRadius: 13,
    backgroundColor: '#1E293B',
  },
  compactIconBox: {
    width: 62,
    height: 76,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactBody: {
    flex: 1,
    gap: 3,
  },
  compactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  compactCat: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  compactRating: {
    fontSize: 11,
    fontWeight: '800',
  },
  compactTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  compactSummary: {
    fontSize: 12,
    lineHeight: 17,
  },
  compactMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  miniPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  miniPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  detailsLink: {
    marginLeft: 'auto',
    fontSize: 11,
    fontWeight: '800',
  },
  featuredCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  featuredHeroWrap: {
    height: 172,
    overflow: 'hidden',
  },
  featuredTop: {
    flex: 1,
    padding: 15,
    justifyContent: 'space-between',
  },
  featuredTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.42)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  catBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  ratingBadge: {
    backgroundColor: 'rgba(0,0,0,0.46)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  ratingBadgeText: {
    color: '#FDE68A',
    fontSize: 11,
    fontWeight: '800',
  },
  featuredTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  featuredLocation: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  featuredBottom: {
    padding: 15,
  },
  featuredSummary: {
    fontSize: 13,
    lineHeight: 19,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  tagPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '600',
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerSpecs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  specText: {
    fontSize: 13,
    fontWeight: '800',
  },
  specDot: {
    fontSize: 13,
  },
  specMuted: {
    fontSize: 12,
    fontWeight: '500',
  },
  ctaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ctaText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
