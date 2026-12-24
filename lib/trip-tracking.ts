import { Platform } from "react-native";
import * as Location from "expo-location";

export interface LiveLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
}

export async function requestTripLocationPermission(): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.status === "granted") return true;
  const requested = await Location.requestForegroundPermissionsAsync();
  return requested.status === "granted";
}

export async function getCurrentTripLocation(): Promise<LiveLocation> {
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    recordedAt: new Date(position.timestamp).toISOString(),
  };
}

export async function watchTripLocation(
  onUpdate: (location: LiveLocation) => void,
  onError?: (message: string) => void,
): Promise<Location.LocationSubscription> {
  return Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: 12,
      timeInterval: 8000,
    },
    (position) => {
      onUpdate({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        recordedAt: new Date(position.timestamp).toISOString(),
      });
    },
    (reason) => onError?.(reason),
  );
}

export async function reverseGeocodeLabel(location: {
  latitude: number;
  longitude: number;
}): Promise<{ title: string; neighborhood?: string }> {
  if (Platform.OS === "web") {
    return { title: "Checked-in landmark" };
  }

  try {
    const results = await Location.reverseGeocodeAsync(location);
    const place = results[0];
    if (!place) return { title: "Checked-in landmark" };
    const title =
      place.name ||
      place.street ||
      place.district ||
      place.city ||
      "Checked-in landmark";
    const neighborhood = place.district || place.city || place.region || undefined;
    return { title, neighborhood };
  } catch {
    return { title: "Checked-in landmark" };
  }
}
