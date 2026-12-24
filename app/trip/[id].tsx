import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/components/useAppTheme';
import { TravelMap } from '@/components/travel/TravelMap';
import {
  appendTripTrackPoints,
  checkInTripLandmark,
  getTripById,
  startTripTracking,
  stopTripTracking,
  updateTripStatus,
  updateTripStop,
  type Trip,
  type TripStop,
  type TripTrackPoint,
} from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import {
  formatDistance,
  haversineMeters,
  pathDistanceMeters,
  toCoord,
} from '@/lib/geo';
import { formatTripDates } from '@/lib/trip-dates';
import {
  getCurrentTripLocation,
  requestTripLocationPermission,
  reverseGeocodeLabel,
  watchTripLocation,
  type LiveLocation,
} from '@/lib/trip-tracking';

const NEXT_STATUS: Record<Trip['status'], Trip['status']> = {
  planning: 'booked',
  booked: 'completed',
  completed: 'planning',
  cancelled: 'planning',
};

const NEARBY_METERS = 220;
const AUTO_VISIT_METERS = 140;

function toLivePoints(points: TripTrackPoint[]) {
  return points
    .map((point) => {
      const latitude = toCoord(point.latitude);
      const longitude = toCoord(point.longitude);
      if (latitude === null || longitude === null) return null;
      return { latitude, longitude };
    })
    .filter((point): point is { latitude: number; longitude: number } => Boolean(point));
}

export default function TripDetailScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: session, isPending: sessionLoading } = useSession();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingStopId, setSavingStopId] = useState<string | null>(null);
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [liveLocation, setLiveLocation] = useState<LiveLocation | null>(null);
  const [checkInNote, setCheckInNote] = useState<string | null>(null);

  const pendingPoints = useRef<LiveLocation[]>([]);
  const lastSavedPoint = useRef<LiveLocation | null>(null);
  const autoVisited = useRef(new Set<string>());
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tripRef = useRef<Trip | null>(null);

  useEffect(() => {
    tripRef.current = trip;
  }, [trip]);

  const loadTrip = useCallback(async () => {
    if (!id) return;
    try {
      const res = await getTripById(String(id));
      setTrip(res.trip);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load this trip.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    if (!id) return;
    getTripById(String(id))
      .then((res) => {
        if (!active) return;
        setTrip(res.trip);
        setError(null);
        setLoading(false);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'Could not load this trip.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const stops = useMemo(() => trip?.activities ?? [], [trip?.activities]);
  const trackPoints = useMemo(() => trip?.trackPoints ?? [], [trip?.trackPoints]);
  const visitedCount = stops.filter((stop) => stop.visited).length;
  const progress = stops.length === 0 ? 0 : visitedCount / stops.length;
  const journeyDistance = useMemo(
    () => pathDistanceMeters(toLivePoints(trackPoints)),
    [trackPoints],
  );

  const groupedStops = useMemo(() => {
    const groups = new Map<string, TripStop[]>();
    for (const stop of stops) {
      const key = stop.dayNumber ? `Day ${stop.dayNumber}` : 'Unscheduled';
      const list = groups.get(key) ?? [];
      list.push(stop);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [stops]);

  const nearbyStops = useMemo(() => {
    if (!liveLocation) return [];
    return stops
      .map((stop) => {
        const latitude = toCoord(stop.latitude);
        const longitude = toCoord(stop.longitude);
        if (latitude === null || longitude === null) return null;
        const meters = haversineMeters(liveLocation, { latitude, longitude });
        return { stop, meters };
      })
      .filter((item): item is { stop: TripStop; meters: number } => Boolean(item))
      .filter((item) => item.meters <= NEARBY_METERS)
      .sort((a, b) => a.meters - b.meters);
  }, [liveLocation, stops]);

  const mapPoints = useMemo(() => {
    const points = stops
      .filter((stop) => stop.latitude && stop.longitude)
      .map((stop) => ({
        id: stop.id,
        title: stop.title,
        latitude: stop.latitude!,
        longitude: stop.longitude!,
        visited: Boolean(stop.visited) || trip?.status === 'completed',
        subtitle: stop.destination,
      }));

    if (points.length === 0 && trip?.destinationLat && trip.destinationLng) {
      points.push({
        id: `${trip.id}-destination`,
        title: trip.destination,
        latitude: trip.destinationLat,
        longitude: trip.destinationLng,
        visited: trip.status === 'completed',
        subtitle: trip.title,
      });
    }

    return points;
  }, [stops, trip]);

  const flushTrackPoints = useCallback(async () => {
    const currentTrip = tripRef.current;
    if (!currentTrip || pendingPoints.current.length === 0) return;
    const batch = pendingPoints.current.splice(0, pendingPoints.current.length);
    try {
      const res = await appendTripTrackPoints(currentTrip.id, batch);
      setTrip((prev) =>
        prev
          ? { ...prev, trackPoints: [...(prev.trackPoints ?? []), ...res.points] }
          : prev,
      );
    } catch (err: any) {
      pendingPoints.current.unshift(...batch);
      setLocationError(err?.message || 'Could not save this part of the journey.');
    }
  }, []);

  const queueTrackPoint = useCallback(
    (location: LiveLocation) => {
      const previous = lastSavedPoint.current;
      if (previous && haversineMeters(previous, location) < 10) return;
      lastSavedPoint.current = location;
      pendingPoints.current.push(location);
      if (pendingPoints.current.length >= 3) {
        void flushTrackPoints();
        return;
      }
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = setTimeout(() => {
        void flushTrackPoints();
      }, 12000);
    },
    [flushTrackPoints],
  );

  const markNearbyVisited = useCallback(
    async (location: LiveLocation) => {
      const currentTrip = tripRef.current;
      if (!currentTrip) return;
      const currentStops = currentTrip.activities ?? [];
      for (const stop of currentStops) {
        if (stop.visited || autoVisited.current.has(stop.id)) continue;
        const latitude = toCoord(stop.latitude);
        const longitude = toCoord(stop.longitude);
        if (latitude === null || longitude === null) continue;
        if (haversineMeters(location, { latitude, longitude }) > AUTO_VISIT_METERS) {
          continue;
        }
        autoVisited.current.add(stop.id);
        setTrip((prev) =>
          prev
            ? {
                ...prev,
                activities: (prev.activities ?? []).map((item) =>
                  item.id === stop.id ? { ...item, visited: true } : item,
                ),
              }
            : prev,
        );
        setCheckInNote(`You reached ${stop.title}`);
        try {
          await updateTripStop(currentTrip.id, stop.id, { visited: true });
        } catch {
          autoVisited.current.delete(stop.id);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!trip?.trackingActive) return;
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;

    (async () => {
      const granted = await requestTripLocationPermission();
      if (!granted) {
        if (!cancelled) {
          setLocationError('Location permission is needed to record this journey.');
        }
        return;
      }
      try {
        const current = await getCurrentTripLocation();
        if (cancelled) return;
        setLiveLocation(current);
        setLocationError(null);
        queueTrackPoint(current);
        await markNearbyVisited(current);
        subscription = await watchTripLocation(
          (location) => {
            setLiveLocation(location);
            queueTrackPoint(location);
            void markNearbyVisited(location);
          },
          (message) => setLocationError(message),
        );
      } catch (err: any) {
        if (!cancelled) {
          setLocationError(err?.message || 'Could not read your current location.');
        }
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
      if (flushTimer.current) clearTimeout(flushTimer.current);
      void flushTrackPoints();
    };
  }, [trip?.trackingActive, trip?.id, queueTrackPoint, markNearbyVisited, flushTrackPoints]);

  const handleToggleVisited = async (stop: TripStop) => {
    if (!trip) return;
    const nextVisited = !stop.visited;
    setSavingStopId(stop.id);
    setTrip({
      ...trip,
      activities: stops.map((item) =>
        item.id === stop.id ? { ...item, visited: nextVisited } : item,
      ),
    });
    try {
      await updateTripStop(trip.id, stop.id, { visited: nextVisited });
    } catch (err: any) {
      setTrip({
        ...trip,
        activities: stops,
      });
      Alert.alert('Could not update stop', err?.message || 'Please try again.');
    } finally {
      setSavingStopId(null);
    }
  };

  const handleSetDay = async (stop: TripStop, dayNumber: number) => {
    if (!trip) return;
    setSavingStopId(stop.id);
    try {
      await updateTripStop(trip.id, stop.id, { dayNumber });
      await loadTrip();
    } catch (err: any) {
      Alert.alert('Could not set day', err?.message || 'Please try again.');
    } finally {
      setSavingStopId(null);
    }
  };

  const handleCycleStatus = async () => {
    if (!trip) return;
    const next = NEXT_STATUS[trip.status];
    setTrip({ ...trip, status: next });
    try {
      await updateTripStatus(trip.id, next);
    } catch (err: any) {
      setTrip(trip);
      Alert.alert('Could not update trip', err?.message || 'Please try again.');
    }
  };

  const handleToggleTracking = async () => {
    if (!trip) return;
    setTrackingBusy(true);
    try {
      if (trip.trackingActive) {
        await flushTrackPoints();
        const res = await stopTripTracking(trip.id);
        setTrip((prev) => (prev ? { ...prev, trackingActive: res.trip.trackingActive } : prev));
        setCheckInNote('Journey saved. You can replay the path on the map.');
      } else {
        const granted = await requestTripLocationPermission();
        if (!granted) {
          setLocationError('Location permission is needed to record this journey.');
          return;
        }
        const res = await startTripTracking(trip.id);
        setTrip((prev) => (prev ? { ...prev, trackingActive: res.trip.trackingActive } : prev));
        setLocationError(null);
        setCheckInNote('Tracking is on. Walk or ride and the map will draw your path.');
      }
    } catch (err: any) {
      Alert.alert('Could not update tracking', err?.message || 'Please try again.');
    } finally {
      setTrackingBusy(false);
    }
  };

  const handleCheckIn = async () => {
    if (!trip) return;
    setCheckingIn(true);
    try {
      const granted = await requestTripLocationPermission();
      if (!granted) {
        setLocationError('Location permission is needed to check in.');
        return;
      }
      const location = liveLocation ?? (await getCurrentTripLocation());
      setLiveLocation(location);
      const label = await reverseGeocodeLabel(location);
      await checkInTripLandmark(trip.id, {
        latitude: location.latitude,
        longitude: location.longitude,
        title: label.title,
        neighborhood: label.neighborhood,
      });
      await loadTrip();
      setCheckInNote(`Checked in at ${label.title}`);
      setLocationError(null);
    } catch (err: any) {
      Alert.alert('Could not check in', err?.message || 'Please try again.');
    } finally {
      setCheckingIn(false);
    }
  };

  if (sessionLoading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.tint} />
      </View>
    );
  }

  if (!session?.user) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorTitle, { color: colors.text }]}>Sign in to track trips</Text>
        <Pressable
          onPress={() => router.replace('/(tabs)/two')}
          style={[styles.primaryBtn, { backgroundColor: colors.tint }]}>
          <Text style={[styles.primaryBtnText, { color: colors.tintText }]}>Go to My Trips</Text>
        </Pressable>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.tint} />
      </View>
    );
  }

  if (error || !trip) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={[styles.errorTitle, { color: colors.text }]}>Trip unavailable</Text>
        <Text style={[styles.errorSub, { color: colors.textSecondary }]}>
          {error || 'This itinerary could not be found.'}
        </Text>
        <Pressable
          onPress={() => router.replace('/(tabs)/two')}
          style={[styles.primaryBtn, { backgroundColor: colors.tint }]}>
          <Text style={[styles.primaryBtnText, { color: colors.tintText }]}>Go to My Trips</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 28,
          paddingHorizontal: 20,
        }}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <SymbolView
              name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
              size={16}
              tintColor={colors.text}
            />
          </Pressable>
          <Pressable
            onPress={handleCycleStatus}
            style={[styles.statusPill, { backgroundColor: colors.tintSoft }]}>
            <Text style={[styles.statusText, { color: colors.tint }]}>
              {trip.status.toUpperCase()}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.eyebrow, { color: colors.tint }]}>TRIP TRACKER</Text>
        <Text style={[styles.title, { color: colors.text }]}>{trip.title}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {trip.destination}
          {formatTripDates(trip) ? ` · ${formatTripDates(trip)}` : ''}
        </Text>

        <View
          style={[
            styles.progressCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.progressHeader}>
            <Text style={[styles.progressTitle, { color: colors.text }]}>
              {visitedCount} of {stops.length} landmarks visited
            </Text>
            <Text style={[styles.progressPct, { color: colors.tint }]}>
              {Math.round(progress * 100)}%
            </Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progress * 100)}%`, backgroundColor: colors.tint },
              ]}
            />
          </View>
        </View>

        <View
          style={[
            styles.journeyCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}>
          <View style={styles.journeyHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.journeyTitle, { color: colors.text }]}>Live journey</Text>
              <Text style={[styles.journeySub, { color: colors.textSecondary }]}>
                {trip.trackingActive
                  ? 'Recording your location and drawing the path as you go.'
                  : 'Start tracking to record where you walk and the landmarks you pass.'}
              </Text>
            </View>
            <View
              style={[
                styles.livePill,
                {
                  backgroundColor: trip.trackingActive ? colors.successSoft : colors.surfaceSubtle,
                },
              ]}>
              <Text
                style={{
                  color: trip.trackingActive ? colors.success : colors.textMuted,
                  fontSize: 11,
                  fontWeight: '800',
                }}>
                {trip.trackingActive ? 'LIVE' : 'IDLE'}
              </Text>
            </View>
          </View>

          <View style={styles.journeyStats}>
            <View style={styles.journeyStat}>
              <Text style={[styles.journeyStatValue, { color: colors.text }]}>
                {formatDistance(journeyDistance)}
              </Text>
              <Text style={[styles.journeyStatLabel, { color: colors.textMuted }]}>Distance</Text>
            </View>
            <View style={styles.journeyStat}>
              <Text style={[styles.journeyStatValue, { color: colors.text }]}>
                {trackPoints.length}
              </Text>
              <Text style={[styles.journeyStatLabel, { color: colors.textMuted }]}>Path points</Text>
            </View>
            <View style={styles.journeyStat}>
              <Text style={[styles.journeyStatValue, { color: colors.text }]}>
                {nearbyStops.length}
              </Text>
              <Text style={[styles.journeyStatLabel, { color: colors.textMuted }]}>Nearby</Text>
            </View>
          </View>

          <View style={styles.journeyActions}>
            <Pressable
              onPress={handleToggleTracking}
              disabled={trackingBusy}
              style={[
                styles.journeyBtn,
                {
                  backgroundColor: trip.trackingActive ? colors.accent : colors.tint,
                  opacity: trackingBusy ? 0.7 : 1,
                },
              ]}>
              {trackingBusy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.journeyBtnText}>
                  {trip.trackingActive ? 'Stop tracking' : 'Start tracking'}
                </Text>
              )}
            </Pressable>
            <Pressable
              onPress={handleCheckIn}
              disabled={checkingIn}
              style={[
                styles.journeyBtnSecondary,
                { borderColor: colors.border, opacity: checkingIn ? 0.7 : 1 },
              ]}>
              {checkingIn ? (
                <ActivityIndicator color={colors.tint} />
              ) : (
                <Text style={[styles.journeyBtnSecondaryText, { color: colors.tint }]}>
                  Check in here
                </Text>
              )}
            </Pressable>
          </View>

          {locationError ? (
            <Text style={[styles.journeyNote, { color: colors.danger }]}>{locationError}</Text>
          ) : null}
          {checkInNote ? (
            <Text style={[styles.journeyNote, { color: colors.success }]}>{checkInNote}</Text>
          ) : null}
        </View>

        <TravelMap
          points={mapPoints}
          path={trackPoints}
          currentLocation={liveLocation}
          height={280}
          emptyLabel="Start tracking or save landmarks to plot this journey."
          onPressPoint={(point) => {
            if (point.id.endsWith('-destination')) return;
            router.push(`/activity/${encodeURIComponent(point.id)}` as Href);
          }}
        />

        {nearbyStops.length > 0 ? (
          <View style={styles.nearbyWrap}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Nearby landmarks</Text>
            {nearbyStops.map(({ stop, meters }) => (
              <Pressable
                key={stop.id}
                onPress={() => handleToggleVisited(stop)}
                style={[
                  styles.nearbyCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stopTitle, { color: colors.text }]}>{stop.title}</Text>
                  <Text style={[styles.stopMeta, { color: colors.textSecondary }]}>
                    {formatDistance(meters)} away
                    {stop.visited ? ' · Visited' : ' · Tap to mark visited'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.text }]}>Landmarks</Text>
        {stops.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No landmarks yet</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Save places from Explore, or check in at your current location while you travel.
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)')}
              style={[styles.primaryBtn, { backgroundColor: colors.tint }]}>
              <Text style={[styles.primaryBtnText, { color: colors.tintText }]}>
                Find places
              </Text>
            </Pressable>
          </View>
        ) : (
          groupedStops.map(([label, group]) => (
            <View key={label} style={styles.dayGroup}>
              <Text style={[styles.dayLabel, { color: colors.textMuted }]}>{label}</Text>
              {group.map((stop) => (
                <View
                  key={stop.id}
                  style={[
                    styles.stopCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}>
                  <Pressable
                    onPress={() => handleToggleVisited(stop)}
                    style={[
                      styles.checkBtn,
                      {
                        backgroundColor: stop.visited ? colors.successSoft : colors.surfaceSubtle,
                        borderColor: stop.visited ? colors.success : colors.border,
                      },
                    ]}>
                    {savingStopId === stop.id ? (
                      <ActivityIndicator size="small" color={colors.tint} />
                    ) : (
                      <Text
                        style={{
                          color: stop.visited ? colors.success : colors.textMuted,
                          fontWeight: '800',
                        }}>
                        {stop.visited ? '✓' : ''}
                      </Text>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      router.push(`/activity/${encodeURIComponent(stop.id)}` as Href)
                    }
                    style={{ flex: 1 }}>
                    <Text style={[styles.stopTitle, { color: colors.text }]}>{stop.title}</Text>
                    <Text style={[styles.stopMeta, { color: colors.textSecondary }]}>
                      {stop.neighborhood || stop.destination}
                      {stop.visited ? ' · Visited' : ' · Planned'}
                    </Text>
                  </Pressable>
                  <View style={styles.dayPicker}>
                    {[1, 2, 3].map((day) => (
                      <Pressable
                        key={day}
                        onPress={() => handleSetDay(stop, day)}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor:
                              stop.dayNumber === day ? colors.tint : colors.surfaceSubtle,
                          },
                        ]}>
                        <Text
                          style={{
                            color: stop.dayNumber === day ? colors.tintText : colors.textMuted,
                            fontSize: 11,
                            fontWeight: '800',
                          }}>
                          D{day}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
    marginBottom: 16,
  },
  progressCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  progressTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  progressPct: {
    fontSize: 14,
    fontWeight: '800',
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 999,
  },
  journeyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    gap: 12,
  },
  journeyHeader: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  journeyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  journeySub: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  livePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  journeyStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  journeyStat: {
    flex: 1,
  },
  journeyStatValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  journeyStatLabel: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  journeyActions: {
    flexDirection: 'row',
    gap: 8,
  },
  journeyBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  journeyBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  journeyBtnSecondary: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  journeyBtnSecondaryText: {
    fontSize: 14,
    fontWeight: '800',
  },
  journeyNote: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  nearbyWrap: {
    marginTop: 4,
  },
  nearbyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 10,
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
  },
  primaryBtn: {
    marginTop: 8,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  errorSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  dayGroup: {
    marginBottom: 12,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  stopCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  stopMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  dayPicker: {
    flexDirection: 'row',
    gap: 4,
  },
  dayChip: {
    width: 28,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
