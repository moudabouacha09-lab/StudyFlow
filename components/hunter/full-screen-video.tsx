import React, { useEffect, useRef, useCallback } from 'react';
import {
  Modal, StyleSheet, View,
  TouchableOpacity, StatusBar, Platform
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

interface FullScreenVideoProps {
  visible: boolean;
  source: number;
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

    // Longer delay for production APK
    const playDelay = Platform.OS === 'android' ? 500 : 300;

    const t = setTimeout(async () => {
      try {
        player.currentTime = 0;
        player.play();
      } catch (e) {
        console.warn('[Video] play error:', e);
        handleFinish();
      }
    }, playDelay);

    // Try multiple event listeners for compatibility
    const subs: any[] = [];
    try {
      subs.push(player.addListener('playToEnd', handleFinish));
    } catch {}
    try {
      subs.push(player.addListener('statusChange', (e: any) => {
        const status = e?.status ?? e;
        if (status === 'idle' && player.currentTime > 0.5) {
          handleFinish();
        }
      }));
    } catch {}

    // Safety fallback: 90 seconds max
    const fallback = setTimeout(handleFinish, 90000);

    return () => {
      clearTimeout(t);
      clearTimeout(fallback);
      subs.forEach(s => { try { s?.remove(); } catch {} });
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="none"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={handleFinish}
    >
      <StatusBar hidden={true} />
      <View style={styles.container}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          nativeControls={false}
          allowsFullscreen={false}
          allowsPictureInPicture={false}
        />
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
