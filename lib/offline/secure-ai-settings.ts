import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY_PROVIDER = "studyflow_ai_provider";
const KEY_API_KEY = "studyflow_ai_api_key";
const KEY_MODEL = "studyflow_ai_model";
const KEY_ENDPOINT = "studyflow_ai_custom_endpoint";

export async function saveAiSettingsLocal(settings: {
  provider: string;
  apiKey: string;
  modelName: string;
  customEndpoint: string;
}): Promise<void> {
  if (Platform.OS === "web") {
    return;
  }

  await SecureStore.setItemAsync(KEY_PROVIDER, settings.provider);
  if (settings.apiKey) {
    await SecureStore.setItemAsync(KEY_API_KEY, settings.apiKey);
  } else {
    await SecureStore.deleteItemAsync(KEY_API_KEY);
  }
  await SecureStore.setItemAsync(KEY_MODEL, settings.modelName);
  await SecureStore.setItemAsync(KEY_ENDPOINT, settings.customEndpoint);
}

export async function loadAiSettingsLocal(): Promise<{
  provider: string | null;
  apiKey: string | null;
  modelName: string | null;
  customEndpoint: string | null;
} | null> {
  if (Platform.OS === "web") {
    return null;
  }

  try {
    const [provider, apiKey, modelName, customEndpoint] = await Promise.all([
      SecureStore.getItemAsync(KEY_PROVIDER),
      SecureStore.getItemAsync(KEY_API_KEY),
      SecureStore.getItemAsync(KEY_MODEL),
      SecureStore.getItemAsync(KEY_ENDPOINT),
    ]);
    if (!provider && !apiKey && !modelName && !customEndpoint) {
      return null;
    }
    return { provider, apiKey, modelName, customEndpoint };
  } catch {
    return null;
  }
}
