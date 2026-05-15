import React, { useEffect, useCallback } from 'react';
import { Modal, StyleSheet, TouchableOpacity } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

interface FullScreenVideoProps {
  visible: boolean;
  source: any;
  onFinish: () => void;
}

export const FullScreenVideo: React.FC<FullScreenVideoProps> = ({
  visible, source, onFinish
}) => {
  const player = useVideoPlayer(source, p => {
    p.loop = false;
    p.muted = false;
    p.playbackRate = 1.0;
  });

  const handleFinish = useCallback(() => {
    try {
      player.pause();
    } catch {}
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    if (!visible) return;

    // Small delay before playing to ensure Modal is mounted
    const timeout = setTimeout(() => {
      try { player.play(); } catch {}
    }, 100);

    // Listen for video end
    let sub: any;
    try {
      sub = player.addListener('playToEnd', () => {
        handleFinish();
      });
    } catch {}

    // Safety fallback: if video fails or gets stuck → auto-finish after 30s
    const fallback = setTimeout(handleFinish, 30000);

    return () => {
      clearTimeout(timeout);
      clearTimeout(fallback);
      try { sub?.remove(); } catch {}
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleFinish}
    >
      <TouchableOpacity
        style={StyleSheet.absoluteFillObject}
        activeOpacity={1}
        onPress={handleFinish}
      >
        <VideoView
          player={player}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          nativeControls={false}
          allowsFullscreen={false}
        />
      </TouchableOpacity>
    </Modal>
  );
};
