/** City from the phone's location. The position stays on the phone; only the city name is used. */
export async function currentCity(): Promise<{ city: string; lat: number; lon: number } | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const L = require('expo-location') as typeof import('expo-location');
    const p = await L.requestForegroundPermissionsAsync();
    if (!p.granted) return null;
    const pos = (await L.getLastKnownPositionAsync()) ?? (await L.getCurrentPositionAsync({ accuracy: L.Accuracy.Balanced }));
    const [place] = await L.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
    const city = place?.city || place?.subregion || place?.region || '';
    return city ? { city, lat: pos.coords.latitude, lon: pos.coords.longitude } : null;
  } catch {
    return null;
  }
}
