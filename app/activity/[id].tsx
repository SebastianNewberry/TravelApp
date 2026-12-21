import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import * as WebBrowser from 'expo-web-browser';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/components/useAppTheme';
import { CATEGORY_META } from '@/components/travel/ActivityCard';
import {
  attachActivityToTrip,
  createTrip,
  enrichActivityWithWebSearch,
  getActivityById,
  getTrips,
  type TravelActivity,
  type Trip,
} from '@/lib/api';
import { useSession } from '@/lib/auth-client';

export default function ActivityDetailScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: session } = useSession();

  const [activity, setActivity] = useState<TravelActivity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [enriching, setEnriching] = useState(false);
  const [enrichNotice, setEnrichNotice] = useState<string | null>(null);

  const [showTripPicker, setShowTripPicker] = useState(false);
  const [userTrips, setUserTrips] = useState<Trip[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [savingToTripId, setSavingToTripId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!id) return;
    getActivityById(String(id))
      .then((res) => {
        if (active) {
          setActivity(res.activity);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (active) {
          setError(err?.message || 'Could not load activity details.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [id]);

  const openExternalUrl = async (url: string) => {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      Alert.alert('Cannot open link', url);
    }
  };

  const handleEnrichLive = async () => {
    if (!activity || enriching) return;
    setEnriching(true);
    setEnrichNotice(null);
    try {
      const res = await enrichActivityWithWebSearch(activity.id);
      setActivity(res.activity);
      setHeroImgFailed(false);
      if (!res.searchConfigured) {
        setEnrichNotice(
          res.message ||
            'Add PARALLEL_API_KEY to .env to pull live web hours, tickets, and reviews.',
        );
      } else {
        const providerName = res.searchProvider === 'parallel' ? 'Parallel Search' : 'Brave Search';
        setEnrichNotice(
          `Updated with ${res.resultsCount} live ${providerName} sources${res.photoRefreshed ? ' + fresh photo' : ''}.`,
        );
      }
    } catch (err: any) {
      setEnrichNotice(err?.message || 'Brave Search request failed.');
    } finally {
      setEnriching(false);
    }
  };

  const handleOpenTripPicker = async () => {
    if (!session?.user) {
      Alert.alert(
        'Sign in to save to a trip',
        'Sign in on the My Trips tab to add events & activities to your saved itineraries.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Go to My Trips',
            onPress: () => {
              router.back();
              router.push('/(tabs)/two');
            },
          },
        ],
      );
      return;
    }

    setShowTripPicker((v) => !v);
    if (!showTripPicker) {
      setLoadingTrips(true);
      try {
        const res = await getTrips();
        setUserTrips(res.trips);
      } catch {
        setUserTrips([]);
      } finally {
        setLoadingTrips(false);
      }
    }
  };

  const handleAttachToTrip = async (trip: Trip) => {
    if (!activity) return;
    setSavingToTripId(trip.id);
    try {
      await attachActivityToTrip(trip.id, activity.id);
      setSavedNotice(`Saved to "${trip.title}"`);
      setShowTripPicker(false);
    } catch (err: any) {
      Alert.alert('Could not attach', err?.message || 'Please try again.');
    } finally {
      setSavingToTripId(null);
    }
  };

  const handleQuickCreateTripAndAttach = async () => {
    if (!activity) return;
    setSavingToTripId('new');
    try {
      const city = activity.destination.split(',')[0].trim();
      const { trip } = await createTrip({
        title: `${city} Getaway`,
        destination: activity.destination,
        notes: `Started from ${activity.title}`,
      });
      await attachActivityToTrip(trip.id, activity.id);
      setSavedNotice(`Created "${trip.title}" & saved this spot!`);
      setShowTripPicker(false);
    } catch (err: any) {
      Alert.alert('Could not create trip', err?.message || 'Please try again.');
    } finally {
      setSavingToTripId(null);
    }
  };

  const handleAskConcierge = () => {
    if (!activity) return;
    router.back();
    router.push({
      pathname: '/(tabs)/concierge' as any,
      params: {
        destination: activity.destination.split(',')[0].trim(),
        prompt: `Tell me insider tips, nearby food spots, and how to fit "${activity.title}" into a great day in ${activity.destination}.`,
      },
    });
  };

  if (loading) {
    return (
      <View style={[styles.centerScreen, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Loading experience details…
        </Text>
      </View>
    );
  }

  if (error || !activity) {
    return (
      <View style={[styles.centerScreen, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorTitle, { color: colors.text }]}>
          Experience unavailable
        </Text>
        <Text style={[styles.errorSub, { color: colors.textSecondary }]}>
          {error || 'Could not find this event or activity.'}
        </Text>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backFallbackBtn, { backgroundColor: colors.tint }]}>
          <Text style={[styles.backFallbackText, { color: colors.tintText }]}>
            Go Back
          </Text>
        </Pressable>
      </View>
    );
  }

  const meta = CATEGORY_META[activity.category] || CATEGORY_META.activity;
  const hasPhoto = Boolean(activity.imageUrl && !heroImgFailed);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 110 }}
        showsVerticalScrollIndicator={false}>
        {/* Full-bleed Photo / Category Gradient Hero */}
        <View style={styles.heroWrap}>
          {hasPhoto ? (
            <>
              <Image
                source={{ uri: activity.imageUrl! }}
                onError={() => setHeroImgFailed(true)}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
              <LinearGradient
                colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0.48)', 'rgba(0,0,0,0.88)']}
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

          <View style={[styles.hero, { paddingTop: insets.top + 12 }]}>
            {!hasPhoto && <View style={styles.heroOrb} pointerEvents="none" />}

            <View style={styles.heroTopRow}>
              <Pressable
                onPress={() => router.back()}
                style={({ pressed }) => [
                  styles.closeCircle,
                  pressed && { opacity: 0.75 },
                ]}>
                <SymbolView
                  name={{ ios: 'xmark', android: 'close', web: 'close' }}
                  size={16}
                  tintColor="#FFFFFF"
                />
              </Pressable>

              <View style={styles.heroBadges}>
                <View style={styles.heroPill}>
                  <SymbolView
                    name={{
                      ios: meta.iosIcon,
                      android: meta.androidIcon as any,
                      web: meta.androidIcon as any,
                    }}
                    size={12}
                    tintColor="#FFFFFF"
                  />
                  <Text style={styles.heroPillText}>{meta.label}</Text>
                </View>
                {activity.rating ? (
                  <View style={styles.ratingPill}>
                    <Text style={styles.ratingPillText}>★ {activity.rating}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <Text style={styles.heroTitle}>{activity.title}</Text>

            <View style={styles.locationRow}>
              <SymbolView
                name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }}
                size={14}
                tintColor="rgba(255,255,255,0.88)"
              />
              <Text style={styles.locationText}>
                {activity.destination}
                {activity.neighborhood ? ` · ${activity.neighborhood}` : ''}
              </Text>
            </View>

            <View style={styles.sourcePillRow}>
              <View style={styles.sourceTag}>
                <Text style={styles.sourceTagText}>
                  {activity.googlePlaceId
                    ? 'Google Places Verified · Saved in DB'
                    : activity.source === 'ai-concierge'
                      ? 'AI Concierge Pick · Saved in DB'
                      : activity.source === 'parallel-search'
                        ? 'Parallel Web Enriched · Saved in DB'
                        : 'Curated Guide · Saved in DB'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.body}>
          {/* Quick Facts Bento Strip */}
          <View style={styles.factsGrid}>
            <View
              style={[
                styles.factTile,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.factLabel, { color: colors.textMuted }]}>PRICE</Text>
              <Text style={[styles.factValue, { color: colors.text }]} numberOfLines={1}>
                {activity.priceRange || 'Varies'}
              </Text>
            </View>

            <View
              style={[
                styles.factTile,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.factLabel, { color: colors.textMuted }]}>DURATION</Text>
              <Text style={[styles.factValue, { color: colors.text }]} numberOfLines={1}>
                {activity.duration || 'Flexible'}
              </Text>
            </View>

            <View
              style={[
                styles.factTile,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.factLabel, { color: colors.textMuted }]}>RATING</Text>
              <Text style={[styles.factValue, { color: colors.tint }]} numberOfLines={1}>
                {activity.rating ? `★ ${activity.rating}` : 'Top Pick'}
              </Text>
            </View>
          </View>

          {savedNotice && (
            <View
              style={[
                styles.bannerBox,
                { backgroundColor: colors.successSoft, borderColor: colors.success },
              ]}>
              <Text style={[styles.bannerText, { color: colors.success }]}>
                ✓ {savedNotice}
              </Text>
            </View>
          )}

          {/* Inline Trip Picker when tapped */}
          {showTripPicker && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.tint },
              ]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Add to which trip?
              </Text>
              {loadingTrips ? (
                <ActivityIndicator color={colors.tint} style={{ marginVertical: 12 }} />
              ) : (
                <>
                  {userTrips.map((t) => (
                    <Pressable
                      key={t.id}
                      onPress={() => handleAttachToTrip(t)}
                      disabled={savingToTripId !== null}
                      style={({ pressed }) => [
                        styles.tripOptionRow,
                        {
                          backgroundColor: colors.surfaceSubtle,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.tripOptionTitle, { color: colors.text }]}>
                          {t.title}
                        </Text>
                        <Text style={[styles.tripOptionSub, { color: colors.textMuted }]}>
                          {t.destination}
                        </Text>
                      </View>
                      {savingToTripId === t.id ? (
                        <ActivityIndicator size="small" color={colors.tint} />
                      ) : (
                        <Text style={[styles.tripOptionCta, { color: colors.tint }]}>
                          + Add
                        </Text>
                      )}
                    </Pressable>
                  ))}

                  <Pressable
                    onPress={handleQuickCreateTripAndAttach}
                    disabled={savingToTripId !== null}
                    style={[
                      styles.quickCreateTripBtn,
                      { backgroundColor: colors.tintSoft },
                    ]}>
                    {savingToTripId === 'new' ? (
                      <ActivityIndicator size="small" color={colors.tint} />
                    ) : (
                      <Text style={[styles.quickCreateTripText, { color: colors.tint }]}>
                        + Create new {activity.destination.split(',')[0]} trip & save
                      </Text>
                    )}
                  </Pressable>
                </>
              )}
            </View>
          )}

          {/* Overview */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Why it&apos;s worth going
            </Text>
            <Text style={[styles.description, { color: colors.textSecondary }]}>
              {activity.description}
            </Text>

            {activity.bestTime ? (
              <View style={[styles.bestTimeBox, { backgroundColor: colors.surfaceSubtle }]}>
                <SymbolView
                  name={{ ios: 'clock.fill', android: 'schedule', web: 'schedule' }}
                  size={15}
                  tintColor={colors.tint}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.bestTimeLabel, { color: colors.textMuted }]}>
                    BEST TIME TO GO
                  </Text>
                  <Text style={[styles.bestTimeValue, { color: colors.text }]}>
                    {activity.bestTime}
                  </Text>
                </View>
              </View>
            ) : null}

            {activity.tags.length > 0 && (
              <View style={styles.tagsWrap}>
                {activity.tags.map((tag) => (
                  <View
                    key={tag}
                    style={[styles.tagChip, { backgroundColor: colors.tintSoft }]}>
                    <Text style={[styles.tagChipText, { color: colors.tint }]}>
                      {tag}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Highlights */}
          {activity.highlights.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Insider Highlights
              </Text>
              {activity.highlights.map((item, idx) => (
                <View key={`${idx}-${item}`} style={styles.highlightRow}>
                  <View
                    style={[
                      styles.highlightBullet,
                      { backgroundColor: colors.successSoft },
                    ]}>
                    <SymbolView
                      name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                      size={11}
                      tintColor={colors.success}
                    />
                  </View>
                  <Text style={[styles.highlightText, { color: colors.textSecondary }]}>
                    {item}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* Address & Official Website */}
          {(activity.address || activity.websiteUrl) && (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Location & Links
              </Text>
              {activity.address ? (
                <View style={styles.addressRow}>
                  <SymbolView
                    name={{ ios: 'map', android: 'place', web: 'place' }}
                    size={16}
                    tintColor={colors.tint}
                  />
                  <Text style={[styles.addressText, { color: colors.textSecondary }]}>
                    {activity.address}
                  </Text>
                </View>
              ) : null}

              {activity.websiteUrl ? (
                <Pressable
                  onPress={() => openExternalUrl(activity.websiteUrl!)}
                  style={({ pressed }) => [
                    styles.websiteBtn,
                    {
                      backgroundColor: colors.surfaceSubtle,
                      borderColor: colors.border,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}>
                  <SymbolView
                    name={{ ios: 'safari', android: 'open_in_new', web: 'open_in_new' }}
                    size={15}
                    tintColor={colors.tint}
                  />
                  <Text
                    style={[styles.websiteBtnText, { color: colors.tint }]}
                    numberOfLines={1}>
                    Open Official Website & Tickets
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          {/* Live Parallel Web Search & Places Enrichment */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.webHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Live Web Info (Parallel Search)
                </Text>
                <Text style={[styles.webSub, { color: colors.textMuted }]}>
                  Fetch current hours, ticket links, and place details via the AI Lambda.
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleEnrichLive}
              disabled={enriching}
              style={({ pressed }) => [
                styles.enrichBtn,
                {
                  backgroundColor: colors.accentSoft,
                  borderColor: colors.accent,
                  opacity: pressed || enriching ? 0.8 : 1,
                },
              ]}>
              {enriching ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <SymbolView
                  name={{ ios: 'globe', android: 'travel_explore', web: 'travel_explore' }}
                  size={15}
                  tintColor={colors.accent}
                />
              )}
              <Text style={[styles.enrichBtnText, { color: colors.accent }]}>
                {enriching
                  ? 'Searching Live Web…'
                  : activity.webSnippets.length > 0
                    ? 'Refresh Live Web Results & Photo'
                    : 'Fetch Live Hours & Links (Parallel)'}
              </Text>
            </Pressable>

            {enrichNotice && (
              <Text style={[styles.enrichNotice, { color: colors.textSecondary }]}>
                {enrichNotice}
              </Text>
            )}

            {activity.webSnippets.length > 0 && (
              <View style={styles.snippetsList}>
                {activity.webSnippets.map((snippet) => (
                  <Pressable
                    key={snippet.url}
                    onPress={() => openExternalUrl(snippet.url)}
                    style={({ pressed }) => [
                      styles.snippetCard,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    <Text
                      style={[styles.snippetHost, { color: colors.tint }]}
                      numberOfLines={1}>
                      {snippet.hostname}
                    </Text>
                    <Text
                      style={[styles.snippetTitle, { color: colors.text }]}
                      numberOfLines={2}>
                      {snippet.title}
                    </Text>
                    {snippet.description ? (
                      <Text
                        style={[styles.snippetDesc, { color: colors.textSecondary }]}
                        numberOfLines={2}>
                        {snippet.description}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}>
        <Pressable
          onPress={handleAskConcierge}
          style={({ pressed }) => [
            styles.secondaryBottomBtn,
            {
              backgroundColor: colors.surfaceSubtle,
              opacity: pressed ? 0.8 : 1,
            },
          ]}>
          <SymbolView
            name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
            size={16}
            tintColor={colors.text}
          />
          <Text style={[styles.secondaryBottomText, { color: colors.text }]}>
            Ask AI
          </Text>
        </Pressable>

        <Pressable
          onPress={handleOpenTripPicker}
          style={({ pressed }) => [
            styles.primaryBottomBtn,
            {
              backgroundColor: colors.tint,
              opacity: pressed ? 0.85 : 1,
            },
          ]}>
          <SymbolView
            name={{ ios: 'bookmark.fill', android: 'bookmark_add', web: 'bookmark_add' }}
            size={16}
            tintColor={colors.tintText}
          />
          <Text style={[styles.primaryBottomText, { color: colors.tintText }]}>
            Save to My Trip
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  errorSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  backFallbackBtn: {
    marginTop: 10,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  backFallbackText: {
    fontSize: 14,
    fontWeight: '800',
  },
  heroWrap: {
    minHeight: 268,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
  },
  hero: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 28,
    justifyContent: 'flex-end',
  },
  heroOrb: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -60,
    right: -50,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  ratingPill: {
    backgroundColor: 'rgba(0,0,0,0.32)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  ratingPillText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '800',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 33,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  locationText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 14,
    fontWeight: '600',
  },
  sourcePillRow: {
    flexDirection: 'row',
    marginTop: 14,
  },
  sourceTag: {
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sourceTagText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '600',
  },
  body: {
    padding: 20,
  },
  factsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  factTile: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  factLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  factValue: {
    fontSize: 13,
    fontWeight: '800',
  },
  bannerBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
  },
  bestTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    marginTop: 14,
  },
  bestTimeLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  bestTimeValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 14,
  },
  tagChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  highlightBullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  highlightText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
  },
  addressText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  websiteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  websiteBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  webHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  webSub: {
    fontSize: 12,
    marginTop: -4,
    marginBottom: 12,
  },
  enrichBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  enrichBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  enrichNotice: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
  snippetsList: {
    gap: 9,
    marginTop: 14,
  },
  snippetCard: {
    borderRadius: 13,
    padding: 12,
    gap: 3,
  },
  snippetHost: {
    fontSize: 11,
    fontWeight: '800',
  },
  snippetTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  snippetDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  tripOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 13,
    marginBottom: 8,
  },
  tripOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  tripOptionSub: {
    fontSize: 12,
    marginTop: 1,
  },
  tripOptionCta: {
    fontSize: 13,
    fontWeight: '800',
  },
  quickCreateTripBtn: {
    borderRadius: 13,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  quickCreateTripText: {
    fontSize: 13,
    fontWeight: '800',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  secondaryBottomBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 15,
    paddingVertical: 14,
  },
  secondaryBottomText: {
    fontSize: 14,
    fontWeight: '800',
  },
  primaryBottomBtn: {
    flex: 1.7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 15,
    paddingVertical: 14,
  },
  primaryBottomText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
