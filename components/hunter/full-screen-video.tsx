import React, { useEffect, useRef, useCallback } from 'react';
import {
  Modal, StyleSheet, View, TouchableOpacity,
  StatusBar, Platform
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

interface FullScreenVideoProps {
  visible: boolean;
  source: number; // require() result
  onFinish: () => void;
}

export const FullScreenVideo: React.FC<FullScreenVideoProps> = ({
  visible, source, onFinish
}) => {
  const finishCalledRef = useRef(false);

  const player = useVideoPlayer(source, p => {
    p.loop = false;
    p.muted = false;
    p.playbackRate = 1.0;
  });

  const handleFinish = useCallback(() => {
    if (finishCalledRef.current) return;
    finishCalledRef.current = true;
    try { player.pause(); } catch {}
    onFinish();
  }, [onFinish, player]);

  useEffect(() => {
    if (!visible) {
      finishCalledRef.current = false;
      try { player.pause(); } catch {}
      return;
    }

    finishCalledRef.current = false;

    // Delay play to ensure Modal is fully mounted and visible
    const playTimeout = setTimeout(() => {
      try {
        player.currentTime = 0;
        player.play();
      } catch (e) {
        console.warn('Video play error:', e);
        handleFinish(); // fallback
      }
    }, 300);

    // Listen for end using correct event
    let subscription: any;
    try {
      subscription = player.addListener('playToEnd', handleFinish);
    } catch {
      // If playToEnd not available, use statusChange
      try {
        subscription = player.addListener('statusChange', (status: any) => {
          if (status === 'idle' || status === 'readyToPlay') return;
          if (status === 'error') handleFinish();
        });
      } catch {}
    }

    // Safety fallback: max 60 seconds then auto-finish
    const fallbackTimeout = setTimeout(handleFinish, 60000);

    return () => {
      clearTimeout(playTimeout);
      clearTimeout(fallbackTimeout);
      try { subscription?.remove(); } catch {}
    };
  }, [visible]);

  // CRITICAL: Always render Modal but control visibility
  // Do NOT return null when not visible — causes white screen flash
  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="none"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={handleFinish}
    >
      <StatusBar hidden />
      <View style={styles.container}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          nativeControls={false}
          allowsFullscreen={false}
          allowsPictureInPicture={false}
        />
        {/* Tap to skip overlay */}
        <TouchableOpacity
          style={StyleSheet.absoluteFillObject}
          activeOpacity={1}
          onPress={handleFinish}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
