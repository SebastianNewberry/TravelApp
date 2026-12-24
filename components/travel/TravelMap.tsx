import React, { useMemo, useState } from "react";
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";

import { useAppTheme } from "@/components/useAppTheme";
import { simplifyPath, toCoord } from "@/lib/geo";

export interface TravelMapPoint {
  id: string;
  title: string;
  latitude: string | number;
  longitude: string | number;
  visited?: boolean;
  subtitle?: string;
}

export interface TravelMapCoord {
  latitude: string | number;
  longitude: string | number;
}

const TILE_SIZE = 256;

function lonToTile(lon: number, zoom: number) {
  return ((lon + 180) / 360) * 2 ** zoom;
}

function latToTile(lat: number, zoom: number) {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** zoom
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function fitView(
  points: { lat: number; lng: number }[],
  width: number,
  height: number,
) {
  if (points.length === 0) {
    return { zoom: 2, centerLat: 20, centerLng: 10 };
  }

  if (points.length === 1) {
    return { zoom: 12, centerLat: points[0].lat, centerLng: points[0].lng };
  }

  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  for (let zoom = 14; zoom >= 0; zoom -= 1) {
    const x1 = lonToTile(minLng, zoom) * TILE_SIZE;
    const x2 = lonToTile(maxLng, zoom) * TILE_SIZE;
    const y1 = latToTile(maxLat, zoom) * TILE_SIZE;
    const y2 = latToTile(minLat, zoom) * TILE_SIZE;
    if (Math.abs(x2 - x1) < width - 56 && Math.abs(y2 - y1) < height - 56) {
      return { zoom, centerLat, centerLng };
    }
  }

  return { zoom: 0, centerLat, centerLng };
}

function mapCoords(points: TravelMapCoord[]) {
  return points
    .map((point) => {
      const lat = toCoord(point.latitude);
      const lng = toCoord(point.longitude);
      if (lat === null || lng === null) return null;
      return { lat, lng };
    })
    .filter((point): point is { lat: number; lng: number } => Boolean(point));
}

export function TravelMap({
  points,
  path = [],
  paths = [],
  currentLocation,
  height = 240,
  emptyLabel = "Save places to a trip to see them on your map.",
  onPressPoint,
}: {
  points: TravelMapPoint[];
  path?: TravelMapCoord[];
  paths?: TravelMapCoord[][];
  currentLocation?: TravelMapCoord | null;
  height?: number;
  emptyLabel?: string;
  onPressPoint?: (point: TravelMapPoint) => void;
}) {
  const { colors } = useAppTheme();
  const [width, setWidth] = useState(0);
  const [zoomAdjust, setZoomAdjust] = useState(0);

  const mappedPoints = useMemo(() => {
    return points
      .map((point) => {
        const lat = toCoord(point.latitude);
        const lng = toCoord(point.longitude);
        if (lat === null || lng === null) return null;
        return { ...point, lat, lng };
      })
      .filter((point): point is TravelMapPoint & { lat: number; lng: number } =>
        Boolean(point),
      );
  }, [points]);

  const mappedPaths = useMemo(() => {
    const source = paths.length > 0 ? paths : path.length > 0 ? [path] : [];
    return source
      .map((line) => simplifyPath(mapCoords(line).map((point) => ({
        latitude: point.lat,
        longitude: point.lng,
      }))))
      .map((line) =>
        line.map((point) => ({ lat: point.latitude, lng: point.longitude })),
      )
      .filter((line) => line.length > 0);
  }, [path, paths]);

  const you = useMemo(() => {
    if (!currentLocation) return null;
    const lat = toCoord(currentLocation.latitude);
    const lng = toCoord(currentLocation.longitude);
    if (lat === null || lng === null) return null;
    return { lat, lng };
  }, [currentLocation]);

  const fitted = useMemo(() => {
    const viewPoints = [
      ...mappedPoints,
      ...mappedPaths.flat(),
      ...(you ? [you] : []),
    ];
    return fitView(viewPoints, Math.max(width, 280), height);
  }, [mappedPoints, mappedPaths, you, width, height]);
  const zoom = clamp(fitted.zoom + zoomAdjust, 0, 16);

  const origin = useMemo(() => {
    const centerX = lonToTile(fitted.centerLng, zoom) * TILE_SIZE;
    const centerY = latToTile(fitted.centerLat, zoom) * TILE_SIZE;
    return {
      x: centerX - width / 2,
      y: centerY - height / 2,
    };
  }, [fitted.centerLat, fitted.centerLng, zoom, width, height]);

  const tiles = useMemo(() => {
    if (!width) return [];
    const maxTile = 2 ** zoom;
    const startX = Math.floor(origin.x / TILE_SIZE);
    const startY = Math.floor(origin.y / TILE_SIZE);
    const endX = Math.floor((origin.x + width) / TILE_SIZE);
    const endY = Math.floor((origin.y + height) / TILE_SIZE);
    const next = [];

    for (let x = startX; x <= endX; x += 1) {
      for (let y = startY; y <= endY; y += 1) {
        if (y < 0 || y >= maxTile) continue;
        const wrappedX = ((x % maxTile) + maxTile) % maxTile;
        next.push({
          key: `${zoom}-${wrappedX}-${y}-${x}`,
          uri: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`,
          left: x * TILE_SIZE - origin.x,
          top: y * TILE_SIZE - origin.y,
        });
      }
    }
    return next;
  }, [origin.x, origin.y, width, height, zoom]);

  const project = (lat: number, lng: number) => ({
    x: lonToTile(lng, zoom) * TILE_SIZE - origin.x,
    y: latToTile(lat, zoom) * TILE_SIZE - origin.y,
  });

  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };

  const hasContent = mappedPoints.length > 0 || mappedPaths.length > 0 || Boolean(you);

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.wrap,
        {
          height,
          backgroundColor: colors.surfaceSubtle,
          borderColor: colors.border,
        },
      ]}>
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.uri }}
          style={[styles.tile, { left: tile.left, top: tile.top }]}
        />
      ))}

      {width > 0 ? (
        <Svg width={width} height={height} style={styles.overlay} pointerEvents="none">
          {mappedPaths.map((line, index) => {
            if (line.length < 2) return null;
            const plotted = line
              .map((point) => {
                const { x, y } = project(point.lat, point.lng);
                return `${x},${y}`;
              })
              .join(" ");
            return (
              <Polyline
                key={`path-${index}`}
                points={plotted}
                fill="none"
                stroke={colors.tint}
                strokeWidth={3.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            );
          })}
          {you ? (
            <>
              <Circle
                cx={project(you.lat, you.lng).x}
                cy={project(you.lat, you.lng).y}
                r={11}
                fill={colors.tint}
                opacity={0.22}
              />
              <Circle
                cx={project(you.lat, you.lng).x}
                cy={project(you.lat, you.lng).y}
                r={5.5}
                fill={colors.tint}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      ) : null}

      {[...mappedPoints]
        .sort((a, b) => Number(Boolean(a.visited)) - Number(Boolean(b.visited)))
        .map((point) => {
        const left = lonToTile(point.lng, zoom) * TILE_SIZE - origin.x;
        const top = latToTile(point.lat, zoom) * TILE_SIZE - origin.y;
        if (left < -16 || top < -16 || left > width + 16 || top > height + 16) {
          return null;
        }
        return (
          <Pressable
            key={point.id}
            onPress={() => onPressPoint?.(point)}
            style={[
              styles.marker,
              {
                left: left - 9,
                top: top - 9,
                backgroundColor: point.visited ? colors.success : colors.accent,
                borderColor: colors.surface,
              },
            ]}>
            <View style={styles.markerInner} />
          </Pressable>
        );
      })}

      {!hasContent ? (
        <View style={[styles.emptyOverlay, { backgroundColor: "rgba(8,16,22,0.28)" }]}>
          <Text style={styles.emptyText}>{emptyLabel}</Text>
        </View>
      ) : null}

      <View style={styles.zoomCol}>
        <Pressable
          onPress={() => setZoomAdjust((value) => value + 1)}
          style={[styles.zoomBtn, { backgroundColor: colors.surface }]}>
          <Text style={[styles.zoomText, { color: colors.text }]}>+</Text>
        </Pressable>
        <Pressable
          onPress={() => setZoomAdjust((value) => value - 1)}
          style={[styles.zoomBtn, { backgroundColor: colors.surface }]}>
          <Text style={[styles.zoomText, { color: colors.text }]}>−</Text>
        </Pressable>
      </View>

      <View style={[styles.legend, { backgroundColor: colors.surface }]}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Been there</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.accent }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Landmark</Text>
        </View>
        {mappedPaths.length > 0 ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { backgroundColor: colors.tint }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>Journey</Text>
          </View>
        ) : null}
        {you ? (
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.tint }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>You</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.attribution}>© OpenStreetMap</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  tile: {
    position: "absolute",
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  overlay: {
    position: "absolute",
    left: 0,
    top: 0,
  },
  marker: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  markerInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
  },
  emptyOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 18,
  },
  zoomCol: {
    position: "absolute",
    right: 10,
    top: 10,
    gap: 6,
  },
  zoomBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomText: {
    fontSize: 18,
    fontWeight: "800",
    lineHeight: 20,
  },
  legend: {
    position: "absolute",
    left: 10,
    bottom: 10,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    gap: 10,
    maxWidth: "78%",
    flexWrap: "wrap",
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLine: {
    width: 12,
    height: 3,
    borderRadius: 2,
  },
  legendText: {
    fontSize: 10,
    fontWeight: "700",
  },
  attribution: {
    position: "absolute",
    right: 8,
    bottom: 6,
    fontSize: 9,
    color: "rgba(19,26,34,0.7)",
    fontWeight: "600",
  },
});
