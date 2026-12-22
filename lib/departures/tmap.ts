export interface LocationPoint {
  name: string;
  lat: number;
  lng: number;
}

/**
 * Format Date to TMAP Prediction ISO 8601 string strictly in Asia/Seoul (KST):
 * YYYY-MM-DDTHH:mm:ss+0900
 *
 * This guarantees correct timezone offset even when server runs in UTC (e.g. Vercel, Docker).
 */
export function formatTmapIsoTime(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const partMap: Record<string, string> = {};
  for (const p of parts) {
    partMap[p.type] = p.value;
  }

  let hour = partMap.hour || '00';
  if (hour === '24') hour = '00';

  const year = partMap.year;
  const month = partMap.month;
  const day = partMap.day;
  const minute = partMap.minute;
  const second = partMap.second;

  return `${year}-${month}-${day}T${hour}:${minute}:${second}+0900`;
}

/**
 * Format Date to 24h KST time: HH:mm
 */
export function formatKstTime(date: Date): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  let hour = parts.find((p) => p.type === 'hour')?.value || '00';
  if (hour === '24') hour = '00';
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${hour}:${minute}`;
}

/**
 * Call TMAP Routes Prediction API for a specific departure time slot
 */
export async function fetchTmapPredictionSlot(
  departure: LocationPoint,
  destination: LocationPoint,
  waypoints: LocationPoint[],
  slotDate: Date,
  apiKey: string,
  timeoutMs: number = 4500
): Promise<{ ok: boolean; durationMinutes: number | null; distanceKm: number | null; error?: string }> {
  const tmapPredictionUrl = 'https://apis.openapi.sk.com/tmap/routes/prediction?version=1';
  const formattedIso = formatTmapIsoTime(slotDate);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const payload: {
      routesInfo: {
        departure: { name: string; lon: string; lat: string };
        destination: { name: string; lon: string; lat: string };
        wayPoints?: { wayPoint: Array<{ lon: string; lat: string }> };
        predictionType: string;
        predictionTime: string;
        searchOption: string;
      };
    } = {
      routesInfo: {
        departure: {
          name: departure.name || '출발지',
          lon: String(departure.lng),
          lat: String(departure.lat),
        },
        destination: {
          name: destination.name || '목적지',
          lon: String(destination.lng),
          lat: String(destination.lat),
        },
        predictionType: 'departure',
        predictionTime: formattedIso,
        searchOption: '00', // 추천 최적길 (실시간/예측 교통 반영)
      },
    };

    if (waypoints && waypoints.length > 0) {
      payload.routesInfo.wayPoints = {
        wayPoint: waypoints.map((w) => ({
          lon: String(w.lng),
          lat: String(w.lat),
        })),
      };
    }

    const response = await fetch(tmapPredictionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        appKey: apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.status === 204) {
      return { ok: false, durationMinutes: null, distanceKm: null, error: 'No route found (204)' };
    }

    if (!response.ok) {
      return { ok: false, durationMinutes: null, distanceKm: null, error: `HTTP ${response.status}` };
    }

    const data = await response.json().catch(() => null);
    const totalTimeSeconds =
      data?.features?.[0]?.properties?.totalTime ||
      data?.routesInfo?.summary?.totalTime;
    const totalDistanceMeters =
      data?.features?.[0]?.properties?.totalDistance ||
      data?.routesInfo?.summary?.totalDistance;

    if (typeof totalTimeSeconds === 'number' && totalTimeSeconds > 0) {
      const durationMinutes = Math.round(totalTimeSeconds / 60);
      const distanceKm =
        typeof totalDistanceMeters === 'number'
          ? Math.round((totalDistanceMeters / 1000) * 10) / 10
          : null;
      return { ok: true, durationMinutes, distanceKm };
    }

    return { ok: false, durationMinutes: null, distanceKm: null, error: 'Missing totalTime' };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const message = err instanceof Error ? (err.name === 'AbortError' ? 'Timeout' : err.message) : 'Unknown error';
    return { ok: false, durationMinutes: null, distanceKm: null, error: message };
  }
}
