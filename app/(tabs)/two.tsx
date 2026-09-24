import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Text, View } from '@/components/Themed';
import { getTrips, createTrip, Trip } from '@/lib/api';
import { useSession } from '@/lib/auth-client';

export default function TripsScreen() {
  const { data: session, isPending: sessionLoading } = useSession();
  const [trips, setTrips] = useState<Trip[]>([]);

  // New trip form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (session?.user) {
      getTrips()
        .then((data) => {
          if (isMounted) setTrips(data.trips);
        })
        .catch((err: any) => {
          console.warn('Error fetching trips:', err.message);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [session?.user]);

  const handleCreateTrip = async () => {
    if (!title.trim() || !destination.trim()) return;
    setSubmitting(true);
    try {
      const { trip: newTrip } = await createTrip({
        title,
        destination,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setTrips((prev) => [newTrip, ...prev]);
      setTitle('');
      setDestination('');
      setStartDate('');
      setEndDate('');
      setShowAddForm(false);
    } catch (err: any) {
      console.warn('Error creating trip:', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.scrollContainer} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <Text style={styles.title}>My Trips</Text>
        <Text style={styles.subtitle}>
          Track your planned and completed itineraries
        </Text>
      </View>

      {/* Auth Status Card */}
      <View style={styles.userCard}>
        {sessionLoading ? (
          <ActivityIndicator color="#60A5FA" />
        ) : session?.user ? (
          <View style={styles.userInfo}>
            <Text style={styles.userName}>Welcome back, {session.user.name}!</Text>
            <Text style={styles.userEmail}>{session.user.email}</Text>
          </View>
        ) : (
          <View style={styles.userInfo}>
            <Text style={styles.userName}>Traveler Account</Text>
            <Text style={styles.userEmail}>
              Sign in to automatically sync trips across devices with Better Auth.
            </Text>
          </View>
        )}
      </View>

      {/* Action button */}
      <TouchableOpacity
        style={styles.addButton}
        onPress={() => setShowAddForm(!showAddForm)}>
        <Text style={styles.addButtonText}>
          {showAddForm ? '✕ Close Form' : '+ Plan New Trip'}
        </Text>
      </TouchableOpacity>

      {/* Add Trip Form */}
      {showAddForm && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>New Itinerary</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Trip Title</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Summer Vacation in Rome"
              placeholderTextColor="#888"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Destination</Text>
            <TextInput
              style={styles.input}
              value={destination}
              onChangeText={setDestination}
              placeholder="e.g. Rome, Italy"
              placeholderTextColor="#888"
            />
          </View>

          <View style={styles.inputRow}>
            <View style={styles.inputGroupFlex}>
              <Text style={styles.inputLabel}>Start Date</Text>
              <TextInput
                style={styles.input}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="2026-07-10"
                placeholderTextColor="#888"
              />
            </View>
            <View style={styles.inputGroupFlex}>
              <Text style={styles.inputLabel}>End Date</Text>
              <TextInput
                style={styles.input}
                value={endDate}
                onChangeText={setEndDate}
                placeholder="2026-07-20"
                placeholderTextColor="#888"
              />
            </View>
          </View>

          <TouchableOpacity
            style={styles.submitButton}
            onPress={handleCreateTrip}
            disabled={submitting}>
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitButtonText}>Save Trip</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Trips list */}
      <View style={styles.tripsSection}>
        <Text style={styles.sectionTitle}>Saved Itineraries</Text>

        {sessionLoading ? (
          <ActivityIndicator style={{ marginTop: 20 }} color="#2563EB" />
        ) : trips.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No trips planned yet.</Text>
            <Text style={styles.emptySubtext}>
              Tap &apos;Plan New Trip&apos; above or search flights on the Explore tab!
            </Text>
          </View>
        ) : (
          trips.map((tripItem) => (
            <View key={tripItem.id} style={styles.tripCard}>
              <View style={styles.tripHeader}>
                <Text style={styles.tripTitle}>{tripItem.title}</Text>
                <View style={styles.statusBadge}>
                  <Text style={styles.statusText}>{tripItem.status}</Text>
                </View>
              </View>
              <Text style={styles.tripDestination}>📍 {tripItem.destination}</Text>
              {tripItem.startDate && (
                <Text style={styles.tripDates}>
                  📅 {tripItem.startDate} {tripItem.endDate ? `to ${tripItem.endDate}` : ''}
                </Text>
              )}
            </View>
          ))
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
  userCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  userInfo: {
    backgroundColor: 'transparent',
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 18,
  },
  addButton: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 20,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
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
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 12,
    backgroundColor: 'transparent',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    backgroundColor: 'transparent',
  },
  inputGroupFlex: {
    flex: 1,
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
  submitButton: {
    backgroundColor: '#10B981',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  tripsSection: {
    backgroundColor: 'transparent',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  emptyState: {
    padding: 28,
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  emptyText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#F8FAFC',
    marginBottom: 6,
  },
  emptySubtext: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
  },
  tripCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  tripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    backgroundColor: 'transparent',
  },
  tripTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  statusBadge: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#34D399',
    textTransform: 'uppercase',
  },
  tripDestination: {
    fontSize: 14,
    color: '#93C5FD',
    marginBottom: 4,
  },
  tripDates: {
    fontSize: 13,
    color: '#94A3B8',
  },
});
