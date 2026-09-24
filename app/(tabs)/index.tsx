import React, { useState } from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Text, View } from '@/components/Themed';
import { searchFlights, sendChatMessage, FlightOption } from '@/lib/api';

export default function ExploreScreen() {
  const [origin, setOrigin] = useState('JFK');
  const [destination, setDestination] = useState('CDG');
  const [departureDate, setDepartureDate] = useState('2026-10-15');
  const [flights, setFlights] = useState<FlightOption[]>([]);
  const [loadingFlights, setLoadingFlights] = useState(false);

  // AI Concierge Chat state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const handleFlightSearch = async () => {
    if (!origin || !destination || !departureDate) return;
    setLoadingFlights(true);
    try {
      const data = await searchFlights({
        origin,
        destination,
        departureDate,
        passengers: 1,
      });
      setFlights(data.flights);
    } catch (err: any) {
      console.warn('Flight search error:', err.message);
    } finally {
      setLoadingFlights(false);
    }
  };

  const handleAiChat = async () => {
    if (!aiPrompt.trim()) return;
    setLoadingAi(true);
    try {
      const response = await sendChatMessage({
        message: aiPrompt,
        destination,
      });
      setAiReply(response.reply);
      setAiPrompt('');
    } catch (err: any) {
      console.warn('AI chat error:', err.message);
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.contentContainer}>
      {/* Hero Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Plan Your Next Journey</Text>
        <Text style={styles.subtitle}>
          AI-powered travel recommendations and live flight discovery
        </Text>
      </View>

      {/* Flight Search Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Find Flights</Text>
        <View style={styles.inputRow}>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Origin</Text>
            <TextInput
              style={styles.input}
              value={origin}
              onChangeText={setOrigin}
              placeholder="e.g. JFK"
              placeholderTextColor="#888"
              autoCapitalize="characters"
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Destination</Text>
            <TextInput
              style={styles.input}
              value={destination}
              onChangeText={setDestination}
              placeholder="e.g. CDG"
              placeholderTextColor="#888"
              autoCapitalize="characters"
            />
          </View>
        </View>

        <View style={styles.inputGroupFull}>
          <Text style={styles.inputLabel}>Departure Date</Text>
          <TextInput
            style={styles.input}
            value={departureDate}
            onChangeText={setDepartureDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#888"
          />
        </View>

        <TouchableOpacity
          style={styles.searchButton}
          onPress={handleFlightSearch}
          disabled={loadingFlights}>
          {loadingFlights ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.searchButtonText}>Search Flights</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Flight Results */}
      {flights.length > 0 && (
        <View style={styles.resultsContainer}>
          <Text style={styles.sectionTitle}>Available Flights ({flights.length})</Text>
          {flights.map((flight) => (
            <View key={flight.id} style={styles.flightCard}>
              <View style={styles.flightHeader}>
                <Text style={styles.airlineName}>{flight.airline}</Text>
                <Text style={styles.flightPrice}>${flight.price}</Text>
              </View>
              <View style={styles.flightRoute}>
                <Text style={styles.routeCode}>{flight.origin}</Text>
                <Text style={styles.routeDivider}>➔ {flight.duration} ({flight.stops}) ➔</Text>
                <Text style={styles.routeCode}>{flight.destination}</Text>
              </View>
              <Text style={styles.flightNumber}>{flight.flightNumber}</Text>
            </View>
          ))}
        </View>
      )}

      {/* AI Travel Concierge Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI Travel Concierge</Text>
        <Text style={styles.aiSubtitle}>
          Ask for personalized itineraries, flight tips, or local gems.
        </Text>

        <TextInput
          style={[styles.input, styles.textArea]}
          value={aiPrompt}
          onChangeText={setAiPrompt}
          placeholder="e.g. Best 3-day walking itinerary in Paris with cozy cafes?"
          placeholderTextColor="#888"
          multiline
          numberOfLines={3}
        />

        <TouchableOpacity
          style={[styles.searchButton, styles.aiButton]}
          onPress={handleAiChat}
          disabled={loadingAi}>
          {loadingAi ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.searchButtonText}>Ask AI Concierge</Text>
          )}
        </TouchableOpacity>

        {aiReply && (
          <View style={styles.aiReplyBox}>
            <Text style={styles.aiReplyTitle}>AI Suggestion:</Text>
            <Text style={styles.aiReplyText}>{aiReply}</Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContainer: {
    flex: 1,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  title: {
    fontSize: 26,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  aiSubtitle: {
    fontSize: 13,
    color: '#94A3B8',
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
    backgroundColor: 'transparent',
  },
  inputGroup: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  inputGroupFull: {
    marginBottom: 16,
    backgroundColor: 'transparent',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#334155',
  },
  textArea: {
    minHeight: 70,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  searchButton: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  aiButton: {
    backgroundColor: '#7C3AED',
  },
  searchButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  resultsContainer: {
    marginBottom: 24,
    backgroundColor: 'transparent',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  flightCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  flightHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    backgroundColor: 'transparent',
  },
  airlineName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#F8FAFC',
  },
  flightPrice: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#34D399',
  },
  flightRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'transparent',
    marginBottom: 6,
  },
  routeCode: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#93C5FD',
  },
  routeDivider: {
    fontSize: 12,
    color: '#64748B',
  },
  flightNumber: {
    fontSize: 12,
    color: '#64748B',
  },
  aiReplyBox: {
    marginTop: 16,
    padding: 14,
    backgroundColor: '#0F172A',
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#7C3AED',
  },
  aiReplyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#C084FC',
    marginBottom: 4,
  },
  aiReplyText: {
    fontSize: 14,
    color: '#E2E8F0',
    lineHeight: 20,
  },
});
