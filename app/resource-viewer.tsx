import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated as RNAnimated,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  createAudioPlayer,
  setAudioModeAsync,
  useAudioPlayerStatus,
  type AudioPlayer,
} from "expo-audio";
import { VideoView, useVideoPlayer } from "expo-video";

import * as FileSystemLegacy from "expo-file-system/legacy";
import { premiumColors, spacing } from "@/constants/premium-ui";
import { SYSTEM_COLORS, SYSTEM_FONTS } from "@/constants/system-tokens";
import { VAULT_BALANCE } from "@/lib/balance";
import { formatMediaTime } from "@/lib/study-resources";

function parseImageUris(rawUris?: string | string[], rawUri?: string | string[]) {
  const serializedUris = Array.isArray(rawUris) ? rawUris[0] : rawUris;
  const singleUri = Array.isArray(rawUri) ? rawUri[0] : rawUri;

  if (serializedUris) {
    try {
      const parsed = JSON.parse(serializedUris) as string[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      return [serializedUris];
    }
  }

  return singleUri ? [singleUri] : [];
}

function clamp(value: number, minimum: number, maximum: number) {
  "worklet";
  return Math.min(maximum, Math.max(minimum, value));
}

let sharedAudioPlayer: AudioPlayer | null = null;
let sharedAudioSource: string | null = null;

function getSharedAudioPlayer(source?: string | null) {
  if (!sharedAudioPlayer) {
    sharedAudioPlayer = createAudioPlayer(null, {
      updateInterval: 250,
      keepAudioSessionActive: true,
    });
  }

  if (source && sharedAudioSource !== source) {
    sharedAudioPlayer.replace({ uri: source });
    sharedAudioSource = source;
  }

  return sharedAudioPlayer;
}

type ZoomableImageProps = {
  uri: string;
  frameWidth: number;
  frameHeight: number;
  scrollGesture: ReturnType<typeof Gesture.Native>;
  onZoomStateChange?: (zoomed: boolean) => void;
};

function ZoomableImage({
  uri,
  frameWidth,
  frameHeight,
  scrollGesture,
  onZoomStateChange,
}: ZoomableImageProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);
  const zoomedState = useSharedValue(false);
  const [panEnabled, setPanEnabled] = useState(false);

  const notifyZoomState = (nextZoomed: boolean) => {
    "worklet";
    if (zoomedState.value === nextZoomed) {
      return;
    }

    zoomedState.value = nextZoomed;
    if (onZoomStateChange) {
      runOnJS(onZoomStateChange)(nextZoomed);
    }
    runOnJS(setPanEnabled)(nextZoomed);
  };

  const resetImage = () => {
    "worklet";
    scale.value = withTiming(1);
    savedScale.value = 1;
    translateX.value = withTiming(0);
    translateY.value = withTiming(0);
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    notifyZoomState(false);
  };

  const pinchGesture = Gesture.Pinch()
    .simultaneousWithExternalGesture(scrollGesture)
    .onUpdate((event) => {
      const nextScale = clamp(savedScale.value * event.scale, 1, 4);
      scale.value = nextScale;
      notifyZoomState(nextScale > 1.01);
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value <= 1.01) {
        resetImage();
        return;
      }

      const maxTranslateX = ((frameWidth * scale.value) - frameWidth) / 2;
      const maxTranslateY = ((frameHeight * scale.value) - frameHeight) / 2;
      translateX.value = withTiming(clamp(translateX.value, -maxTranslateX, maxTranslateX));
      translateY.value = withTiming(clamp(translateY.value, -maxTranslateY, maxTranslateY));
      savedTranslateX.value = clamp(savedTranslateX.value, -maxTranslateX, maxTranslateX);
      savedTranslateY.value = clamp(savedTranslateY.value, -maxTranslateY, maxTranslateY);
    });

  const panGesture = Gesture.Pan()
    .enabled(panEnabled)
    .maxPointers(1)
    .simultaneousWithExternalGesture(scrollGesture)
    .onUpdate((event) => {
      if (scale.value <= 1.01) {
        return;
      }

      const maxTranslateX = ((frameWidth * scale.value) - frameWidth) / 2;
      const maxTranslateY = ((frameHeight * scale.value) - frameHeight) / 2;
      translateX.value = clamp(savedTranslateX.value + event.translationX, -maxTranslateX, maxTranslateX);
      translateY.value = clamp(savedTranslateY.value + event.translationY, -maxTranslateY, maxTranslateY);
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .simultaneousWithExternalGesture(scrollGesture)
    .onEnd(() => {
      if (scale.value > 1.01) {
        resetImage();
        return;
      }

      scale.value = withTiming(2);
      savedScale.value = 2;
      translateX.value = withTiming(0);
      translateY.value = withTiming(0);
      savedTranslateX.value = 0;
      savedTranslateY.value = 0;
      notifyZoomState(true);
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(doubleTapGesture, pinchGesture, panGesture)}>
      <View style={[styles.zoomFrame, { width: frameWidth, height: frameHeight }]}>
        <Animated.View style={animatedStyle}>
          <Image
            source={{ uri }}
            style={{ width: frameWidth, height: frameHeight }}
            resizeMode="contain"
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

export default function ResourceViewerScreen() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const params = useLocalSearchParams<{
    uri?: string | string[];
    uris?: string | string[];
    title?: string | string[];
    type?: string | string[];
  }>();
  const uri = Array.isArray(params.uri) ? params.uri[0] : params.uri;
  const type = Array.isArray(params.type) ? params.type[0] : params.type;
  const title = Array.isArray(params.title) ? params.title[0] : params.title;
  const imageUris = useMemo(() => parseImageUris(params.uris, params.uri), [params.uri, params.uris]);
  const viewerType = type ?? "image";
  const hintOpacity = useRef(new RNAnimated.Value(1)).current;
  const galleryScrollGesture = useMemo(() => Gesture.Native(), []);
  const audioPlayer = useMemo(
    () => getSharedAudioPlayer(viewerType === "audio" ? uri : null),
    [uri, viewerType],
  );
  const audioStatus = useAudioPlayerStatus(audioPlayer);
  const videoPlayer = useVideoPlayer(
    viewerType === "video" && uri ? { uri } : null,
    (player) => {
      player.timeUpdateEventInterval = 0.25;
      player.play();
    },
  );
  const [videoState, setVideoState] = useState({ currentTime: 0, duration: 0, playing: false });
  const [isAnyImageZoomed, setIsAnyImageZoomed] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textTruncated, setTextTruncated] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);

  useEffect(() => {
    if ((viewerType !== "text" && viewerType !== "markdown") || !uri) {
      return;
    }
    let mounted = true;
    setTextContent(null);
    setTextError(null);
    setTextTruncated(false);
    void (async () => {
      try {
        const raw = await FileSystemLegacy.readAsStringAsync(uri, {
          encoding: FileSystemLegacy.EncodingType.UTF8,
        });
        if (!mounted) return;
        if (raw.length > VAULT_BALANCE.maxInAppTextPreviewBytes) {
          setTextContent(raw.slice(0, VAULT_BALANCE.maxInAppTextPreviewBytes));
          setTextTruncated(true);
        } else {
          setTextContent(raw);
        }
      } catch (err) {
        if (!mounted) return;
        setTextError(err instanceof Error ? err.message : "Unable to read text file.");
      }
    })();
    return () => {
      mounted = false;
    };
  }, [uri, viewerType]);

  useEffect(() => {
    if (viewerType !== "image") {
      return;
    }

    hintOpacity.setValue(1);
    const timeout = setTimeout(() => {
      RNAnimated.timing(hintOpacity, {
        toValue: 0,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }, 2000);

    return () => clearTimeout(timeout);
  }, [hintOpacity, viewerType]);

  useEffect(() => {
    setCurrentImageIndex((currentIndex) => Math.min(currentIndex, Math.max(imageUris.length - 1, 0)));
  }, [imageUris.length]);

  useEffect(() => {
    if (viewerType !== "audio" || !uri) {
      return;
    }

    void (async () => {
      try {
        await setAudioModeAsync({
          shouldPlayInBackground: true,
          interruptionMode: "duckOthers",
          shouldRouteThroughEarpiece: false,
          playsInSilentMode: true,
          allowsRecording: false,
        });
        audioPlayer.setActiveForLockScreen(true, {
          title: title ?? "Audio",
        });
      } catch (error) {
        console.log("Audio mode error:", error);
      }
    })();
  }, [audioPlayer, title, uri, viewerType]);

  useEffect(() => {
    if (viewerType !== "video") {
      return;
    }

    const interval = setInterval(() => {
      setVideoState({
        currentTime: videoPlayer.currentTime,
        duration: videoPlayer.duration,
        playing: videoPlayer.playing,
      });
    }, 250);

    return () => clearInterval(interval);
  }, [videoPlayer, viewerType]);

  const toggleAudioPlayback = async () => {
    if (audioStatus.didJustFinish) {
      await audioPlayer.seekTo(0);
    }

    if (audioStatus.playing) {
      audioPlayer.pause();
      return;
    }

    audioPlayer.play();
  };

  const changePlaybackSpeed = async (rate: number) => {
    try {
      if (!uri || !audioStatus.isLoaded) {
        return;
      }

      audioPlayer.shouldCorrectPitch = true;
      audioPlayer.setPlaybackRate(rate, "high");
    } catch (error) {
      console.log("Speed error:", error);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <View style={styles.page}>
        <View style={styles.overlayHeader}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <MaterialCommunityIcons name="arrow-left" size={22} color="#FFFFFF" />
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
          {title ? <Text numberOfLines={1} style={styles.title}>{title}</Text> : null}
        </View>

        {viewerType === "text" || viewerType === "markdown" ? (
          <ScrollView
            style={styles.textViewer}
            contentContainerStyle={styles.textViewerContent}
          >
            {textError ? (
              <Text style={styles.emptyText}>{textError}</Text>
            ) : textContent === null ? (
              <Text style={styles.mediaCaption}>Loading file...</Text>
            ) : viewerType === "markdown" ? (
              <View style={styles.markdownBody}>
                {textContent.split(/\r?\n/).map((line, idx) => {
                  if (line.startsWith("# ")) {
                    return (
                      <Text key={idx} style={styles.mdH1}>
                        {line.slice(2)}
                      </Text>
                    );
                  }
                  if (line.startsWith("## ")) {
                    return (
                      <Text key={idx} style={styles.mdH2}>
                        {line.slice(3)}
                      </Text>
                    );
                  }
                  if (line.startsWith("- ") || line.startsWith("* ")) {
                    return (
                      <Text key={idx} style={styles.mdBullet}>
                        {`• ${line.slice(2)}`}
                      </Text>
                    );
                  }
                  if (line.startsWith("```")) {
                    return (
                      <Text key={idx} style={styles.mdFence}>
                        {"────────"}
                      </Text>
                    );
                  }
                  return (
                    <Text key={idx} style={styles.mdBody}>
                      {line}
                    </Text>
                  );
                })}
                {textTruncated ? (
                  <Text style={styles.mdTruncated}>
                    Preview truncated at 512 KB for low memory usage.
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.markdownBody}>
                <Text selectable style={styles.plainTextBody}>
                  {textContent}
                </Text>
                {textTruncated ? (
                  <Text style={styles.mdTruncated}>
                    Preview truncated at 512 KB for low memory usage.
                  </Text>
                ) : null}
              </View>
            )}
          </ScrollView>
        ) : viewerType === "audio" && uri ? (
          <View style={styles.mediaPage}>
            <View style={styles.audioCard}>
              <MaterialCommunityIcons name="music-circle-outline" size={64} color="#FFFFFF" />
              <Text style={styles.mediaTitle}>{title ?? "Audio"}</Text>
              <Text style={styles.mediaCaption}>
                {formatMediaTime(audioStatus.currentTime)} / {formatMediaTime(audioStatus.duration)}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${
                        audioStatus.duration > 0
                          ? Math.min(100, (audioStatus.currentTime / audioStatus.duration) * 100)
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>
              <Pressable onPress={() => void toggleAudioPlayback()} style={styles.playButton}>
                <MaterialCommunityIcons
                  name={audioStatus.playing ? "pause" : "play"}
                  size={28}
                  color="#FFFFFF"
                />
                <Text style={styles.playButtonText}>{audioStatus.playing ? "Pause" : "Play"}</Text>
              </Pressable>
              <View style={styles.speedRow}>
                {[0.75, 1, 1.25, 1.5].map((speed) => (
                  <Pressable
                    key={speed}
                    onPress={() => void changePlaybackSpeed(speed)}
                    style={[
                      styles.speedChip,
                      Math.abs(audioStatus.playbackRate - speed) < 0.01 && styles.speedChipActive,
                    ]}
                  >
                    <Text style={styles.speedChipText}>{speed}x</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : viewerType === "video" && uri ? (
          <ScrollView
            style={styles.viewer}
            contentContainerStyle={styles.videoContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.videoCard}>
              <VideoView
                player={videoPlayer}
                style={[styles.videoView, { width: Math.min(width - spacing.lg * 2, 720) }]}
                nativeControls
                allowsFullscreen
                fullscreenOptions={{ enable: true, orientation: "landscape", autoExitOnRotate: true }}
              />
              <View style={styles.videoMetaRow}>
                <Pressable
                  onPress={() => {
                    if (videoState.playing) {
                      videoPlayer.pause();
                      return;
                    }

                    videoPlayer.play();
                  }}
                  style={styles.playButton}
                >
                  <MaterialCommunityIcons
                    name={videoState.playing ? "pause" : "play"}
                    size={28}
                    color="#FFFFFF"
                  />
                  <Text style={styles.playButtonText}>{videoState.playing ? "Pause" : "Play"}</Text>
                </Pressable>
                <Text style={styles.mediaCaption}>
                  {formatMediaTime(videoState.currentTime)} / {formatMediaTime(videoState.duration)}
                </Text>
              </View>
            </View>
          </ScrollView>
        ) : imageUris.length > 0 ? (
          <View style={styles.viewer}>
            <RNAnimated.View style={[styles.zoomHint, { opacity: hintOpacity }]}>
              <Text style={styles.zoomHintText}>Pinch to zoom</Text>
            </RNAnimated.View>
            <GestureDetector gesture={galleryScrollGesture}>
              <FlatList
                data={imageUris}
                keyExtractor={(item, index) => `${item}-${index}`}
                horizontal
                pagingEnabled
                bounces={false}
                initialNumToRender={1}
                maxToRenderPerBatch={2}
                windowSize={3}
                removeClippedSubviews
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                scrollEnabled={!isAnyImageZoomed && imageUris.length > 1}
                getItemLayout={(_, index) => ({
                  length: width,
                  offset: width * index,
                  index,
                })}
                onMomentumScrollEnd={(event) => {
                  const nextIndex = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
                  setCurrentImageIndex(clamp(nextIndex, 0, Math.max(imageUris.length - 1, 0)));
                  setIsAnyImageZoomed(false);
                }}
                renderItem={({ item: imageUri }) => (
                  <View style={[styles.galleryItem, { width, height }]}>
                    <ZoomableImage
                      uri={imageUri}
                      frameWidth={width}
                      frameHeight={height}
                      scrollGesture={galleryScrollGesture}
                      onZoomStateChange={setIsAnyImageZoomed}
                    />
                  </View>
                )}
              />
            </GestureDetector>
            {imageUris.length > 1 ? (
              <View style={styles.pageIndicator}>
                <Text style={styles.pageIndicatorText}>
                  {currentImageIndex + 1} / {imageUris.length}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={[styles.emptyState, { width, height }]}>
            <MaterialCommunityIcons name="image-off-outline" size={40} color="#FFFFFF" />
            <Text style={styles.emptyText}>This resource could not be loaded.</Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#000000",
  },
  page: {
    flex: 1,
    backgroundColor: "#000000",
  },
  overlayHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
  },
  backLabel: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  mediaPage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  audioCard: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 28,
    backgroundColor: "#121212",
    borderWidth: 1,
    borderColor: "#2A2A2A",
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: "center",
  },
  mediaTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  mediaCaption: {
    color: premiumColors.surface,
    fontSize: 14,
    fontWeight: "600",
  },
  progressTrack: {
    width: "100%",
    height: 8,
    borderRadius: 999,
    backgroundColor: "#303030",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: premiumColors.green,
  },
  playButton: {
    minWidth: 140,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: 999,
    backgroundColor: premiumColors.indigo,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  playButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  speedRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm,
  },
  speedChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#3A3A3A",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  speedChipActive: {
    backgroundColor: premiumColors.indigo,
    borderColor: premiumColors.indigo,
  },
  speedChipText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  viewer: {
    flex: 1,
    backgroundColor: "#000000",
  },
  viewerContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  videoContent: {
    paddingTop: 120,
    paddingBottom: spacing.xl,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
  },
  videoCard: {
    width: "100%",
    gap: spacing.md,
    alignItems: "center",
  },
  videoView: {
    aspectRatio: 16 / 9,
    borderRadius: 24,
    overflow: "hidden",
  },
  videoMetaRow: {
    width: "100%",
    maxWidth: 720,
    alignItems: "center",
    gap: spacing.md,
  },
  galleryItem: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomFrame: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000000",
  },
  zoomHint: {
    position: "absolute",
    top: 88,
    alignSelf: "center",
    zIndex: 3,
    borderRadius: 999,
    backgroundColor: "rgba(18,18,18,0.75)",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  zoomHintText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  pageIndicator: {
    position: "absolute",
    bottom: spacing.lg,
    alignSelf: "center",
    borderRadius: 999,
    backgroundColor: "rgba(18,18,18,0.78)",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  pageIndicatorText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  emptyText: {
    color: premiumColors.surface,
    fontSize: 14,
    fontWeight: "600",
  },
  textViewer: {
    flex: 1,
    backgroundColor: SYSTEM_COLORS.void,
  },
  textViewerContent: {
    paddingTop: 88,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
  },
  markdownBody: {
    backgroundColor: SYSTEM_COLORS.abyss,
    borderWidth: 1,
    borderColor: SYSTEM_COLORS.divider,
    padding: spacing.md,
    gap: 6,
  },
  mdH1: {
    color: SYSTEM_COLORS.cyan,
    fontFamily: SYSTEM_FONTS.displayBold,
    fontSize: 22,
    marginTop: 8,
  },
  mdH2: {
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.displaySemiBold,
    fontSize: 18,
    marginTop: 6,
  },
  mdBullet: {
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
    paddingLeft: 8,
    lineHeight: 22,
  },
  mdFence: {
    color: SYSTEM_COLORS.text3,
    fontSize: 12,
  },
  mdBody: {
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 15,
    lineHeight: 22,
  },
  plainTextBody: {
    color: SYSTEM_COLORS.text1,
    fontFamily: SYSTEM_FONTS.bodyRegular,
    fontSize: 14,
    lineHeight: 21,
  },
  mdTruncated: {
    color: SYSTEM_COLORS.gold,
    fontFamily: SYSTEM_FONTS.bodyMedium,
    fontSize: 13,
    marginTop: 8,
  },
});
