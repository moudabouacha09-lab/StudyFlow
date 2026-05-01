import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View, ScrollView } from "react-native";
import { useHunter } from "@/app/context/hunter-context";
import { AppButton } from "@/components/premium-ui";
import { 
  SYSTEM_FONT, 
  V4_COLORS, 
  GLOW_STYLE, 
  BOSS_ROTATION, 
  HUNTER_RANKS,
  V4_WEEKLY_CHALLENGES 
} from "@/lib/hunter-system";

const SystemText = ({ children, style, bold, red, blue, green, small }: any) => (
  <Text style={[styles.v4BaseText, bold && { fontWeight: '900' }, red && { color: V4_COLORS.alertRed }, blue && { color: V4_COLORS.systemBlue }, green && { color: V4_COLORS.goalGreen }, small && { fontSize: 10 }, style]}>
    {children}
  </Text>
);

const GlowCard = ({ children, type = 'cyan', style }: any) => {
  const color = type === 'red' ? V4_COLORS.alertRed : V4_COLORS.systemCyan;
  return (
    <View style={[styles.v4GlowCard, { borderColor: color, shadowColor: color }, style]}>
      {children}
    </View>
  );
};

export const QuestInfoCard = () => {
  const { profile } = useHunter();
  return (
    <GlowCard style={{ padding: 0 }}>
      <View style={styles.questInfoHeader}><SystemText bold>ⓘ QUEST INFO</SystemText></View>
      <View style={styles.questDivider} />
      <View style={{ padding: 20 }}>
        <SystemText style={styles.questMainTitle}>DAILY QUEST: PREPARE TO BECOME STRONG</SystemText>
        <SystemText green bold style={{ marginBottom: 12, marginTop: 10 }}>GOALS</SystemText>
        {profile.dailyMissions.map((m) => (
          <View key={m.id} style={styles.goalRow}>
            <SystemText style={{ flex: 1 }}>- {m.subject}</SystemText>
            <SystemText blue bold>{m.completedAt ? 'DONE' : `${m.xp} XP`}</SystemText>
          </View>
        ))}
        <SystemText red bold style={styles.questCaution}>⚠️ CAUTION! IF THE DAILY QUEST REMAINS INCOMPLETE, PENALTIES WILL BE GIVEN ACCORDINGLY.</SystemText>
      </View>
    </GlowCard>
  );
};

export const BossBattlePanel = () => {
  const { profile, defeatBoss } = useHunter();
  const [gateActive, setGateActive] = useState(false);
  const boss = BOSS_ROTATION[profile.bossRotationIndex];
  return (
    <>
      <GlowCard type="red" style={styles.gateEntryCard}>
        <SystemText red bold style={{ fontSize: 16 }}>🔴 RED GATE DETECTED</SystemText>
        <SystemText bold style={{ color: '#fff', fontSize: 18, marginVertical: 8 }}>{boss.name}</SystemText>
        <Pressable style={styles.v4ButtonRed} onPress={() => setGateActive(true)}><SystemText bold>[ ENTER RED GATE ]</SystemText></Pressable>
      </GlowCard>
      <Modal visible={gateActive} animationType="slide" transparent>
        <View style={styles.v4ModalOverlay}>
          <GlowCard type="red" style={styles.v4BossModal}>
            <SystemText red bold style={styles.v4ModalTitle}>🔴 RED GATE OPENED</SystemText>
            <SystemText bold style={styles.v4BossName}>{boss.name}</SystemText>
            <View style={styles.v4MissionBox}><SystemText bold blue>MISSION:</SystemText><SystemText style={styles.v4MissionDesc}>{boss.mission}</SystemText></View>
            <View style={styles.v4RewardBox}><SystemText>REWARD: <SystemText blue bold>{boss.rewardXP} XP</SystemText></SystemText><SystemText red bold>PENALTY: {boss.penaltyXP} XP</SystemText></View>
            <View style={styles.v4TimerBox}><MaterialCommunityIcons name="clock-outline" size={28} color="#fff" /><SystemText bold style={{ fontSize: 32 }}>03:00:00</SystemText></View>
            <View style={styles.v4ButtonRow}>
              <Pressable style={styles.v4ActionBtn} onPress={() => { defeatBoss(); setGateActive(false); }}><SystemText bold>[ هزمت الوحش ⚔️ ]</SystemText></Pressable>
              <Pressable style={[styles.v4ActionBtn, { borderColor: '#444' }]} onPress={() => setGateActive(false)}><SystemText bold>[ RETREAT ❌ ]</SystemText></Pressable>
            </View>
          </GlowCard>
        </View>
      </Modal>
    </>
  );
};

export const HunterRankCard = () => {
    const { profile, summary } = useHunter();
    const rankInfo = HUNTER_RANKS[profile.rank];
    return (
        <GlowCard style={{ borderColor: rankInfo.color, shadowColor: rankInfo.color }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={[styles.v4RankBadge, { borderColor: rankInfo.color }]}><Text style={{ color: rankInfo.color, fontSize: 36, fontWeight: '900', fontFamily: SYSTEM_FONT }}>{profile.rank}</Text><SystemText small>RANK</SystemText></View>
                <View style={{ flex: 1, marginLeft: 20 }}><SystemText bold style={{ fontSize: 20 }}>{rankInfo.title}</SystemText><SystemText blue bold style={{ marginTop: 5 }}>XP: {profile.totalXP.toLocaleString()}</SystemText>
                    <View style={styles.v4RankProgress}><View style={[styles.v4RankFill, { width: `${summary.rankState.progressPercent}%`, backgroundColor: rankInfo.color }]} /></View>
                </View>
            </View>
        </GlowCard>
    );
};

export const DailyMissionsPanel = () => {
    const { profile, completeDailyMission } = useHunter();
    return (
        <View style={{ gap: 10 }}>
            <QuestInfoCard />
            {profile.dailyMissions.map(m => (
                <GlowCard key={m.id} style={styles.v4MissionItem}><View style={{ flex: 1 }}><View style={styles.v4PillRow}><View style={styles.v4SubjectPill}><Text style={styles.v4PillText}>{m.subject}</Text></View><SystemText blue bold small>+{m.xp} XP</SystemText></View><SystemText bold style={{ marginTop: 8, fontSize: 14 }}>{m.title}</SystemText></View>
                   <Pressable style={styles.v4CompleteCircle} onPress={() => completeDailyMission(m.id)}>{m.completedAt && <MaterialCommunityIcons name="check" size={20} color={V4_COLORS.goalGreen} />}</Pressable>
                </GlowCard>
            ))}
        </View>
    );
};

const styles = StyleSheet.create({
  v4BaseText: { fontFamily: SYSTEM_FONT, color: V4_COLORS.textLight, letterSpacing: 2, textTransform: 'uppercase', fontSize: 12 },
  v4GlowCard: { ...GLOW_STYLE, backgroundColor: V4_COLORS.panelBg, borderRadius: 2, padding: 16, marginVertical: 8 },
  questInfoHeader: { alignItems: 'center', padding: 8 },
  questDivider: { height: 1.5, backgroundColor: V4_COLORS.systemCyan, width: '100%' },
  questMainTitle: { textAlign: 'center', fontSize: 16, color: '#fff', lineHeight: 22 },
  goalRow: { flexDirection: 'row', marginBottom: 8 },
  questCaution: { marginTop: 20, textAlign: 'center', fontSize: 10, lineHeight: 16 },
  gateEntryCard: { alignItems: 'center', borderColor: V4_COLORS.alertRed, shadowColor: V4_COLORS.alertRed },
  v4ButtonRed: { borderWidth: 1, borderColor: V4_COLORS.alertRed, padding: 10, marginTop: 5 },
  v4ModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', alignItems: 'center' },
  v4BossModal: { width: '92%', alignItems: 'center', padding: 25 },
  v4ModalTitle: { fontSize: 20, marginBottom: 10 },
  v4BossName: { color: '#fff', fontSize: 22, marginBottom: 20 },
  v4MissionBox: { width: '100%', backgroundColor: 'rgba(0,0,0,0.4)', padding: 12, marginBottom: 15 },
  v4MissionDesc: { textTransform: 'none', marginTop: 5, fontSize: 14 },
  v4RewardBox: { width: '100%', marginBottom: 20 },
  v4TimerBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 30 },
  v4ButtonRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  v4ActionBtn: { flex: 1, borderWidth: 1, borderColor: V4_COLORS.alertRed, padding: 15, alignItems: 'center' },
  v4RankBadge: { width: 90, height: 90, borderRadius: 45, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  v4RankProgress: { height: 6, backgroundColor: '#111', marginTop: 10 },
  v4RankFill: { height: '100%' },
  v4MissionItem: { flexDirection: 'row', alignItems: 'center' },
  v4PillRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  v4SubjectPill: { backgroundColor: '#1e2d6e', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  v4PillText: { color: V4_COLORS.systemCyan, fontSize: 10, fontFamily: SYSTEM_FONT, fontWeight: '900' },
  v4CompleteCircle: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: '#333', alignItems: 'center', justifyContent: 'center' }
});