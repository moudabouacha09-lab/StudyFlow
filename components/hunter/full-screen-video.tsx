import React, { useEffect } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";

interface FullScreenVideoProps {
  visible: boolean;
  source: any;
  onFinish: () => void;
}

export const FullScreenVideo: React.FC<FullScreenVideoProps> = ({
  visible,
  source,
  onFinish,
}) => {
  const player = useVideoPlayer(source, (p) => {
    p.loop = false;
    p.muted = false;
  });

  useEffect(() => {
    if (!visible) return;
    player.play();
    const sub = player.addListener("playingChange", (isPlaying) => {
      if (!isPlaying && player.currentTime > 0) {
        onFinish();
      }
    });
    return () => sub.remove();
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
    >
      {/* No TouchableOpacity wrapper = unskippable */}
      <View style={StyleSheet.absoluteFillObject}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          nativeControls={false}
        />
      </View>
    </Modal>
  );
};
