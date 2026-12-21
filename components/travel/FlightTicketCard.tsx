import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/components/useAppTheme';
import { AIRPORT_LABELS } from '@/constants/Destinations';
import type { FlightOption } from '@/lib/api';

interface FlightTicketCardProps {
  flight: FlightOption;
  isBestDeal?: boolean;
  saved?: boolean;
  onSaveTrip?: (flight: FlightOption) => void;
}

function formatIsoTime(iso: string): string {
  const match = iso.match(/T(\d{2}):(\d{2})/);
  if (!match) return '--:--';
  const hours = Number(match[1]);
  const minutes = match[2];
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${minutes} ${suffix}`;
}

export function FlightTicketCard({
  flight,
  isBestDeal,
  saved,
  onSaveTrip,
}: FlightTicketCardProps) {
  const { colors } = useAppTheme();
  const isNonstop = flight.stops.toLowerCase().includes('nonstop');

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: isBestDeal ? colors.tint : colors.border,
        },
      ]}>
      {/* Top Row: Airline & Price */}
      <View style={styles.topRow}>
        <View style={styles.airlineWrap}>
          <View style={[styles.airlineBadge, { backgroundColor: colors.tintSoft }]}>
            <Text style={[styles.airlineCode, { color: colors.tint }]}>
              {flight.airlineCode}
            </Text>
          </View>
          <View>
            <Text style={[styles.airlineName, { color: colors.text }]}>
              {flight.airline}
            </Text>
            <Text style={[styles.flightNum, { color: colors.textMuted }]}>
              {flight.flightNumber} · {flight.passengers}{' '}
              {flight.passengers === 1 ? 'traveler' : 'travelers'}
            </Text>
          </View>
        </View>

        <View style={styles.priceWrap}>
          {isBestDeal && (
            <View style={[styles.bestBadge, { backgroundColor: colors.successSoft }]}>
              <Text style={[styles.bestBadgeText, { color: colors.success }]}>
                BEST VALUE
              </Text>
            </View>
          )}
          <Text style={[styles.price, { color: colors.text }]}>
            ${flight.price}
          </Text>
        </View>
      </View>

      {/* Boarding-pass Route Timeline */}
      <View style={styles.routeRow}>
        <View style={styles.endpoint}>
          <Text style={[styles.time, { color: colors.text }]}>
            {formatIsoTime(flight.departureTime)}
          </Text>
          <Text style={[styles.airportCode, { color: colors.tint }]}>
            {flight.origin}
          </Text>
          <Text style={[styles.cityName, { color: colors.textMuted }]} numberOfLines={1}>
            {AIRPORT_LABELS[flight.origin] || 'Origin'}
          </Text>
        </View>

        <View style={styles.timelineCenter}>
          <Text style={[styles.duration, { color: colors.textSecondary }]}>
            {flight.duration}
          </Text>
          <View style={styles.trackRow}>
            <View style={[styles.trackDot, { borderColor: colors.tint }]} />
            <View style={[styles.trackLine, { backgroundColor: colors.borderStrong }]} />
            <SymbolView
              name={{ ios: 'airplane', android: 'flight', web: 'flight' }}
              size={15}
              tintColor={colors.tint}
            />
            <View style={[styles.trackLine, { backgroundColor: colors.borderStrong }]} />
            <View style={[styles.trackDotFilled, { backgroundColor: colors.tint }]} />
          </View>
          <View
            style={[
              styles.stopsPill,
              {
                backgroundColor: isNonstop ? colors.successSoft : colors.surfaceSubtle,
              },
            ]}>
            <Text
              style={[
                styles.stopsText,
                { color: isNonstop ? colors.success : colors.textSecondary },
              ]}>
              {flight.stops}
            </Text>
          </View>
        </View>

        <View style={[styles.endpoint, styles.endpointRight]}>
          <Text style={[styles.time, { color: colors.text }]}>
            {formatIsoTime(flight.arrivalTime)}
          </Text>
          <Text style={[styles.airportCode, { color: colors.tint }]}>
            {flight.destination}
          </Text>
          <Text style={[styles.cityName, { color: colors.textMuted }]} numberOfLines={1}>
            {AIRPORT_LABELS[flight.destination] || 'Destination'}
          </Text>
        </View>
      </View>

      {/* Perforated Divider */}
      <View style={styles.dividerWrap}>
        <View
          style={[
            styles.notchLeft,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        />
        <View style={[styles.dashedLine, { borderColor: colors.border }]} />
        <View
          style={[
            styles.notchRight,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        />
      </View>

      {/* Footer Actions */}
      <View style={styles.footerRow}>
        <Text style={[styles.fareNote, { color: colors.textMuted }]}>
          Carry-on included · Free 24h hold
        </Text>
        {onSaveTrip && (
          <Pressable
            onPress={() => onSaveTrip(flight)}
            disabled={saved}
            style={({ pressed }) => [
              styles.saveBtn,
              {
                backgroundColor: saved ? colors.successSoft : colors.tintSoft,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <SymbolView
              name={{
                ios: saved ? 'checkmark.circle.fill' : 'bookmark',
                android: saved ? 'check_circle' : 'bookmark_border',
                web: saved ? 'check_circle' : 'bookmark_border',
              }}
              size={14}
              tintColor={saved ? colors.success : colors.tint}
            />
            <Text
              style={[
                styles.saveBtnText,
                { color: saved ? colors.success : colors.tint },
              ]}>
              {saved ? 'Saved' : 'Save Trip'}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    paddingTop: 16,
    paddingBottom: 14,
    paddingHorizontal: 16,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  airlineWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  airlineBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  airlineCode: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  airlineName: {
    fontSize: 15,
    fontWeight: '700',
  },
  flightNum: {
    fontSize: 12,
    marginTop: 1,
  },
  priceWrap: {
    alignItems: 'flex-end',
    gap: 3,
  },
  bestBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  bestBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  price: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  endpoint: {
    width: 82,
  },
  endpointRight: {
    alignItems: 'flex-end',
  },
  time: {
    fontSize: 15,
    fontWeight: '700',
  },
  airportCode: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  cityName: {
    fontSize: 11,
    marginTop: 1,
  },
  timelineCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
    gap: 5,
  },
  duration: {
    fontSize: 11,
    fontWeight: '600',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 4,
  },
  trackDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 2,
  },
  trackDotFilled: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  trackLine: {
    flex: 1,
    height: 1.5,
  },
  stopsPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  stopsText: {
    fontSize: 10,
    fontWeight: '700',
  },
  dividerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
    marginHorizontal: -16,
  },
  notchLeft: {
    width: 12,
    height: 22,
    borderTopRightRadius: 11,
    borderBottomRightRadius: 11,
    borderWidth: 1,
    borderLeftWidth: 0,
  },
  notchRight: {
    width: 12,
    height: 22,
    borderTopLeftRadius: 11,
    borderBottomLeftRadius: 11,
    borderWidth: 1,
    borderRightWidth: 0,
  },
  dashedLine: {
    flex: 1,
    height: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: 4,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fareNote: {
    fontSize: 12,
    fontWeight: '500',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
