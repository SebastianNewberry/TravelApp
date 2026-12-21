import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import type { FeaturedDestination } from '@/constants/Destinations';

interface DestinationCardProps {
  destination: FeaturedDestination;
  selected?: boolean;
  onPress: (destination: FeaturedDestination) => void;
}

export function DestinationCard({ destination, selected, onPress }: DestinationCardProps) {
  return (
    <Pressable
      onPress={() => onPress(destination)}
      style={({ pressed }) => [
        styles.wrapper,
        selected && styles.wrapperSelected,
        pressed && styles.pressed,
      ]}>
      <LinearGradient
        colors={destination.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}>
        {/* Subtle decorative rings */}
        <View style={styles.ringLarge} pointerEvents="none" />
        <View style={styles.ringSmall} pointerEvents="none" />

        <View style={styles.topRow}>
          <View style={styles.codePill}>
            <SymbolView
              name={{ ios: 'airplane', android: 'flight', web: 'flight' }}
              size={12}
              tintColor="#FFFFFF"
            />
            <Text style={styles.codeText}>{destination.code}</Text>
          </View>
          <View style={styles.pricePill}>
            <Text style={styles.priceLabel}>from</Text>
            <Text style={styles.priceValue}>${destination.fromPrice}</Text>
          </View>
        </View>

        <View style={styles.bottomBlock}>
          <Text style={styles.vibe}>{destination.vibe.toUpperCase()}</Text>
          <Text style={styles.city}>{destination.city}</Text>
          <View style={styles.countryRow}>
            <Text style={styles.country}>{destination.country}</Text>
            <Text style={styles.dot}>·</Text>
            <Text style={styles.season}>{destination.season}</Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: 214,
    height: 158,
    borderRadius: 22,
    marginRight: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 6,
  },
  wrapperSelected: {
    transform: [{ scale: 1.02 }],
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.98 }],
  },
  card: {
    flex: 1,
    borderRadius: 22,
    padding: 16,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  ringLarge: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    top: -42,
    right: -34,
  },
  ringSmall: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(255,255,255,0.08)',
    bottom: -24,
    right: -12,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  codeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  pricePill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.24)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  priceLabel: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10,
    fontWeight: '500',
  },
  priceValue: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  bottomBlock: {
    gap: 2,
  },
  vibe: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  city: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  countryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  country: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    fontWeight: '600',
  },
  dot: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
  },
  season: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 11,
    fontWeight: '500',
  },
});
