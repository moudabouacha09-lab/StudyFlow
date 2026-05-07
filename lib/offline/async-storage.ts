import AsyncStorage from "@react-native-async-storage/async-storage";

type JsonStorageOptions<T> = {
  fallback: T;
  sanitize?: (value: unknown) => T;
};

export async function loadJsonStorage<T>(
  key: string,
  { fallback, sanitize }: JsonStorageOptions<T>,
): Promise<T> {
  try {
    const rawValue = await AsyncStorage.getItem(key);
    if (!rawValue) {
      return fallback;
    }

    const parsedValue = JSON.parse(rawValue) as unknown;
    return sanitize ? sanitize(parsedValue) : (parsedValue as T);
  } catch {
    return fallback;
  }
}

export async function saveJsonStorage(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export async function loadStringStorage(
  key: string,
  fallback: string | null = null,
): Promise<string | null> {
  try {
    return (await AsyncStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export async function saveStringStorage(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {}
}
