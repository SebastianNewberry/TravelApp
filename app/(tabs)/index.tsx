import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, router, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/components/useAppTheme';
import { ActivityCard } from '@/components/travel/ActivityCard';
import { DestinationCard } from '@/components/travel/DestinationCard';
import { FlightTicketCard } from '@/components/travel/FlightTicketCard';
import {
  AIRPORT_LABELS,
  FEATURED_DESTINATIONS,
  type FeaturedDestination,
} from '@/constants/Destinations';
import {
  API_BASE_URL,
  checkBackendHealth,
  createTrip,
  getActivities,
  searchFlights,
  type FlightOption,
  type TravelActivity,
} from '@/lib/api';
import { useSession } from '@/lib/auth-client';
import {
  addDaysIso,
  flexibleWindow,
  TRIP_LENGTHS,
  upcomingMonths,
  type DateMode,
  type TripLength,
  type TripType,
} from '@/lib/trip-dates';

function addDaysFormatted(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

const DATE_PRESETS = [
  { label: 'Next week', days: 7 },
  { label: 'In 2 weeks', days: 14 },
  { label: 'Next month', days: 30 },
];

const ACTIVITY_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'event', label: 'Events' },
  { key: 'activity', label: 'Activities' },
  { key: 'food', label: 'Food' },
  { key: 'landmark', label: 'Landmarks' },
  { key: 'day-trip', label: 'Day Trips' },
] as const;

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { data: session } = useSession();

  const [origin, setOrigin] = useState('JFK');
  const [destination, setDestination] = useState('CDG');
  const [departureDate, setDepartureDate] = useState(() => addDaysFormatted(14));
  const [returnDate, setReturnDate] = useState(() => addDaysFormatted(21));
  const [tripType, setTripType] = useState<TripType>('roundtrip');
  const [dateMode, setDateMode] = useState<DateMode>('exact');
  const [flexibleMonth, setFlexibleMonth] = useState(() => upcomingMonths(1)[0].key);
  const [tripLength, setTripLength] = useState<TripLength>('week');
  const [flexDays, setFlexDays] = useState(true);
  const [passengers, setPassengers] = useState(1);

  const [flights, setFlights] = useState<FlightOption[]>([]);
  const [returnFlights, setReturnFlights] = useState<FlightOption[]>([]);
  const [resultsCaption, setResultsCaption] = useState('');
  const [sortBy, setSortBy] = useState<'price' | 'stops'>('price');
  const [loadingFlights, setLoadingFlights] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedFlightIds, setSavedFlightIds] = useState<Record<string, boolean>>({});
  const [selectedDest, setSelectedDest] = useState<FeaturedDestination>(
    FEATURED_DESTINATIONS[0],
  );
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [activities, setActivities] = useState<TravelActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);
  const [activityCategory, setActivityCategory] = useState<string>('all');
  const [filterBySelectedCity, setFilterBySelectedCity] = useState(false);

  useEffect(() => {
    let active = true;
    checkBackendHealth().then((res) => {
      if (active) setApiOnline(res.ok);
    });
    getActivities()
      .then((res) => {
        if (active) {
          setActivities(res.activities);
          setLoadingActivities(false);
        }
      })
      .catch(() => {
        if (active) setLoadingActivities(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleActivities = useMemo(() => {
    return activities.filter((item) => {
      if (activityCategory !== 'all' && item.category !== activityCategory) {
        return false;
      }
      if (
        filterBySelectedCity &&
        !item.destination.toLowerCase().includes(selectedDest.city.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [activities, activityCategory, filterBySelectedCity, selectedDest.city]);

  const sortedFlights = useMemo(() => {
    const copy = [...flights];
    if (sortBy === 'price') {
      copy.sort((a, b) => a.price - b.price);
    } else {
      copy.sort((a, b) => {
        const aNonstop = a.stops.toLowerCase().includes('nonstop') ? 0 : 1;
        const bNonstop = b.stops.toLowerCase().includes('nonstop') ? 0 : 1;
        return aNonstop - bNonstop || a.price - b.price;
      });
    }
    return copy;
  }, [flights, sortBy]);

  const lowestPrice = useMemo(() => {
    if (flights.length === 0) return null;
    return Math.min(...flights.map((f) => f.price));
  }, [flights]);

  const handleSwapAirports = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  const handleSelectDestination = (dest: FeaturedDestination) => {
    setSelectedDest(dest);
    setDestination(dest.code);
  };

  const resolvedDates = useMemo(() => {
    if (dateMode === 'flexible') {
      const window = flexibleWindow(flexibleMonth, tripLength);
      return {
        departureDate: window.startDate,
        returnDate: tripType === 'roundtrip' ? window.endDate : undefined,
      };
    }
    return {
      departureDate: departureDate.trim(),
      returnDate: tripType === 'roundtrip' ? returnDate.trim() : undefined,
    };
  }, [dateMode, departureDate, flexibleMonth, returnDate, tripLength, tripType]);

  const handleFlightSearch = async () => {
    const cleanOrigin = origin.trim().toUpperCase();
    const cleanDest = destination.trim().toUpperCase();
    const cleanDate = resolvedDates.departureDate;
    const cleanReturn = resolvedDates.returnDate;
    if (!cleanOrigin || !cleanDest || !cleanDate) {
      setErrorMessage('Enter an origin, destination, and departure date.');
      return;
    }
    if (tripType === 'roundtrip' && !cleanReturn) {
      setErrorMessage('Add a return date, or switch to one way.');
      return;
    }
    if (tripType === 'roundtrip' && cleanReturn && cleanReturn < cleanDate) {
      setErrorMessage('Return date must be on or after the departure date.');
      return;
    }

    setLoadingFlights(true);
    setErrorMessage(null);
    try {
      const data = await searchFlights({
        origin: cleanOrigin,
        destination: cleanDest,
        departureDate: cleanDate,
        returnDate: cleanReturn,
        passengers,
        tripType,
        dateMode,
        flexibilityDays: dateMode === 'flexible' && flexDays ? 3 : undefined,
      });
      setFlights(data.flights);
      setReturnFlights(data.returnFlights ?? []);
      setResultsCaption(
        dateMode === 'flexible'
          ? `${data.flights.length} outbound flights · Flexible ${cleanDate}${
              cleanReturn ? ` → ${cleanReturn}` : ''
            }${flexDays ? ' · ±3 days' : ''}`
          : `${data.flights.length} outbound flights · ${cleanDate}${
              cleanReturn ? ` → ${cleanReturn}` : ' · One way'
            }`,
      );
      setApiOnline(true);
    } catch (err: any) {
      setApiOnline(false);
      setErrorMessage(err?.message || `Could not reach ${API_BASE_URL}`);
    } finally {
      setLoadingFlights(false);
    }
  };

  const handleSaveFlightAsTrip = async (flight: FlightOption) => {
    if (!session?.user) {
      Alert.alert(
        'Sign in to save trips',
        'Sign in on the My Trips tab to sync saved flights and itineraries to your account.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Go to My Trips', onPress: () => router.push('/(tabs)/two') },
        ],
      );
      return;
    }

    try {
      const city = AIRPORT_LABELS[flight.destination] || flight.destination;
      const start = resolvedDates.departureDate;
      const end = resolvedDates.returnDate;
      const dateNote =
        dateMode === 'flexible'
          ? `Flexible dates${flexDays ? ' · ±3 days' : ''}`
          : tripType === 'roundtrip'
            ? `Round trip ${start} → ${end}`
            : `One way ${start}`;
      await createTrip({
        title: `${flight.origin} → ${city} Trip`,
        destination: `${city} (${flight.destination})`,
        startDate: start,
        endDate: end,
        tripType,
        dateMode,
        flexibilityDays: dateMode === 'flexible' && flexDays ? 3 : undefined,
        budget: flight.price * flight.passengers,
        notes: `${flight.airline} ${flight.flightNumber} · ${flight.duration} (${flight.stops}) · $${flight.price}/traveler · ${dateNote}`,
      });
      setSavedFlightIds((prev) => ({ ...prev, [flight.id]: true }));
    } catch (err: any) {
      Alert.alert('Could not save trip', err?.message || 'Please try again.');
    }
  };

  const handleAskConciergeAboutDest = () => {
    router.push({
      pathname: './concierge',
      params: {
        destination: selectedDest.city,
        prompt: selectedDest.conciergePrompt,
      },
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style="light" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {/* Atmospheric Editorial Hero */}
        <LinearGradient
          colors={colors.heroGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <View style={styles.heroOrb} pointerEvents="none" />

          <View style={styles.heroTopBar}>
            <View style={styles.brandBadge}>
              <Image
                source={require('../../assets/images/logo.png')}
                style={styles.brandLogo}
              />
              <Text style={styles.brandText}>WANDER</Text>
            </View>

            <Link href="/modal" asChild>
              <Pressable
                style={({ pressed }) => [
                  styles.statusChip,
                  pressed && { opacity: 0.75 },
                ]}>
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor:
                        apiOnline === true
                          ? '#34D399'
                          : apiOnline === false
                            ? '#F87171'
                            : '#FBBF24',
                    },
                  ]}
                />
                <Text style={styles.statusChipText}>
                  {apiOnline === true
                    ? 'API Live'
                    : apiOnline === false
                      ? 'API Offline'
                      : 'Checking…'}
                </Text>
                <SymbolView
                  name={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }}
                  size={13}
                  tintColor="rgba(255,255,255,0.85)"
                />
              </Pressable>
            </Link>
          </View>

          <Text style={styles.heroTitle}>Where to next?</Text>
          <Text style={styles.heroSubtitle}>
            Compare fares, discover destinations, and build itineraries with your AI concierge.
          </Text>
        </LinearGradient>

        {/* Floating Flight Search Card */}
        <View style={styles.mainPadding}>
          <View
            style={[
              styles.searchCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}>
            {/* Route Inputs + Swap */}
            <View style={styles.routeInputRow}>
              <View
                style={[
                  styles.airportBox,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>FROM</Text>
                <TextInput
                  style={[styles.airportInput, { color: colors.text }]}
                  value={origin}
                  onChangeText={(v) => setOrigin(v.toUpperCase())}
                  placeholder="JFK"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  maxLength={4}
                />
                <Text style={[styles.airportHint, { color: colors.textSecondary }]} numberOfLines={1}>
                  {AIRPORT_LABELS[origin.toUpperCase()] || 'Departure'}
                </Text>
              </View>

              <Pressable
                onPress={handleSwapAirports}
                accessibilityLabel="Swap origin and destination"
                style={({ pressed }) => [
                  styles.swapButton,
                  {
                    backgroundColor: colors.tint,
                    borderColor: colors.surface,
                    transform: [{ scale: pressed ? 0.92 : 1 }],
                  },
                ]}>
                <SymbolView
                  name={{
                    ios: 'arrow.left.arrow.right',
                    android: 'swap_horiz',
                    web: 'swap_horiz',
                  }}
                  size={16}
                  tintColor={colors.tintText}
                />
              </Pressable>

              <View
                style={[
                  styles.airportBox,
                  { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                ]}>
                <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TO</Text>
                <TextInput
                  style={[styles.airportInput, { color: colors.text }]}
                  value={destination}
                  onChangeText={(v) => setDestination(v.toUpperCase())}
                  placeholder="CDG"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  maxLength={4}
                />
                <Text style={[styles.airportHint, { color: colors.textSecondary }]} numberOfLines={1}>
                  {AIRPORT_LABELS[destination.toUpperCase()] || 'Arrival'}
                </Text>
              </View>
            </View>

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
              <>
                <View style={styles.secondaryRow}>
                  <View
                    style={[
                      styles.dateBox,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>DEPARTURE</Text>
                    <TextInput
                      style={[styles.dateInput, { color: colors.text }]}
                      value={departureDate}
                      onChangeText={(value) => {
                        setDepartureDate(value);
                        if (tripType === 'roundtrip' && returnDate < value) {
                          setReturnDate(addDaysIso(value, 7));
                        }
                      }}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>

                  {tripType === 'roundtrip' ? (
                    <View
                      style={[
                        styles.dateBox,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}>
                      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>RETURN</Text>
                      <TextInput
                        style={[styles.dateInput, { color: colors.text }]}
                        value={returnDate}
                        onChangeText={setReturnDate}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={colors.textMuted}
                      />
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.stepperBox,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}>
                      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRAVELERS</Text>
                      <View style={styles.stepperRow}>
                        <Pressable
                          onPress={() => setPassengers((p) => Math.max(1, p - 1))}
                          style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.stepBtnText, { color: colors.text }]}>−</Text>
                        </Pressable>
                        <Text style={[styles.stepValue, { color: colors.text }]}>{passengers}</Text>
                        <Pressable
                          onPress={() => setPassengers((p) => Math.min(9, p + 1))}
                          style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.stepBtnText, { color: colors.text }]}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>

                {tripType === 'roundtrip' ? (
                  <View style={styles.secondaryRow}>
                    <View
                      style={[
                        styles.stepperBox,
                        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                      ]}>
                      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRAVELERS</Text>
                      <View style={styles.stepperRow}>
                        <Pressable
                          onPress={() => setPassengers((p) => Math.max(1, p - 1))}
                          style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.stepBtnText, { color: colors.text }]}>−</Text>
                        </Pressable>
                        <Text style={[styles.stepValue, { color: colors.text }]}>{passengers}</Text>
                        <Pressable
                          onPress={() => setPassengers((p) => Math.min(9, p + 1))}
                          style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                          <Text style={[styles.stepBtnText, { color: colors.text }]}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                ) : null}

                <View style={styles.datePresetRow}>
                  {DATE_PRESETS.map((preset) => {
                    const value = addDaysFormatted(preset.days);
                    const active = departureDate === value;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() => {
                          setDepartureDate(value);
                          if (tripType === 'roundtrip') {
                            setReturnDate(addDaysIso(value, 7));
                          }
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? colors.tintSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.tint : 'transparent',
                          },
                        ]}>
                        <Text
                          style={[
                            styles.presetText,
                            { color: active ? colors.tint : colors.textSecondary },
                          ]}>
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : (
              <>
                <Text style={[styles.fieldLabel, { color: colors.textMuted, marginBottom: 8 }]}>
                  TRAVEL MONTH
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.datePresetRow}>
                  {upcomingMonths().map((month) => {
                    const active = flexibleMonth === month.key;
                    return (
                      <Pressable
                        key={month.key}
                        onPress={() => setFlexibleMonth(month.key)}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? colors.tintSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.tint : 'transparent',
                          },
                        ]}>
                        <Text
                          style={[
                            styles.presetText,
                            { color: active ? colors.tint : colors.textSecondary },
                          ]}>
                          {month.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.fieldLabel, { color: colors.textMuted, marginBottom: 8 }]}>
                  TRIP LENGTH
                </Text>
                <View style={styles.datePresetRow}>
                  {TRIP_LENGTHS.map((length) => {
                    const active = tripLength === length.key;
                    return (
                      <Pressable
                        key={length.key}
                        onPress={() => setTripLength(length.key)}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active ? colors.tintSoft : colors.surfaceSubtle,
                            borderColor: active ? colors.tint : 'transparent',
                          },
                        ]}>
                        <Text
                          style={[
                            styles.presetText,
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
                  <Text style={[styles.flexToggleText, { color: flexDays ? colors.tint : colors.textSecondary }]}>
                    {flexDays ? 'Dates can move ± 3 days' : 'Use these dates as shown'}
                  </Text>
                </Pressable>

                <View style={styles.secondaryRow}>
                  <View
                    style={[
                      styles.stepperBox,
                      { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                    ]}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>TRAVELERS</Text>
                    <View style={styles.stepperRow}>
                      <Pressable
                        onPress={() => setPassengers((p) => Math.max(1, p - 1))}
                        style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.stepBtnText, { color: colors.text }]}>−</Text>
                      </Pressable>
                      <Text style={[styles.stepValue, { color: colors.text }]}>{passengers}</Text>
                      <Pressable
                        onPress={() => setPassengers((p) => Math.min(9, p + 1))}
                        style={[styles.stepBtn, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.stepBtnText, { color: colors.text }]}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              </>
            )}

            {/* Primary Search CTA */}
            <Pressable
              onPress={handleFlightSearch}
              disabled={loadingFlights}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: colors.tint,
                  opacity: pressed || loadingFlights ? 0.85 : 1,
                },
              ]}>
              {loadingFlights ? (
                <ActivityIndicator color={colors.tintText} />
              ) : (
                <>
                  <SymbolView
                    name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                    size={17}
                    tintColor={colors.tintText}
                  />
                  <Text style={[styles.primaryButtonText, { color: colors.tintText }]}>
                    Search Flights
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          {/* Error Feedback */}
          {errorMessage && (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
              ]}>
              <View style={styles.errorTextWrap}>
                <Text style={[styles.errorTitle, { color: colors.danger }]}>
                  Couldn&apos;t reach travel API
                </Text>
                <Text style={[styles.errorBody, { color: colors.textSecondary }]}>
                  {errorMessage}
                </Text>
              </View>
              <Link href="/modal" asChild>
                <Pressable
                  style={[styles.errorAction, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.errorActionText, { color: colors.danger }]}>
                    Inspect
                  </Text>
                </Pressable>
              </Link>
            </View>
          )}

          {/* Flight Results */}
          {sortedFlights.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <View>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {origin.toUpperCase()} → {destination.toUpperCase()}
                  </Text>
                  <Text style={[styles.sectionCaption, { color: colors.textMuted }]}>
                    {resultsCaption}
                  </Text>
                </View>

                <View
                  style={[
                    styles.sortToggle,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}>
                  {(['price', 'stops'] as const).map((mode) => (
                    <Pressable
                      key={mode}
                      onPress={() => setSortBy(mode)}
                      style={[
                        styles.sortBtn,
                        sortBy === mode && { backgroundColor: colors.surface },
                      ]}>
                      <Text
                        style={[
                          styles.sortText,
                          {
                            color:
                              sortBy === mode ? colors.text : colors.textMuted,
                          },
                        ]}>
                        {mode === 'price' ? 'Cheapest' : 'Nonstop'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {sortedFlights.map((flight) => (
                <FlightTicketCard
                  key={flight.id}
                  flight={flight}
                  isBestDeal={lowestPrice !== null && flight.price === lowestPrice}
                  saved={Boolean(savedFlightIds[flight.id])}
                  onSaveTrip={handleSaveFlightAsTrip}
                />
              ))}

              {tripType === 'roundtrip' && returnFlights.length > 0 ? (
                <View style={{ marginTop: 8 }}>
                  <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 10 }]}>
                    Return flights
                  </Text>
                  {returnFlights.map((flight) => (
                    <FlightTicketCard
                      key={flight.id}
                      flight={flight}
                      saved={Boolean(savedFlightIds[flight.id])}
                      onSaveTrip={handleSaveFlightAsTrip}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Featured Destinations Carousel */}
        <View style={styles.carouselSection}>
          <View style={[styles.sectionHeaderRow, styles.mainPadding]}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Curated Escapes
              </Text>
              <Text style={[styles.sectionCaption, { color: colors.textMuted }]}>
                Tap a destination to pre-fill your route
              </Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselList}>
            {FEATURED_DESTINATIONS.map((dest) => (
              <DestinationCard
                key={dest.id}
                destination={dest}
                selected={destination.toUpperCase() === dest.code}
                onPress={handleSelectDestination}
              />
            ))}
          </ScrollView>
        </View>

        {/* AI Concierge Spotlight Banner */}
        <View style={styles.mainPadding}>
          <Pressable
            onPress={handleAskConciergeAboutDest}
            style={({ pressed }) => [
              styles.conciergeBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.9 : 1,
              },
            ]}>
            <View style={[styles.conciergeIconWrap, { backgroundColor: colors.accentSoft }]}>
              <SymbolView
                name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
                size={20}
                tintColor={colors.accent}
              />
            </View>
            <View style={styles.conciergeCopy}>
              <Text style={[styles.conciergeTitle, { color: colors.text }]}>
                Plan {selectedDest.city} with AI Concierge
              </Text>
              <Text style={[styles.conciergeSubtitle, { color: colors.textSecondary }]}>
                Get a tailored day-by-day itinerary, dining picks, and clickable event cards.
              </Text>
            </View>
            <SymbolView
              name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              size={16}
              tintColor={colors.textMuted}
            />
          </Pressable>

          {/* Postgres-backed Events & Experiences Feed */}
          <View style={styles.experiencesSection}>
            <View style={styles.sectionHeaderRow}>
              <View>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Events &amp; Experiences
                </Text>
                <Text style={[styles.sectionCaption, { color: colors.textMuted }]}>
                  Tap any card for photos, live web info &amp; trip saving
                </Text>
              </View>
              <Pressable
                onPress={() => setFilterBySelectedCity((v) => !v)}
                style={[
                  styles.cityFilterPill,
                  {
                    backgroundColor: filterBySelectedCity
                      ? colors.tintSoft
                      : colors.surfaceSubtle,
                    borderColor: filterBySelectedCity ? colors.tint : colors.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.cityFilterText,
                    {
                      color: filterBySelectedCity ? colors.tint : colors.textSecondary,
                    },
                  ]}>
                  {filterBySelectedCity ? `${selectedDest.city} only` : 'All Cities'}
                </Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryFilterRow}>
              {ACTIVITY_FILTERS.map((f) => {
                const active = activityCategory === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setActivityCategory(f.key)}
                    style={[
                      styles.categoryChip,
                      {
                        backgroundColor: active ? colors.tint : colors.surface,
                        borderColor: active ? colors.tint : colors.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.categoryChipText,
                        { color: active ? colors.tintText : colors.textSecondary },
                      ]}>
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {loadingActivities ? (
              <ActivityIndicator style={{ marginVertical: 24 }} color={colors.tint} />
            ) : visibleActivities.length === 0 ? (
              <View
                style={[
                  styles.emptyActivitiesCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}>
                <Text style={[styles.emptyActivitiesTitle, { color: colors.text }]}>
                  No matching experiences yet
                </Text>
                <Text style={[styles.emptyActivitiesSub, { color: colors.textSecondary }]}>
                  Ask the AI Concierge for recommendations in {selectedDest.city} — every spot it suggests automatically saves here!
                </Text>
              </View>
            ) : (
              visibleActivities.map((item) => (
                <ActivityCard
                  key={item.id}
                  activity={item}
                  variant="featured"
                  onPress={(act) =>
                    router.push(`/activity/${encodeURIComponent(act.id)}` as Href)
                  }
                />
              ))
            )}
          </View>
        </View>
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
  scrollContent: {
    flexGrow: 1,
  },
  hero: {
    paddingHorizontal: 20,
    paddingBottom: 62,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: 'hidden',
  },
  heroOrb: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(255,255,255,0.07)',
    top: -70,
    right: -60,
  },
  heroTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLogo: {
    width: 34,
    height: 34,
  },
  brandText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 2.2,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusChipText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    maxWidth: 330,
  },
  mainPadding: {
    paddingHorizontal: 20,
  },
  searchCard: {
    marginTop: -38,
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 22,
    elevation: 8,
  },
  routeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  airportBox: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginBottom: 2,
  },
  airportInput: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingVertical: 0,
  },
  airportHint: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  swapButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: -18,
    zIndex: 2,
    borderWidth: 3,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  dateBox: {
    flex: 1.35,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dateInput: {
    fontSize: 15,
    fontWeight: '700',
    paddingVertical: 2,
  },
  stepperBox: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  stepValue: {
    fontSize: 16,
    fontWeight: '800',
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
  datePresetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  flexToggle: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  flexToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 15,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  errorCard: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  errorTextWrap: {
    flex: 1,
  },
  errorTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  errorBody: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  errorAction: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  errorActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionBlock: {
    marginTop: 26,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  sectionCaption: {
    fontSize: 13,
    marginTop: 2,
  },
  sortToggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  sortBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  sortText: {
    fontSize: 12,
    fontWeight: '700',
  },
  carouselSection: {
    marginTop: 28,
  },
  carouselList: {
    paddingLeft: 20,
    paddingRight: 6,
    paddingVertical: 4,
  },
  conciergeBanner: {
    marginTop: 24,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  conciergeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  conciergeCopy: {
    flex: 1,
  },
  conciergeTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  conciergeSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  experiencesSection: {
    marginTop: 28,
  },
  cityFilterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  cityFilterText: {
    fontSize: 11,
    fontWeight: '700',
  },
  categoryFilterRow: {
    gap: 8,
    marginBottom: 14,
  },
  categoryChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyActivitiesCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  emptyActivitiesTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptyActivitiesSub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
});
