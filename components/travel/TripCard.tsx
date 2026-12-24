import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useAppTheme } from '@/components/useAppTheme';
import type { TravelActivity, Trip, TripStop } from '@/lib/api';
import { formatTripDates } from '@/lib/trip-dates';

interface TripCardProps {
  trip: Trip;
  onCycleStatus?: (trip: Trip) => void;
  onDelete?: (trip: Trip) => void;
  onOpenActivity?: (activity: TravelActivity) => void;
  onOpenTrip?: (trip: Trip) => void;
}

const NEXT_STATUS: Record<Trip['status'], Trip['status']> = {
  planning: 'booked',
  booked: 'completed',
  completed: 'planning',
  cancelled: 'planning',
};

export function TripCard({
  trip,
  onCycleStatus,
  onDelete,
  onOpenActivity,
  onOpenTrip,
}: TripCardProps) {
  const { colors } = useAppTheme();

  const statusStyles = {
    planning: { bg: colors.warningSoft, text: colors.warning, label: 'Planning' },
    booked: { bg: colors.tintSoft, text: colors.tint, label: 'Booked' },
    completed: { bg: colors.successSoft, text: colors.success, label: 'Completed' },
    cancelled: { bg: colors.dangerSoft, text: colors.danger, label: 'Cancelled' },
  }[trip.status] || {
    bg: colors.surfaceSubtle,
    text: colors.textSecondary,
    label: trip.status,
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}>
      <View style={[styles.accentBar, { backgroundColor: statusStyles.text }]} />

      <View style={styles.content}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => onOpenTrip?.(trip)}
            style={{ flex: 1 }}
            disabled={!onOpenTrip}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {trip.title}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onCycleStatus?.(trip)}
            hitSlop={6}
            style={({ pressed }) => [
              styles.statusPill,
              {
                backgroundColor: statusStyles.bg,
                opacity: pressed ? 0.7 : 1,
              },
            ]}>
            <Text style={[styles.statusText, { color: statusStyles.text }]}>
              {statusStyles.label}
            </Text>
          </Pressable>
        </View>

        <View style={styles.metaList}>
          <View style={styles.metaItem}>
            <SymbolView
              name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }}
              size={14}
              tintColor={colors.tint}
            />
            <Text style={[styles.destination, { color: colors.textSecondary }]}>
              {trip.destination}
            </Text>
          </View>

          {formatTripDates(trip) ? (
            <View style={styles.metaItem}>
              <SymbolView
                name={{ ios: 'calendar', android: 'calendar_today', web: 'calendar_today' }}
                size={13}
                tintColor={colors.textMuted}
              />
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                {formatTripDates(trip)}
              </Text>
            </View>
          ) : null}

          {trip.budget ? (
            <View style={styles.metaItem}>
              <SymbolView
                name={{ ios: 'banknote', android: 'payments', web: 'payments' }}
                size={13}
                tintColor={colors.textMuted}
              />
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                Budget ${trip.budget.toLocaleString()}
              </Text>
            </View>
          ) : null}
        </View>

        {trip.notes ? (
          <Text
            style={[styles.notes, { color: colors.textSecondary, backgroundColor: colors.surfaceSubtle }]}
            numberOfLines={2}>
            {trip.notes}
          </Text>
        ) : null}

        {trip.activities && trip.activities.length > 0 ? (
          <View style={styles.savedActivitiesWrap}>
            <Text style={[styles.savedActivitiesLabel, { color: colors.textMuted }]}>
              {(trip.activities as TripStop[]).filter((act) => act.visited).length}/
              {trip.activities.length} stops visited
            </Text>
            <View style={styles.savedActivitiesList}>
              {trip.activities.map((act) => (
                <Pressable
                  key={act.id}
                  onPress={() => onOpenActivity?.(act)}
                  style={({ pressed }) => [
                    styles.savedActivityChip,
                    {
                      backgroundColor: colors.tintSoft,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}>
                  <Text
                    style={[styles.savedActivityText, { color: colors.tint }]}
                    numberOfLines={1}>
                    {act.title} →
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          <View style={styles.footerActions}>
            <Pressable
              onPress={() => onOpenTrip?.(trip)}
              style={({ pressed }) => [styles.footerAction, pressed && { opacity: 0.65 }]}>
              <Text style={[styles.footerActionText, { color: colors.tint }]}>
                {trip.trackingActive ? 'Journey live' : 'Track trip'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onCycleStatus?.(trip)}
              style={({ pressed }) => [styles.footerAction, pressed && { opacity: 0.65 }]}>
              <Text style={[styles.footerActionText, { color: colors.textSecondary }]}>
                Mark as {NEXT_STATUS[trip.status]}
              </Text>
            </Pressable>
          </View>

          {onDelete && (
            <Pressable
              onPress={() => onDelete(trip)}
              hitSlop={8}
              style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.65 }]}>
              <SymbolView
                name={{ ios: 'trash', android: 'delete', web: 'delete' }}
                size={14}
                tintColor={colors.textMuted}
              />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  accentBar: {
    width: 4,
  },
  content: {
    flex: 1,
    padding: 15,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaList: {
    gap: 6,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  destination: {
    fontSize: 14,
    fontWeight: '600',
  },
  metaText: {
    fontSize: 13,
    fontWeight: '500',
  },
  notes: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12,
    lineHeight: 17,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  footerAction: {
    paddingVertical: 2,
  },
  footerActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteBtn: {
    padding: 4,
  },
  savedActivitiesWrap: {
    marginTop: 12,
  },
  savedActivitiesLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  savedActivitiesList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  savedActivityChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: '100%',
  },
  savedActivityText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
