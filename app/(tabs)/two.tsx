import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/components/useAppTheme';
import { TravelMap } from '@/components/travel/TravelMap';
import { TripCard } from '@/components/travel/TripCard';
import {
  createTrip,
  deleteTrip,
  getTravelMap,
  getTrips,
  updateTripStatus,
  type TravelMapPlace,
  type Trip,
  type TripJourney,
} from '@/lib/api';
import { signIn, signOut, signUp, useSession } from '@/lib/auth-client';
import {
  flexibleWindow,
  TRIP_LENGTHS,
  upcomingMonths,
  type DateMode,
  type TripLength,
  type TripType,
} from '@/lib/trip-dates';

type FilterTab = 'all' | 'planning' | 'booked' | 'completed';

const NEXT_STATUS: Record<Trip['status'], Trip['status']> = {
  planning: 'booked',
  booked: 'completed',
  completed: 'planning',
  cancelled: 'planning',
};

export default function TripsScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const { data: session, isPending: sessionLoading } = useSession();

  const [trips, setTrips] = useState<Trip[]>([]);
  const [mapPlaces, setMapPlaces] = useState<TravelMapPlace[]>([]);
  const [mapJourneys, setMapJourneys] = useState<TripJourney[]>([]);
  const [mapStats, setMapStats] = useState({
    trips: 0,
    mappedPlaces: 0,
    visitedPlaces: 0,
    citiesVisited: 0,
  });
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterTab>('all');

  // Auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // New trip form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [tripType, setTripType] = useState<TripType>('roundtrip');
  const [dateMode, setDateMode] = useState<DateMode>('exact');
  const [flexibleMonth, setFlexibleMonth] = useState(() => upcomingMonths(1)[0].key);
  const [tripLength, setTripLength] = useState<TripLength>('week');
  const [flexDays, setFlexDays] = useState(true);
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchUserTrips = useCallback(async () => {
    if (!session?.user) {
      setTrips([]);
      return;
    }
    try {
      const [tripData, mapData] = await Promise.all([getTrips(), getTravelMap()]);
      setTrips(tripData.trips);
      setMapPlaces(mapData.places);
      setMapJourneys(mapData.journeys ?? []);
      setMapStats(mapData.stats);
    } catch (err: any) {
      console.warn('Error fetching trips:', err?.message);
    }
  }, [session?.user]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!session?.user) {
        setTrips([]);
        setMapPlaces([]);
        setMapJourneys([]);
        setMapStats({
          trips: 0,
          mappedPlaces: 0,
          visitedPlaces: 0,
          citiesVisited: 0,
        });
        return;
      }
      Promise.all([getTrips(), getTravelMap()])
        .then(([tripData, mapData]) => {
          if (!active) return;
          setTrips(tripData.trips);
          setMapPlaces(mapData.places);
          setMapJourneys(mapData.journeys ?? []);
          setMapStats(mapData.stats);
        })
        .catch((err: any) => {
          console.warn('Error fetching trips:', err?.message);
        });
      return () => {
        active = false;
      };
    }, [session?.user]),
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    setLoadingTrips(true);
    await fetchUserTrips();
    setLoadingTrips(false);
    setRefreshing(false);
  };

  const handleAuthSubmit = async () => {
    setAuthError(null);
    if (!authEmail.trim() || !authPassword.trim()) {
      setAuthError('Enter your email and password.');
      return;
    }
    if (authMode === 'signup' && !authName.trim()) {
      setAuthError('Enter your name to create an account.');
      return;
    }

    setAuthBusy(true);
    try {
      const res =
        authMode === 'signup'
          ? await signUp.email({
              name: authName.trim(),
              email: authEmail.trim(),
              password: authPassword,
            })
          : await signIn.email({
              email: authEmail.trim(),
              password: authPassword,
            });

      if (res?.error) {
        setAuthError(res.error.message || 'Authentication failed.');
      } else {
        setAuthPassword('');
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Could not reach auth server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      setTrips([]);
    } catch (err: any) {
      Alert.alert('Sign out failed', err?.message || 'Please try again.');
    }
  };

  const handleCreateTrip = async () => {
    setFormError(null);
    if (!session?.user) {
      setFormError('Sign in above to save trips to your account.');
      return;
    }
    if (!title.trim() || !destination.trim()) {
      setFormError('Trip title and destination are required.');
      return;
    }

    const parsedBudget = budget.trim() ? Number(budget.replace(/[^0-9]/g, '')) : undefined;
    const flexibleDates =
      dateMode === 'flexible' ? flexibleWindow(flexibleMonth, tripLength) : null;
    const nextStart = flexibleDates?.startDate || startDate.trim() || undefined;
    const nextEnd =
      tripType === 'oneway'
        ? undefined
        : flexibleDates?.endDate || endDate.trim() || undefined;
    if (dateMode === 'exact' && tripType === 'roundtrip' && nextStart && nextEnd && nextEnd < nextStart) {
      setFormError('Return date must be on or after the start date.');
      return;
    }
    setSubmitting(true);
    try {
      const { trip: newTrip } = await createTrip({
        title: title.trim(),
        destination: destination.trim(),
        startDate: nextStart,
        endDate: nextEnd,
        tripType,
        dateMode,
        flexibilityDays: dateMode === 'flexible' && flexDays ? 3 : undefined,
        budget: parsedBudget && !Number.isNaN(parsedBudget) ? parsedBudget : undefined,
        notes: notes.trim() || undefined,
      });
      setTrips((prev) => [newTrip, ...prev]);
      setTitle('');
      setDestination('');
      setStartDate('');
      setEndDate('');
      setTripType('roundtrip');
      setDateMode('exact');
      setFlexDays(true);
      setBudget('');
      setNotes('');
      setShowAddForm(false);
      await fetchUserTrips();
    } catch (err: any) {
      setFormError(err?.message || 'Could not save trip.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCycleStatus = async (item: Trip) => {
    const next = NEXT_STATUS[item.status];
    setTrips((prev) =>
      prev.map((t) => (t.id === item.id ? { ...t, status: next } : t)),
    );
    try {
      await updateTripStatus(item.id, next);
      await fetchUserTrips();
    } catch (err: any) {
      setTrips((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, status: item.status } : t)),
      );
      Alert.alert('Update failed', err?.message || 'Could not update trip status.');
    }
  };

  const handleDeleteTrip = (item: Trip) => {
    Alert.alert('Delete trip?', `Remove "${item.title}" from your itineraries?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setTrips((prev) => prev.filter((t) => t.id !== item.id));
          try {
            await deleteTrip(item.id);
            await fetchUserTrips();
          } catch (err: any) {
            await fetchUserTrips();
            Alert.alert('Delete failed', err?.message || 'Could not delete trip.');
          }
        },
      },
    ]);
  };

  const filteredTrips = useMemo(() => {
    if (filter === 'all') return trips;
    return trips.filter((t) => t.status === filter);
  }, [trips, filter]);

  const stats = useMemo(() => {
    const upcoming = trips.filter(
      (t) => t.status === 'planning' || t.status === 'booked',
    ).length;
    const totalBudget = trips.reduce((acc, t) => acc + (t.budget || 0), 0);
    return { total: trips.length, upcoming, totalBudget };
  }, [trips]);

  const initials = useMemo(() => {
    const name = session?.user?.name || 'T';
    return name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }, [session?.user?.name]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 16,
            paddingBottom: Math.max(insets.bottom, 20) + 28,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.tint}
          />
        }>
        {/* Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.eyebrow, { color: colors.tint }]}>ITINERARIES</Text>
            <Text style={[styles.pageTitle, { color: colors.text }]}>My Trips</Text>
          </View>
          {session?.user && (
            <Pressable
              onPress={() => setShowAddForm((v) => !v)}
              style={({ pressed }) => [
                styles.newTripBtn,
                {
                  backgroundColor: showAddForm ? colors.surfaceSubtle : colors.tint,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}>
              <SymbolView
                name={{
                  ios: showAddForm ? 'xmark' : 'plus',
                  android: showAddForm ? 'close' : 'add',
                  web: showAddForm ? 'close' : 'add',
                }}
                size={14}
                tintColor={showAddForm ? colors.text : colors.tintText}
              />
              <Text
                style={[
                  styles.newTripBtnText,
                  { color: showAddForm ? colors.text : colors.tintText },
                ]}>
                {showAddForm ? 'Close' : 'New Trip'}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Account Section */}
        {sessionLoading ? (
          <View
            style={[
              styles.card,
              styles.centeredCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <ActivityIndicator color={colors.tint} />
          </View>
        ) : session?.user ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.profileRow}>
              <View style={[styles.avatarCircle, { backgroundColor: colors.tintSoft }]}>
                <Text style={[styles.avatarInitials, { color: colors.tint }]}>
                  {initials}
                </Text>
              </View>
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.text }]}>
                  {session.user.name}
                </Text>
                <Text style={[styles.profileEmail, { color: colors.textMuted }]}>
                  {session.user.email}
                </Text>
              </View>
              <Pressable
                onPress={handleSignOut}
                style={[styles.signOutBtn, { backgroundColor: colors.surfaceSubtle }]}>
                <Text style={[styles.signOutText, { color: colors.textSecondary }]}>
                  Sign Out
                </Text>
              </Pressable>
            </View>

            <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>{stats.total}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Total Trips</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.tint }]}>
                  {stats.upcoming}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Upcoming</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  ${stats.totalBudget.toLocaleString()}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Budget</Text>
              </View>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <View style={styles.authHeader}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Sync your itineraries
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Sign in with Better Auth to save trips across devices in Neon Postgres.
              </Text>
            </View>

            <View
              style={[
                styles.segmentWrap,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
              ]}>
              {(['signin', 'signup'] as const).map((mode) => (
                <Pressable
                  key={mode}
                  onPress={() => {
                    setAuthMode(mode);
                    setAuthError(null);
                  }}
                  style={[
                    styles.segmentBtn,
                    authMode === mode && { backgroundColor: colors.surface },
                  ]}>
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: authMode === mode ? colors.text : colors.textMuted,
                      },
                    ]}>
                    {mode === 'signin' ? 'Sign In' : 'Create Account'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {authMode === 'signup' && (
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSubtle,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                value={authName}
                onChangeText={setAuthName}
                placeholder="Full name"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="words"
              />
            )}

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={authEmail}
              onChangeText={setAuthEmail}
              placeholder="Email address"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={authPassword}
              onChangeText={setAuthPassword}
              placeholder="Password (min 8 chars)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
            />

            {authError && (
              <Text style={[styles.inlineError, { color: colors.danger }]}>
                {authError}
              </Text>
            )}

            <Pressable
              onPress={handleAuthSubmit}
              disabled={authBusy}
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: colors.tint,
                  opacity: pressed || authBusy ? 0.85 : 1,
                },
              ]}>
              {authBusy ? (
                <ActivityIndicator color={colors.tintText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: colors.tintText }]}>
                  {authMode === 'signin' ? 'Sign In' : 'Create Traveler Account'}
                </Text>
              )}
            </Pressable>
          </View>
        )}

        {/* New Trip Form */}
        {showAddForm && (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.tint },
            ]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Plan New Itinerary
            </Text>

            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRIP TITLE</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Autumn in Kyoto"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>DESTINATION</Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={destination}
              onChangeText={setDestination}
              placeholder="e.g. Kyoto, Japan"
              placeholderTextColor={colors.textMuted}
            />

            <View style={styles.modeRow}>
              {([
                ['roundtrip', 'Round trip'],
                ['oneway', 'One way'],
              ] as const).map(([value, label]) => {
                const active = tripType === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => setTripType(value)}
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: active ? colors.tint : colors.surfaceSubtle,
                        borderColor: active ? colors.tint : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.modeChipText,
                        { color: active ? colors.tintText : colors.textSecondary },
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modeRow}>
              {([
                ['exact', 'Exact dates'],
                ['flexible', 'Flexible'],
              ] as const).map(([value, label]) => {
                const active = dateMode === value;
                return (
                  <Pressable
                    key={value}
                    onPress={() => setDateMode(value)}
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: active ? colors.tintSoft : colors.surfaceSubtle,
                        borderColor: active ? colors.tint : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.modeChipText,
                        { color: active ? colors.tint : colors.textSecondary },
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {dateMode === 'exact' ? (
              <View style={styles.rowInputs}>
                <View style={styles.flexOne}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>START DATE</Text>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="2026-10-15"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                {tripType === 'roundtrip' ? (
                  <View style={styles.flexOne}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>RETURN DATE</Text>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceSubtle,
                          borderColor: colors.border,
                          color: colors.text,
                        },
                      ]}
                      value={endDate}
                      onChangeText={setEndDate}
                      placeholder="2026-10-22"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                ) : null}
              </View>
            ) : (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRAVEL MONTH</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterRow}>
                  {upcomingMonths().map((month) => {
                    const active = flexibleMonth === month.key;
                    return (
                      <Pressable
                        key={month.key}
                        onPress={() => setFlexibleMonth(month.key)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? colors.tint : colors.surfaceSubtle,
                            borderColor: active ? colors.tint : colors.border,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.filterChipText,
                            { color: active ? colors.tintText : colors.textSecondary },
                          ]}>
                          {month.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRIP LENGTH</Text>
                <View style={styles.modeRow}>
                  {TRIP_LENGTHS.map((length) => {
                    const active = tripLength === length.key;
                    return (
                      <Pressable
                        key={length.key}
                        onPress={() => setTripLength(length.key)}
                        style={[
                          styles.modeChip,
                          {
                            backgroundColor: active ? colors.tintSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.tint : colors.border,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.modeChipText,
                            { color: active ? colors.tint : colors.textSecondary },
                          ]}>
                          {length.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable
                  onPress={() => setFlexDays((value) => !value)}
                  style={[
                    styles.flexToggle,
                    {
                      backgroundColor: flexDays ? colors.tintSoft : colors.surfaceSubtle,
                      borderColor: flexDays ? colors.tint : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: flexDays ? colors.tint : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}>
                    {flexDays ? 'Dates can move ± 3 days' : 'Use these dates as shown'}
                  </Text>
                </Pressable>
              </>
            )}

            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
              BUDGET (USD · OPTIONAL)
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={budget}
              onChangeText={setBudget}
              placeholder="2500"
              placeholderTextColor={colors.textMuted}
              keyboardType="numeric"
            />

            <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
              NOTES (OPTIONAL)
            </Text>
            <TextInput
              style={[
                styles.input,
                styles.notesInput,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              value={notes}
              onChangeText={setNotes}
              placeholder="Hotel ideas, flight numbers, must-visit cafes..."
              placeholderTextColor={colors.textMuted}
              multiline
            />

            {formError && (
              <Text style={[styles.inlineError, { color: colors.danger }]}>
                {formError}
              </Text>
            )}

            <Pressable
              onPress={handleCreateTrip}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: colors.tint,
                  opacity: pressed || submitting ? 0.85 : 1,
                },
              ]}>
              {submitting ? (
                <ActivityIndicator color={colors.tintText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: colors.tintText }]}>
                  Save Itinerary
                </Text>
              )}
            </Pressable>
          </View>
        )}

        {session?.user && (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Where you have been</Text>
            <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
              Green pins are landmarks you visited. Coral pins are still planned. Teal lines are journeys you recorded.
            </Text>
            <View style={styles.mapStatsRow}>
              <View style={styles.mapStat}>
                <Text style={[styles.statValue, { color: colors.success }]}>
                  {mapStats.visitedPlaces}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Visited</Text>
              </View>
              <View style={styles.mapStat}>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {mapStats.citiesVisited}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Cities</Text>
              </View>
              <View style={styles.mapStat}>
                <Text style={[styles.statValue, { color: colors.tint }]}>
                  {mapStats.mappedPlaces}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>On map</Text>
              </View>
            </View>
            <TravelMap
              points={mapPlaces.map((place) => ({
                id: place.id,
                title: place.title,
                latitude: place.latitude,
                longitude: place.longitude,
                visited: place.visited,
                subtitle: place.tripTitle,
              }))}
              paths={mapJourneys.map((journey) => journey.points)}
              height={250}
              onPressPoint={(point) => {
                const match = mapPlaces.find((place) => place.id === point.id);
                if (match?.activityId) {
                  router.push(`/activity/${encodeURIComponent(match.activityId)}` as Href);
                  return;
                }
                if (match?.tripId) {
                  router.push(`/trip/${encodeURIComponent(match.tripId)}` as Href);
                }
              }}
            />
          </View>
        )}

        {/* Trips List Section */}
        {session?.user && (
          <View style={styles.listSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}>
              {(['all', 'planning', 'booked', 'completed'] as FilterTab[]).map((tab) => {
                const active = filter === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => setFilter(tab)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.tint : colors.surface,
                        borderColor: active ? colors.tint : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: active ? colors.tintText : colors.textSecondary },
                      ]}>
                      {tab.charAt(0).toUpperCase() + tab.slice(1)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {loadingTrips ? (
              <ActivityIndicator style={{ marginTop: 28 }} color={colors.tint} />
            ) : filteredTrips.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.tintSoft }]}>
                  <SymbolView
                    name={{ ios: 'suitcase', android: 'luggage', web: 'luggage' }}
                    size={26}
                    tintColor={colors.tint}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {filter === 'all' ? 'No itineraries yet' : `No ${filter} trips`}
                </Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  Create a trip here or save a flight directly from the Explore tab.
                </Text>
                <View style={styles.emptyActions}>
                  <Pressable
                    onPress={() => setShowAddForm(true)}
                    style={[styles.emptyPrimaryBtn, { backgroundColor: colors.tint }]}>
                    <Text style={[styles.emptyPrimaryText, { color: colors.tintText }]}>
                      Plan a Trip
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => router.push('/(tabs)')}
                    style={[styles.emptyGhostBtn, { backgroundColor: colors.surfaceSubtle }]}>
                    <Text style={[styles.emptyGhostText, { color: colors.text }]}>
                      Explore Flights
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              filteredTrips.map((tripItem) => (
                <TripCard
                  key={tripItem.id}
                  trip={tripItem}
                  onCycleStatus={handleCycleStatus}
                  onDelete={handleDeleteTrip}
                  onOpenTrip={(trip) =>
                    router.push(`/trip/${encodeURIComponent(trip.id)}` as Href)
                  }
                  onOpenActivity={(act) =>
                    router.push(`/activity/${encodeURIComponent(act.id)}` as Href)
                  }
                />
              ))
            )}
          </View>
        )}
      </ScrollView>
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
  content: {
    paddingHorizontal: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  newTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  newTripBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    marginBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  centeredCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 30,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 17,
    fontWeight: '800',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 16,
    fontWeight: '700',
  },
  profileEmail: {
    fontSize: 12,
    marginTop: 2,
  },
  signOutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
  authHeader: {
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 19,
  },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginBottom: 5,
    marginTop: 4,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 10,
  },
  notesInput: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  modeChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  flexToggle: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  flexOne: {
    flex: 1,
  },
  inlineError: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  primaryBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  listSection: {
    marginTop: 2,
  },
  mapStatsRow: {
    flexDirection: 'row',
    marginBottom: 14,
    marginTop: 4,
  },
  mapStat: {
    flex: 1,
  },
  filterRow: {
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 26,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 260,
    marginBottom: 18,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
  },
  emptyPrimaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyPrimaryText: {
    fontSize: 13,
    fontWeight: '800',
  },
  emptyGhostBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyGhostText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
